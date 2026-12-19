// Sa (tonic) analysis: a JavaScript port of swaralab/sa.py and swaralab/segments.py.
// Pure functions, no DOM: runs in the Web Worker and in Node (tests).
// Keep in step with the Python originals; web/test/parity.mjs compares the two.

export const ANALYSIS_SR = 44100;
export const N_FFT = 32768;
export const HOP = N_FFT / 2;
export const STEADY_MIN = 5.0;
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// ---- FFT (radix-2, real input via a half-size complex FFT) -------------------------------
export function makeFFT(n) {
  const m = n / 2, bits = Math.log2(m);
  const rev = new Uint32Array(m);
  for (let i = 0; i < m; i++) { let r = 0, x = i; for (let b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  const cos = new Float64Array(m / 2), sin = new Float64Array(m / 2);
  for (let i = 0; i < m / 2; i++) { cos[i] = Math.cos(-2 * Math.PI * i / m); sin[i] = Math.sin(-2 * Math.PI * i / m); }
  const tc = new Float64Array(m), ts = new Float64Array(m);
  for (let k = 0; k < m; k++) { tc[k] = Math.cos(-2 * Math.PI * k / n); ts[k] = Math.sin(-2 * Math.PI * k / n); }
  const re = new Float64Array(m), im = new Float64Array(m);
  // power spectrum |rfft(x)|^2, length n/2+1, written into out
  return function power(x, out) {
    for (let i = 0; i < m; i++) { const j = rev[i]; re[j] = x[2 * i]; im[j] = x[2 * i + 1]; }
    for (let size = 2; size <= m; size <<= 1) {
      const half = size >> 1, step = m / size;
      for (let s = 0; s < m; s += size) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * step], wi = sin[k * step];
          const a = s + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
    for (let k = 0; k <= m; k++) {
      const k1 = k % m, k2 = (m - k) % m;
      const ar = re[k1], ai = im[k1], br = re[k2], bi = -im[k2];
      const er = (ar + br) / 2, ei = (ai + bi) / 2;          // even part
      const or_ = (ai - bi) / 2, oi = -(ar - br) / 2;        // odd part (divided by j)
      const c = k === m ? -1 : tc[k], s = k === m ? 0 : ts[k];
      const xr = er + (or_ * c - oi * s), xi = ei + (or_ * s + oi * c);
      out[k] = xr * xr + xi * xi;
    }
  };
}
let _fft = null;
const fftPower = (x, out) => (_fft || (_fft = makeFFT(N_FFT)))(x, out);
const HANN = (() => { const w = new Float64Array(N_FFT); for (let i = 0; i < N_FFT; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N_FFT - 1)); return w; })();

// iterate frames of x (Float32Array, 44.1 kHz): cb(startSample, powerSpectrum)
export function forFrames(x, cb) {
  const buf = new Float64Array(N_FFT), p = new Float64Array(N_FFT / 2 + 1);
  for (let s = 0; s + N_FFT <= x.length; s += HOP) {
    for (let i = 0; i < N_FFT; i++) buf[i] = x[s + i] * HANN[i];
    fftPower(buf, p);
    cb(s, p);
  }
}

// ---- harmonic score ---------------------------------------------------------------------
const DF = ANALYSIS_SR / N_FFT;
const MED = Math.max(3, Math.floor(40 / DF)) | 1;   // scipy median_filter size in sa.py

// whitened log spectrum w = logspec - median_filter(logspec), computed lazily per bin
function whitener(logspec) {
  const n = logspec.length, h = MED >> 1, cache = new Float64Array(n).fill(NaN), win = new Float64Array(MED);
  return function w(i) {
    let v = cache[i];
    if (v === v) return v;
    for (let k = -h; k <= h; k++) {
      let j = i + k;
      if (j < 0) j = -j - 1; else if (j >= n) j = 2 * n - j - 1;   // scipy 'reflect'
      win[k + h] = logspec[j];
    }
    win.sort();
    v = logspec[i] - win[h];
    cache[i] = v;
    return v;
  };
}

export function harmonicScore(logspec, f0s, nHarm = 16, w = whitener(logspec)) {
  const n = logspec.length, out = new Float64Array(f0s.length);
  for (let j = 0; j < f0s.length; j++) {
    let s = 0;
    for (let k = 1; k <= nHarm; k++) {
      const pos = k * f0s[j] / DF;
      let v;
      if (pos <= 0) v = w(0); else if (pos >= n - 1) v = w(n - 1);
      else { const i = Math.floor(pos), f = pos - i; v = w(i) * (1 - f) + w(i + 1) * f; }
      s += v / Math.sqrt(k);
    }
    out[j] = s;
  }
  return out;
}

const median = a => { const b = Float64Array.from(a).sort(), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };

export function refine(logspec, coarseHz, spanCents = 40, step = 0.25, w) {
  const f0s = [];
  for (let c = -spanCents; c <= spanCents + 1e-9; c += step) f0s.push(coarseHz * 2 ** (c / 1200));
  const s = harmonicScore(logspec, f0s, 16, w || whitener(logspec));
  let i = 0; for (let k = 1; k < s.length; k++) if (s[k] > s[i]) i = k;
  return [f0s[i], s[i] - median(s)];
}

export function coarseSpectral(logspec, fmin, fmax, w) {
  const f0s = [];
  const top = 1200 * Math.log2(fmax / fmin);
  for (let c = 0; c < top; c += 2) f0s.push(fmin * 2 ** (c / 1200));
  const s = harmonicScore(logspec, f0s, 16, w || whitener(logspec));
  let i = 0; for (let k = 1; k < s.length; k++) if (s[k] > s[i]) i = k;
  return f0s[i];
}

export function pcDistance(a, b) { const c = 1200 * Math.log2(a / b); return Math.abs((((c + 600) % 1200) + 1200) % 1200 - 600); }

export function noteOf(hz) {   // 'E3 +12c'
  const midi = 69 + 12 * Math.log2(hz / 440), n = Math.round(midi), c = 100 * (midi - n);
  return `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1} ${c >= 0 ? "+" : "−"}${Math.abs(c).toFixed(0)}c`;
}

// ---- whole-file estimate (sa.estimate_sa) -------------------------------------------------
export function avgLogSpectrum(x) {
  const acc = new Float64Array(N_FFT / 2 + 1); let frames = 0;
  forFrames(x, (s, p) => { for (let i = 0; i < acc.length; i++) acc[i] += p[i]; frames++; });
  if (!frames) throw new Error("recording too short for Sa estimation (need at least ~1 s)");
  for (let i = 0; i < acc.length; i++) acc[i] = Math.log(acc[i] / frames + 1e-12);
  return acc;
}

// tonic(x) -> coarse Hz from Essentia (or null when unavailable)
export function estimateSa(x, { method = "auto", fmin = 100, fmax = 375, tonic = null, maxSeconds = 900 } = {}) {
  if (maxSeconds && x.length > maxSeconds * ANALYSIS_SR) x = x.subarray(0, maxSeconds * ANALYSIS_SR);
  const ls = avgLogSpectrum(x), w = whitener(ls);
  const one = m => {
    const coarse = m === "essentia" ? tonic(x) : coarseSpectral(ls, fmin, fmax, w);
    const [hz, sharp] = refine(ls, coarse, 40, 0.25, w);
    return { hz, method: m, coarse, sharp };
  };
  if (method !== "auto") return one(method);
  if (!tonic) { const e = one("spectral"); e.agree = null; e.candidates = [e]; return e; }
  const ess = one("essentia"), spec = one("spectral");
  return { ...ess, method: "auto", agree: pcDistance(ess.hz, spec.hz) < 50, candidates: [ess, spec] };
}

// ---- segment voting (segments.analyse) ----------------------------------------------------
export function analyse(xFull, { start = null, end = null, segmentSeconds = 30, fmin = 100, fmax = 375,
                                 tonic = null, progress = () => {} } = {}) {
  const sr = ANALYSIS_SR, duration = xFull.length / sr;
  const a = Math.max(0, start || 0), b = Math.min(duration, end != null ? end : duration);
  if (b - a < 2) throw new Error(`analysis window too short (${(b - a).toFixed(1)} s); need at least 2 s`);
  const x = xFull.subarray(Math.floor(a * sr), Math.floor(b * sr));
  const nb = N_FFT / 2 + 1;

  // 1. per-segment average spectra
  const segLen = Math.min(segmentSeconds, b - a), hopS = segLen / 2;
  let starts = [];
  for (let t = 0; t <= Math.max(b - a - segLen, 0) + 1e-9; t += hopS) starts.push(t);
  if (!starts.length || starts[starts.length - 1] + segLen < (b - a) - 1) starts.push(Math.max(0, (b - a) - segLen));
  const acc = starts.map(() => new Float64Array(nb)), cnt = new Float64Array(starts.length);
  const totalFrames = Math.max(1, Math.floor((x.length - N_FFT) / HOP) + 1);
  let done = 0;
  const droneFrames = [], frameEnergy = [];
  forFrames(x, (s, p) => {
    const t = (s + N_FFT / 2) / sr;
    droneFrames.push(bandDb(p)); let en = 0; for (let k = 0; k < nb; k++) en += p[k]; frameEnergy.push(en);
    for (let i = 0; i < starts.length; i++) if (starts[i] <= t && t < starts[i] + segLen) {
      const A = acc[i]; for (let k = 0; k < nb; k++) A[k] += p[k]; cnt[i]++;
    }
    if (++done % 200 === 0) progress(0.45 * done / totalFrames);
  });
  if (cnt.every(c => c === 0)) throw new Error("recording too short for Sa estimation (need at least ~1 s)");

  // 2. per-segment estimate + steadiness
  const segments = [];
  const segLog = [];
  for (let i = 0; i < starts.length; i++) {
    if (!cnt[i]) continue;
    const ls = new Float64Array(nb); for (let k = 0; k < nb; k++) ls[k] = Math.log(acc[i][k] / cnt[i] + 1e-12);
    const w = whitener(ls);
    const coarse = coarseSpectral(ls, fmin, fmax, w);
    const [hz, sharp] = refine(ls, coarse, 40, 0.25, w);
    const steady = sharp >= STEADY_MIN;
    segments.push({ start: a + starts[i], end: a + starts[i] + segLen, hz: steady ? hz : null, steadiness: sharp,
                    label: steady ? "" : "unsteady", idx: i });
  }
  progress(0.5);

  const drone = detectDrone(droneFrames, frameEnergy);

  // 3. vote
  const steady = segments.filter(s => s.hz);
  if (!steady.length) {
    let est = estimateSa(x, { tonic, fmin, fmax }), switched = false;
    // No steady segment (typical for voice: vibrato and drift). Same rule as the vote below: a heard drone's tuning
    // picks between Essentia and spectral; with no drone, Essentia's 4th/5th slip (it picks Pa or Ma) means spectral wins.
    const cs = est.candidates || [];
    if (cs.length === 2 && est.agree === false) {
      const [e, sp] = cs;
      const pick = drone.saHz ? cs.find(c => pcDistance(c.hz, drone.saHz) < 50)
                 : (!drone.present && isFifthOrFourth(e.hz, sp.hz) ? sp : null);
      if (pick && pick !== e) { est = { ...pick, method: "auto", agree: false, candidates: cs }; switched = !!drone.saHz; }
    }
    segments.forEach(s => s.label = "unsteady");
    return finish({ estimate: est, segments, votes: 0, steady: 0, musicStart: a, musicEnd: b, duration, window: [a, b],
                    fallback: true, mixed: false, drone, switched });
  }
  let best = null, bestW = -1;
  for (const c of steady) {
    const w = steady.filter(s => pcDistance(s.hz, c.hz) < 35).reduce((t, s) => t + s.steadiness, 0);
    if (w > bestW) { best = c; bestW = w; }
  }
  // With a tanpura, the spectral vote can pick its loud Pa (or Ma) string. The drone's own tuning settles it:
  // when a drone is heard, Sa is the pitch class of its lowest string (drone.saHz), so the steady segments that
  // agree with it win. (Test set 2026-12-17: drone Sa had the right pitch class in 6 of 6 drone files.)
  let switched = false;
  if (drone.saHz && pcDistance(best.hz, drone.saHz) >= 50) {
    let alt = null, altW = 0;
    for (const c of steady) if (pcDistance(c.hz, drone.saHz) < 50) {
      const w = steady.filter(q => pcDistance(q.hz, c.hz) < 35).reduce((t, q) => t + q.steadiness, 0);
      if (w > altW) { alt = c; altW = w; }
    }
    if (alt) { best = alt; switched = true; }
  }
  for (const s of steady) s.label = pcDistance(s.hz, best.hz) < 35 ? "sa" : "other";
  const agreeing = segments.filter(s => s.label === "sa");
  const others = steady.filter(s => s.label === "other");
  let secondHz = null, secondW = 0;
  for (const c of others) {
    const w = others.filter(s => pcDistance(s.hz, c.hz) < 35).reduce((t, s) => t + s.steadiness, 0);
    if (w > secondW) { secondHz = c.hz; secondW = w; }
  }
  let mixed = secondHz != null && secondW >= 0.25 * steady.reduce((t, s) => t + s.steadiness, 0);
  // a strong Pa or Ma is not a second Sa (the usual reason the vote splits), so don't call it "more than one Sa"
  const secondIsPaMa = mixed && isFifthOrFourth(secondHz, best.hz);
  // with a drone tuned to the chosen Sa, the tuning didn't change: the other cluster is a held swar (e.g. Ga in Yaman)
  const secondIsSwar = mixed && !secondIsPaMa && !!drone.saHz && pcDistance(best.hz, drone.saHz) < 50;
  if (secondIsPaMa || secondIsSwar) mixed = false;

  // 4. final refinement on agreeing segments
  const pooled = new Float64Array(nb); let pc = 0;
  for (const s of agreeing) { const A = acc[s.idx]; for (let k = 0; k < nb; k++) pooled[k] += A[k]; pc += cnt[s.idx]; }
  for (let k = 0; k < nb; k++) pooled[k] = Math.log(pooled[k] / pc + 1e-12);
  const pw = whitener(pooled);
  const [hz, sharp] = refine(pooled, best.hz, 25, 0.25, pw);
  const est = { hz, method: "segments", coarse: best.hz, sharp, agree: null };

  // 5. Essentia cross-check on the agreeing audio
  if (tonic) {
    const parts = mergeSegs(agreeing).map(s => x.subarray(Math.floor((s.start - a) * sr), Math.floor((s.end - a) * sr)));
    const len = parts.reduce((t, p) => t + p.length, 0), y = new Float32Array(len);
    let o = 0; for (const p of parts) { y.set(p, o); o += p.length; }
    const essCoarse = tonic(y);
    const [essHz] = refine(pooled, essCoarse, 40, 0.25, pw);
    est.agree = pcDistance(essHz, est.hz) < 50;
    est.candidates = [{ hz: essHz, method: "essentia", coarse: essCoarse }, { hz: est.hz, method: "spectral", coarse: best.hz }];
  }
  progress(0.6);

  // 6. music boundaries: per-frame Sa salience, smoothed over ~3 s
  const ft = [], sal = [];
  done = 0;
  forFrames(x, (s, p) => {
    ft.push((s + N_FFT / 2) / sr + a);
    const ls = new Float64Array(nb); for (let k = 0; k < nb; k++) ls[k] = Math.log(p[k] + 1e-12);
    sal.push(harmonicScore(ls, [hz])[0]);
    if (++done % 200 === 0) progress(0.6 + 0.4 * done / totalFrames);
  });
  const k = Math.max(1, Math.round(3.0 / (HOP / sr)));
  const salS = convolveSame(sal, k);
  const inMusic = ft.map(t => agreeing.some(s => t >= s.start && t < s.end));
  const vals = salS.filter((v, i) => inMusic[i]);
  const ref = vals.length ? median(vals) : median(salS);
  const frameOn = salS.map(v => v >= 0.5 * ref);
  const on = frameOn.map((v, i) => v ? i : -1).filter(i => i >= 0);
  const lead = 1.0;
  const musicStart = on.length ? Math.max(a, ft[on[0]] - HOP / sr - lead) : a;
  const musicEnd = on.length ? Math.min(b, ft[on[on.length - 1]] + HOP / sr + lead) : b;
  return finish({ estimate: est, segments, votes: agreeing.length, steady: steady.length, musicStart, musicEnd,
                  duration, window: [a, b], frameTimes: ft, frameOn, mixed, secondHz, secondIsPaMa, secondIsSwar, drone, switched });
}

export function isFifthOrFourth(h1, h2) { const d = pcDistance(h1, h2); return Math.abs(d - 500) < 50; }   // 700 c folds to 500

// ---- tanpura (drone) detector -----------------------------------------------------------------
// A drone leaves sharp spectral peaks that are there ALL the time, even when the melody rests. Per bin, take a
// low percentile over time (what is always there) and look for peaks standing well above its local floor.
// Test set 2026-12-17: flute alone <= ~11 dB and <= 2 peaks; with tanpura >= ~20 dB and 6 peaks.
const DRONE_LO = Math.round(40 / DF), DRONE_HI = Math.round(900 / DF);
function bandDb(p) { const o = new Float32Array(DRONE_HI - DRONE_LO); for (let k = 0; k < o.length; k++) o[k] = 10 * Math.log10(p[DRONE_LO + k] + 1e-20); return o; }
export function detectDrone(frames, energy, { minPeaks = 4, minDb = 16 } = {}) {
  if (frames.length < 8) return { present: false, peakDb: 0, peaks: [] };
  const eMax = [...energy].sort((u, v) => u - v)[Math.floor(0.95 * (energy.length - 1))];
  const use = frames.filter((f, i) => energy[i] > eMax * 1e-4);           // skip digital silence and fades
  const nbin = frames[0].length, D = new Float64Array(nbin), col = new Float64Array(use.length);
  for (let k = 0; k < nbin; k++) { for (let i = 0; i < use.length; i++) col[i] = use[i][k]; col.sort(); D[k] = col[Math.floor(0.2 * (use.length - 1))]; }
  const h = Math.round(135 / DF), base = new Float64Array(nbin), win = [];
  for (let k = 0; k < nbin; k++) {                                         // running median, ~270 Hz wide
    win.length = 0; for (let j = Math.max(0, k - h); j <= Math.min(nbin - 1, k + h); j++) win.push(D[j]);
    win.sort((u, v) => u - v); base[k] = win[win.length >> 1];
  }
  const lo = Math.round(60 / DF) - DRONE_LO, hi = Math.round(700 / DF) - DRONE_LO, sep = Math.round(13 / DF), peaks = [];
  for (let k = lo; k < hi; k++) {
    const v = D[k] - base[k]; if (v < 6) continue;
    let isMax = true; for (let j = Math.max(0, k - sep); j <= Math.min(nbin - 1, k + sep); j++) if (D[j] > D[k]) { isMax = false; break; }
    if (isMax) peaks.push({ hz: (k + DRONE_LO) * DF, db: v });
  }
  peaks.sort((u, v) => v.db - u.db);
  const top = peaks.slice(0, 6), peakDb = top.length ? top[0].db : 0, present = top.length >= minPeaks && peakDb >= minDb;
  return { present, peakDb, peaks: top.map(q => Math.round(q.hz)), saHz: present ? droneFundamental(top.map(q => q.hz)) : null };
}
// The lowest tanpura string's pitch: the f0 (55-200 Hz) whose harmonics explain most of the drone peaks (ties go
// to the higher f0, so not a sub-harmonic). Only its pitch class is used.
function droneFundamental(pk) {
  let best = null, bestN = 0;
  for (let f0 = 55; f0 <= 200; f0 += 0.1) {
    let n = 0; for (const p of pk) { const k = Math.round(p / f0); if (k >= 1 && Math.abs(p - k * f0) < 0.015 * p) n++; }
    if (n > bestN || (n === bestN && n > 0)) { best = f0; bestN = n; }
  }
  return bestN >= 3 ? best : null;
}

// numpy.convolve(sal, ones(k)/k, mode='same')
function convolveSame(v, k) {
  const n = v.length, out = new Array(n), off = Math.floor((k - 1) / 2);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < k; j++) { const idx = i + off - j; if (idx >= 0 && idx < n) s += v[idx]; }
    out[i] = s / k;
  }
  return out;
}

