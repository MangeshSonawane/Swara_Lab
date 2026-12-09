const fs=require('fs');
const {RubberBandInterface}=require('./node_modules/rubberband-wasm');
(async()=>{
const buf=fs.readFileSync(process.argv[2]); const inter=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4);
const sr=48000, nch=2, n=inter.length/2;
const ch=[new Float32Array(n),new Float32Array(n)]; for(let i=0;i<n;i++){ch[0][i]=inter[2*i];ch[1][i]=inter[2*i+1];}
const rb=await RubberBandInterface.initialize(await WebAssembly.compile(fs.readFileSync('./node_modules/rubberband-wasm/dist/rubberband.wasm')));
const ratio=Math.pow(2,-1/12);
const opts=0x20000000|0x10000000*(process.argv[4]==='formant'?0:0)|(process.argv[4]==='formant'?0x01000000:0); // EngineFiner, ChannelsTogether added below
const eng=process.argv[5]==="r2"?0:0x20000000; const st=rb.rubberband_new(sr,nch,(opts&~0x20000000)|eng|0x10000000,1,ratio);
const CH=65536; rb.rubberband_set_max_process_size(st,CH);
const arr=rb.malloc(nch*4); const ptr=ch.map((_,i)=>{const p=rb.malloc(CH*4); rb.memWritePtr(arr+i*4,p); return p;});
rb.rubberband_set_expected_input_duration(st,n);
let t=Date.now();
for(let r=0;r<n;r+=CH){const m=Math.min(CH,n-r); ch.forEach((b,i)=>rb.memWrite(ptr[i],b.subarray(r,r+m))); rb.rubberband_study(st,arr,m,r+m>=n?1:0);}
const out=[new Float32Array(n+sr),new Float32Array(n+sr)]; let w=0;
const pull=()=>{let a; while((a=rb.rubberband_available(st))>0){const g=rb.rubberband_retrieve(st,arr,Math.min(a,CH)); ptr.forEach((p,i)=>out[i].set(rb.memReadF32(p,g),w)); w+=g;}};
for(let r=0;r<n;r+=CH){const m=Math.min(CH,n-r); ch.forEach((b,i)=>rb.memWrite(ptr[i],b.subarray(r,r+m))); rb.rubberband_process(st,arr,m,r+m>=n?1:0); pull();}
pull();
console.log('RB R3 shift', (n/sr).toFixed(1),'s stereo in',(Date.now()-t)/1000,'s; out samples',w,'in',n, 'rss MB',(process.memoryUsage().rss/1e6).toFixed(0));
const o=new Float32Array(n*2); for(let i=0;i<n;i++){o[2*i]=out[0][i];o[2*i+1]=out[1][i];}
fs.writeFileSync(process.argv[3],Buffer.from(o.buffer));
})();
