import { forFrames, N_FFT } from '../src/sa.js';
import fs from 'fs';
const x = new Float32Array(N_FFT); for (let i = 0; i < N_FFT; i++) x[i] = Math.sin(i * 0.1) + 0.3 * Math.cos(i * 0.37) + ((i * 7919) % 13) / 13 - 0.5;
forFrames(x, (s, p) => fs.writeFileSync('/tmp/fft_js.json', JSON.stringify(Array.from(p))));
fs.writeFileSync('/tmp/fft_in.json', JSON.stringify(Array.from(x)));
