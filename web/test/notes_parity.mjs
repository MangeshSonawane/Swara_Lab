// node test/notes_parity.mjs <curve.json from research spike> -> counts per detail level
import fs from 'fs';
import { segmentNotes } from '../src/pitch.js';
const d = JSON.parse(fs.readFileSync(process.argv[2]));
const sa = +process.argv[3];
const cents = d.hz.map(h => h == null ? null : 1200 * Math.log2(h / sa));
for (let det = 1; det <= 5; det++) {
  const r = segmentNotes(cents, d.times[0], [0, 2, 5, 7, 9], 'just', det);
  console.log('detail', det, 'notes', r.notes.length, 'phrases', r.phrases.length);
}