function mergeSegs(segs) {
  const out = [];
  for (const s of [...segs].sort((p, q) => p.start - q.start)) {
    if (out.length && s.start <= out[out.length - 1].end) out[out.length - 1].end = Math.max(out[out.length - 1].end, s.end);
    else out.push({ start: s.start, end: s.end });
  }
  return out;
}

function finish(an) {
  an.estimate.note = noteOf(an.estimate.hz);
  an.timeline = timeline(an);
  an.confidence = confidence(an);
  return an;
}

export function timeline(an, minSpan = 6.0) {
  const ft = an.frameTimes, on = an.frameOn;
  if (!ft || !ft.length) return [[an.window[0], an.window[1], `Sa ${an.estimate.note}`]];
  const others = an.segments.filter(s => s.label === "other");
  const labels = ft.map((t, i) => {
    if (on[i]) return `Sa ${an.estimate.note}`;
    const o = others.find(s => s.start <= t && t < s.end);
    return o ? (an.mixed ? `different Sa? (~${noteOf(o.hz).split(" ")[0]})` : `held ~${noteOf(o.hz).split(" ")[0]}, same Sa`) : "no steady Sa (speech, silence, applause?)";
  });
  const edges = [an.window[0]]; for (let i = 1; i < ft.length; i++) edges.push((ft[i] + ft[i - 1]) / 2); edges.push(an.window[1]);
  let spans = [];
  labels.forEach((lab, i) => {
    if (spans.length && spans[spans.length - 1][2] === lab) spans[spans.length - 1][1] = edges[i + 1];
    else spans.push([edges[i], edges[i + 1], lab]);
  });
  let changed = true;
  while (changed && spans.length > 1) {
    changed = false;
    for (let i = 0; i < spans.length; i++) {
      if (spans[i][1] - spans[i][0] < minSpan) {
        const j = i > 0 ? i - 1 : i + 1, lo = Math.min(i, j), hi = Math.max(i, j);
        spans.splice(lo, hi - lo + 1, [spans[lo][0], spans[hi][1], spans[j][2]]);
        changed = true; break;
      }
    }
    const merged = [spans[0]];
    for (const sp of spans.slice(1)) { if (sp[2] === merged[merged.length - 1][2]) merged[merged.length - 1][1] = sp[1]; else merged.push(sp); }
    spans = merged;
  }
  return spans;
}

