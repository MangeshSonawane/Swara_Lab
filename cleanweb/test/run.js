// node test/run.js RAWDIR NAME [settings-json|auto] OUT.f32  -> runs analysis + engine on a raw clip
const fs = require('fs'), path = require('path');
const SL = require('../src/dsp.js');
(async () => {
  const [dir, name, sets, out] = process.argv.slice(2);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, name + '.json')));
  const buf = new Float32Array(fs.readFileSync(path.join(dir, name + '.f32')).buffer.slice(0));
  const chs = Array.from({ length: meta.ch }, (_, c) => buf.subarray(c * meta.n, (c + 1) * meta.n));
  let t = Date.now();
  const r = await SL.analyse(chs, meta.sr);
  const ta = Date.now() - t;
  const st = sets === 'auto' ? r.auto : JSON.parse(sets);
  const e = new SL.Engine(meta.sr, meta.ch, r.an);
  e.set(Object.assign({ mode: 'clean' }, st)); e.reset(0);
  const L = e.latency, n = meta.n, outs = chs.map(() => new Float32Array(n + L));
  t = Date.now();
  const Q = 128;
  const ins = chs.map(ch => { const a = new Float32Array(n + L); a.set(ch); return a; });
  for (let s = 0; s < n + L; s += Q) { const m = Math.min(Q, n + L - s); e.process(ins.map(a => a.subarray(s, s + m)), outs.map(a => a.subarray(s, s + m)), m); }
  const tp = Date.now() - t;
  if (out) { const o = new Float32Array(meta.ch * n); chs.forEach((_, c) => o.set(outs[c].subarray(L, L + n), c * n)); fs.writeFileSync(out, Buffer.from(o.buffer)); }
  console.log(JSON.stringify({ name, auto: r.auto, why: r.why, counts: r.counts, noiseDb: +r.noiseDb.toFixed(1), hum: { mains: r.an.hum.mains, h: r.an.hum.harmonics, f0: r.an.hum.f0, track: r.an.hum.track.map(v => +v.toFixed(2)) }, used: st, analyseMs: ta, processX: +((n / meta.sr * 1000) / tp).toFixed(1) }));
})();
