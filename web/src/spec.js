// Spectrogram (frequency vs time, loudness as colour) for the curve view's Spectrum mode.
// Rows are evenly spaced in cents (log frequency), so they line up with the curve's swar axis.
// Values are bytes: dB in 0.5 dB steps, 0 = -127.5 dB or lower, 255 = 0 dB (a full-scale sine).
import { makeFFT } from './sa.js';

export const SPEC_FMIN = 55, SPEC_FMAX = 8000;
// zoomed-in detail: window length is a trade-off (long = thin note lines, blurred strokes; short = the reverse)
export const SPEC_DETAIL = { pitch: 8192, balanced: 4096, timing: 2048 };

// 2x decimation filter: 31-tap windowed-sinc low-pass at ~10 kHz (for 44.1 kHz input)
const TAPS = (() => {
  const n = 31, m = (n - 1) / 2, fc = 0.23, h = new Float64Array(n); let s = 0;
  for (let i = 0; i < n; i++) {
    const k = i - m, sinc = k === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * k) / (Math.PI * k);
    h[i] = sinc * (0.42 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (n - 1))); s += h[i];
  }
  return h.map(v => v / s);
})();

// y: mono at sr (44.1 kHz). t0/t1 in seconds within y. nfft at sr/2. hop in samples at sr/2. rowCents: row height.
export function computeSpec(y, sr, { t0 = 0, t1 = y.length / sr, nfft = 4096, hop = 256, rowCents = 20 } = {}) {
  const sr2 = sr / 2, half = TAPS.length >> 1;
  const rows = Math.ceil(1200 * Math.log2(SPEC_FMAX / SPEC_FMIN) / rowCents);
  const df = sr2 / nfft, lo = new Int32Array(rows), hi = new Int32Array(rows), cf = new Float64Array(rows);
  for (let r = 0; r < rows; r++) {
    const a = SPEC_FMIN * 2 ** (r * rowCents / 1200), b = SPEC_FMIN * 2 ** ((r + 1) * rowCents / 1200);
    cf[r] = Math.sqrt(a * b); lo[r] = Math.ceil(a / df); hi[r] = Math.min(nfft / 2, Math.ceil(b / df));
  }
  const win = new Float64Array(nfft); let wsum = 0;
  for (let i = 0; i < nfft; i++) { win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (nfft - 1)); wsum += win[i]; }
  const norm = 4 / (wsum * wsum);          // a full-scale sine peaks at ~0 dB
  const fft = makeFFT(nfft), p = new Float64Array(nfft / 2 + 1), fr = new Float64Array(nfft);
  // frame c is centred at time t0 + c*hop/sr2 (so pixels line up with the curve's times). The audio is
  // decimated to sr/2 a block at a time (frames overlap a lot, so filtering per frame would repeat the work).
  const cols = Math.max(1, Math.floor((t1 - t0) * sr2 / hop) + 1), c0 = Math.round(t0 * sr2);
  const out = new Uint8Array(cols * rows);
  const perBlock = Math.max(1, Math.floor(((1 << 20) - nfft) / hop) + 1), buf = new Float32Array((perBlock - 1) * hop + nfft);
  let bStart = -1;
  for (let c = 0; c < cols; c++) {
    if (c % perBlock === 0) {                                  // decimate the samples this block of frames needs
      bStart = c0 + c * hop - nfft / 2;
      const L = Math.min(buf.length, (Math.min(cols - c, perBlock) - 1) * hop + nfft);
      for (let i = 0; i < L; i++) {
        const j = 2 * (bStart + i);
        let v = 0;
        if (j - half >= 0 && j + half < y.length) for (let k = 0; k < TAPS.length; k++) v += TAPS[k] * y[j - half + k];
        buf[i] = v;
      }
    }
    const off = c0 + c * hop - nfft / 2 - bStart;
    for (let i = 0; i < nfft; i++) fr[i] = buf[off + i] * win[i];
    fft(fr, p);
    const base = c * rows;
    for (let r = 0; r < rows; r++) {
      let v;
      if (hi[r] > lo[r]) { v = 0; for (let k = lo[r]; k < hi[r]; k++) if (p[k] > v) v = p[k]; }
      else { const f = cf[r] / df, k = Math.floor(f), u = f - k; v = p[k] * (1 - u) + p[k + 1] * u; }
      const q = Math.round((10 * Math.log10(v * norm + 1e-14) + 127.5) * 2);
      out[base + r] = q < 0 ? 0 : q > 255 ? 255 : q;
    }
  }
  return { data: out, cols, rows, t0, hop: hop / sr2, win: nfft / sr2, fmin: SPEC_FMIN, rowCents };
}
