// node test/clicks.js RAWDIR NAME : synthetic clicks found per level, and repairs on the clean clip
const fs = require('fs'), path = require('path');
const SL = require('../src/dsp.js');
function rng(seed) { let s = seed; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }
function run(chs, sr, lv) {
  const an = { hum: { harmonics: [] }, noise: new Float32Array(SL.sizes(sr).N / 2 + 1) };
  const e = new SL.Engine(sr, chs.length, an); e.set({ clicks: lv, hiss: 0, hum: 0 }); e.reset(0);
  const n = chs[0].length, L = e.latency, outs = chs.map(() => new Float32Array(n + L));
  const ins = chs.map(ch => { const a = new Float32Array(n + L); a.set(ch); return a; });
  for (let s = 0; s < n + L; s += 1024) { const m = Math.min(1024, n + L - s); e.process(ins.map(a => a.subarray(s, s + m)), outs.map(a => a.subarray(s, s + m)), m); }
  return { reps: e.repairs, out: outs.map(o => o.subarray(L, L + n)) };
}
const [dir, name] = process.argv.slice(2);
const meta = JSON.parse(fs.readFileSync(path.join(dir, name + '.json')));
const buf = new Float32Array(fs.readFileSync(path.join(dir, name + '.f32')).buffer.slice(0));
const chs = Array.from({ length: meta.ch }, (_, c) => buf.slice(c * meta.n, (c + 1) * meta.n));
const sr = meta.sr, n = meta.n, mins = n / sr / 60;
let rms = 0; for (const v of chs[0]) rms += v * v; rms = Math.sqrt(rms / n);
const rows = [];
for (const ampDb of [null, -6, -20]) {
  const r = rng(1), y = chs.map(c => c.slice()), pos = [];
  if (ampDb !== null) for (let k = 0; k < 30; k++) {
    const p = Math.floor(sr + r() * (n - 2 * sr)); pos.push(p);
    const L = 5 + Math.floor(r() * 35), sg = r() < 0.5 ? -1 : 1, amp = rms * Math.pow(10, ampDb / 20) * (0.5 + r()) * 4;
    for (let i = 0; i < L; i++) for (const c of y) c[p + i] += sg * amp * Math.exp(-i / 6);
  }
  const line = [];
  for (let lv = 1; lv <= 5; lv++) {
    const { reps, out } = run(y, sr, lv);
    let hit = 0;
    for (const p of pos) { let mx = 0; for (let i = p - 48; i < p + 96; i++) mx = Math.max(mx, Math.abs(out[0][i] - y[0][i])); if (mx > 1e-3) hit++; }
    line.push(`L${lv}: ${ampDb === null ? '' : `found ${hit}/30, `}${Math.round(reps / mins)}/min`);
  }
  rows.push(`${ampDb === null ? 'no clicks ' : 'clicks ' + ampDb + 'dB'} | ` + line.join(' | '));
}
console.log(name, '\n  ' + rows.join('\n  '));