// cli._confidence_lines
export function confidence(an) {
  const est = an.estimate, lines = []; let ok = true;
  if (an.mixed) {
    lines.push(`Confidence: LOW. This file seems to contain more than one Sa (mainly ${est.note}, but also ~${noteOf(an.secondHz)}). See the timeline.`,
               "Analyse each part separately with From / To.");
    ok = false;
  }
  const droneSa = an.drone && an.drone.saHz, droneOk = droneSa && pcDistance(droneSa, est.hz) < 50;
  if (droneSa && !droneOk) {
    lines.push(`Confidence: LOW. A tanpura is heard, tuned to ${noteOf(droneSa).split(" ")[0]} as Sa, but no steady part of the melody agrees.`, "Check by ear.");
    ok = false;
  } else if (est.agree === false && droneOk) {
    lines.push(`Confidence: medium. The tanpura's tuning confirms Sa; Essentia picked ${noteOf(est.candidates[0].hz).split(" ")[0]} (its Pa or Ma).`);
  } else if (est.agree === false && !an.drone?.present && isFifthOrFourth(est.candidates[0].hz, est.candidates[1].hz)) {
    const [e] = est.candidates;
    lines.push(`Confidence: medium. No tanpura heard, so the spectral method is trusted; Essentia picked ${noteOf(e.hz).split(" ")[0]} (its Pa or Ma), which it tends to do without a drone.`);
  } else if (est.agree === false) {
    const [e, s] = est.candidates;
    lines.push("Confidence: LOW. The two methods disagree:", `essentia: ${noteOf(e.hz)} (${e.hz.toFixed(2)} Hz)`,
               `spectral: ${noteOf(s.hz)} (${s.hz.toFixed(2)} Hz)`, "Often one of them has picked Pa (or Ma) instead of Sa. Check by ear.");
    ok = false;
  } else if (ok) {
    lines.push(`Confidence: ${est.agree ? "high" : "medium"}. ${an.votes} of ${an.steady} steady segments agree` +
               (est.agree ? "; Essentia agrees" : est.agree == null ? "; no Essentia cross-check" : "") + (droneOk ? "; the tanpura's tuning agrees." : "."));
  }
  if (an.switched) lines.push("Tanpura heard: Sa set by its tuning (the melody alone pointed to its Pa or Ma).");
  if (an.secondIsPaMa) lines.push(`Note: Pa or Ma (~${noteOf(an.secondHz).split(" ")[0]}) is also strong; it is not taken as a second Sa.`);
  if (an.secondIsSwar) lines.push(`Note: ~${noteOf(an.secondHz).split(" ")[0]} is also strong (a held swar); the tanpura stays on Sa, so it is not taken as a second Sa.`);
  return { ok, lines };
}
