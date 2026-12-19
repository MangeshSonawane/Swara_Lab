// node test/curve_parity.mjs <mono44.f32> <out.f32>  -> cleaned curve (Hz, NaN unvoiced)
import fs from 'fs';
import { createRequire } from 'module';
import { cleanup, trackFromMelodia, MELODIA_VOICING_TOLERANCE as VT } from '../src/pitch.js';
const require = createRequire(import.meta.url);
const { EssentiaWASM, Essentia } = require(process.env.ESSENTIA || 'essentia.js');
const buf = fs.readFileSync(process.argv[2]);
const x = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
const e = new Essentia(EssentiaWASM);
const v = e.arrayToVector(x), eq = e.EqualLoudness(v).signal;
const r = e.PredominantPitchMelodia(eq, 10, 3, 2048, false, 0.8, 441, 1, 40, 1500, 100, 60, 20, 0.9, 0.9, 27.5625, 55, 44100, 100, false, VT);
const f0 = e.vectorToArray(r.pitch), conf = e.vectorToArray(r.pitchConfidence);
const n = Math.ceil(x.length / 44100 / 0.01 - 1e-9);
const t = Date.now();
const hz = cleanup(trackFromMelodia(f0, conf, n), x, 44100);
console.error('cleanup', (Date.now() - t) / 1000, 's, frames', n);
fs.writeFileSync(process.argv[3], Buffer.from(hz.buffer));
