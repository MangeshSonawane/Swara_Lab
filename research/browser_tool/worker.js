import { EssentiaWASM } from './node_modules/essentia.js/dist/essentia-wasm.es.js';
import Essentia from './node_modules/essentia.js/dist/essentia.js-core.es.js';
import { RubberBandInterface } from './node_modules/rubberband-wasm/dist/index.esm.js';
import rbWasmB64 from './rb.b64';
let ess = null;
const post = (m) => postMessage(m);
const now = () => performance.now();
function b64ToBytes(b){const s=atob(b);const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;}
function toArr(vec){const n=vec.size();const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=vec.get(i);return a;}
onmessage = async (ev) => {
  const d = ev.data;
  try {
    if (d.cmd === 'analyse') {
      let t = now();
      if (!ess) ess = new Essentia(EssentiaWASM);
      post({log:`essentia.js ${ess.version} ready in ${((now()-t)/1000).toFixed(2)} s`});
      const x = d.mono44;
      t = now(); const v = ess.arrayToVector(x);
      const tn = ess.TonicIndianArtMusic(v,10,2048,0.85,512,1,40,375,100,20,5,55,44100).tonic;
      const tTonic=(now()-t)/1000;
      post({log:`Tonic (TonicIndianArtMusic): ${tn.toFixed(2)} Hz in ${tTonic.toFixed(1)} s`, tonic: tn, tTonic});
      t = now(); const eq = ess.EqualLoudness(v).signal;
      const r = ess.PredominantPitchMelodia(eq,10,3,2048,false,0.8,441,1,40,1500,100,60,20,0.9,0.9,27.5625,55,44100,100,false,1.4);
      const f0 = toArr(r.pitch);
      const tMel=(now()-t)/1000;
      eq.delete && eq.delete(); v.delete && v.delete();
      post({log:`Pitch curve (Melodia): ${f0.length} frames, ${f0.filter(a=>a>0).length} voiced, in ${tMel.toFixed(1)} s`, f0, tMel});
    } else if (d.cmd === 'shift') {
      const { chans, sr, ratio, finer } = d;
      let t = now();
      const rb = await RubberBandInterface.initialize(await WebAssembly.compile(b64ToBytes(rbWasmB64)));
      const nch = chans.length, n = chans[0].length, CH = 65536;
      const st = rb.rubberband_new(sr, nch, (finer?0x20000000:0)|0x10000000, 1, ratio);
      rb.rubberband_set_max_process_size(st, CH);
      rb.rubberband_set_expected_input_duration(st, n);
      const arr = rb.malloc(nch*4); const ptr = chans.map((_,i)=>{const p=rb.malloc(CH*4); rb.memWritePtr(arr+i*4,p); return p;});
      const out = new Int16Array(n*nch); let w = 0;
      let last = now();
      const prog = (frac, phase) => { if (now()-last>500){ last=now(); post({progress: frac, phase, elapsed: (now()-t)/1000}); } };
      for (let r=0;r<n;r+=CH){const m=Math.min(CH,n-r); chans.forEach((b,i)=>rb.memWrite(ptr[i],b.subarray(r,r+m))); rb.rubberband_study(st,arr,m,r+m>=n?1:0); prog(r/n*0.1,'studying');}
      const pull=()=>{let a; while((a=rb.rubberband_available(st))>0){const g=rb.rubberband_retrieve(st,arr,Math.min(a,CH)); const take=Math.min(g,n-w); for(let i=0;i<nch;i++){const s=rb.memReadF32(ptr[i],g); for(let k=0;k<take;k++){const v=s[k]; out[(w+k)*nch+i]=v>1?32767:v<-1?-32767:v*32767;}} w+=g;}};
      for (let r=0;r<n;r+=CH){const m=Math.min(CH,n-r); chans.forEach((b,i)=>rb.memWrite(ptr[i],b.subarray(r,r+m))); rb.rubberband_process(st,arr,m,r+m>=n?1:0); pull(); prog(0.1+0.9*r/n,'shifting');}
      chans.length = 0;
      pull(); rb.rubberband_delete(st);
      const tShift=(now()-t)/1000;
      post({log:`Pitch shift (Rubber Band ${finer?'R3':'R2'}): ${(n/sr).toFixed(0)} s of ${nch}-ch audio in ${tShift.toFixed(1)} s`, shifted: out, nch, sr, tShift}, [out.buffer]);
    }
  } catch (e) { post({error: String(e && e.message || e)}); }
};
