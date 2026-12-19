// node test/sa_parity.mjs <mono44.f32>  -> JSON of the JS Sa analysis (Essentia via essentia.js)
import fs from 'fs';
import { createRequire } from 'module';
import { analyse } from '../src/sa.js';
const require = createRequire(import.meta.url);
const { EssentiaWASM, Essentia } = require(process.env.ESSENTIA || 'essentia.js');
const buf = fs.readFileSync(process.argv[2]);
const x = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
const e = new Essentia(EssentiaWASM);
const tonic = y => { const v = e.arrayToVector(y); const t = e.TonicIndianArtMusic(v, 10, 2048, 0.85, 512, 1, 40, 375, 100, 20, 5, 55, 44100).tonic; v.delete && v.delete(); return t; };
const t0 = Date.now();
const an = analyse(x, { tonic });
console.log(JSON.stringify({ secs: (Date.now() - t0) / 1000, hz: an.estimate.hz, note: an.estimate.note, agree: an.estimate.agree,
  cand: (an.estimate.candidates || []).map(c => c.hz), votes: an.votes, steady: an.steady, mixed: an.mixed, second: an.secondHz,
  musicStart: an.musicStart, musicEnd: an.musicEnd, timeline: an.timeline, confidence: an.confidence, drone: an.drone, switched: an.switched }, null, 1));
