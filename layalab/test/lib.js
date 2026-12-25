// recordings and marks used by the checks; audio is decoded to 22050 Hz mono float files in $LAYALAB_AUDIO
const fs = require('fs'), path = require('path'), T = require('../src/tracker.js');
const AUD = process.env.LAYALAB_AUDIO || '/tmp/t', MARKS = process.env.LAYALAB_MARKS || '/mnt/project-files/taal/marks';
exports.names = ['durga-bansuri', 'yaman-dsharp', 'yaman-e', 'yaman-violin'];
exports.load = id => { const m = JSON.parse(fs.readFileSync(`${MARKS}/${id}.json`)), b = fs.readFileSync(`${AUD}/${path.parse(m.recording).name}.f32`); return { m, y: new Float32Array(b.buffer, b.byteOffset, b.length / 4) }; };
// share of true matras found, share of tracked matras that are true, and the matra count at each marked sam
exports.score = (beats, g, sams, n) => { const e = beats.filter(t => t > g[0] - .1 && t < g.at(-1) + .1), near = (t, a) => a.reduce((p, q) => Math.abs(q - t) < Math.abs(p - t) ? q : p, 1e9);
  const rec = g.filter(t => Math.abs(near(t, e) - t) < .07).length / g.length, prec = e.filter(t => Math.abs(near(t, g) - t) < .07).length / e.length;
  sams = sams.filter(t => t > beats[0] - .1 && t < beats.at(-1) + .1); const idx = sams.map(t => beats.indexOf(near(t, beats))), off = idx.map(i => ((i - idx[0]) % n + n) % n), slips = []; let l = 0; off.forEach((o, i) => { if (o != l) { slips.push(`${sams[i].toFixed(0)}s:${o}`); l = o; } });
  return { rec: +rec.toFixed(3), prec: +prec.toFixed(3), slips }; };
