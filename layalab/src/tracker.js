// Matra tracker: tabla onsets from the audio, then the most likely run of matras through the sams marked by ear.
const HOP = 256, NFFT = 1024, RATE = 22050, FPS = RATE / HOP;
// band edges in Hz: baya, low dayan, mid, slap, sizzle
const EDGES = [40, 140, 300, 900, 2500, 5000, 10000], NB = EDGES.length - 1;

function makeFFT(n) {
  const bits = Math.log2(n), rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 2; s <= n; s *= 2) { const h = s / 2, st = n / s;
      for (let a = 0; a < n; a += s) for (let k = 0; k < h; k++) {
        const c = cos[k * st], d = sin[k * st], p = a + k, q = p + h, x = re[q] * c - im[q] * d, y = re[q] * d + im[q] * c;
        re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y; } }
  };
}

// 40 log-spaced channels; onset strength per channel is the rise in log level over two frames
function onsets(y, progress) {
  const N = Math.floor(y.length / HOP), CH = 40, half = NFFT / 2, fft = makeFFT(NFFT), win = new Float64Array(NFFT);
  for (let i = 0; i < NFFT; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / NFFT);
  const hz = RATE / NFFT, e = Array.from({ length: CH + 1 }, (_, i) => Math.round(40 * Math.pow(250, i / CH) / hz));
  for (let i = 1; i <= CH; i++) e[i] = Math.max(e[i], e[i - 1] + 1);
  const mid = Array.from({ length: CH }, (_, i) => (e[i] + e[i + 1]) / 2 * hz), band = mid.map(m => { let b = 0; while (b < NB - 1 && m >= EDGES[b + 1]) b++; return b; });
  const L = new Float32Array(N * CH), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  // two real frames per transform
  for (let f = 0; f < N; f += 2) {
    const a = f * HOP - half, b = a + HOP;
    for (let i = 0; i < NFFT; i++) { re[i] = (y[a + i] || 0) * win[i]; im[i] = (y[b + i] || 0) * win[i]; }
    fft(re, im);
    for (let c = 0; c < CH; c++) { let p = 0, q = 0;
      for (let k = e[c]; k < e[c + 1] && k < half; k++) { const j = NFFT - k, r1 = re[k] + re[j], i1 = im[k] - im[j], r2 = im[k] + im[j], i2 = re[j] - re[k]; p += r1 * r1 + i1 * i1; q += r2 * r2 + i2 * i2; }
      L[f * CH + c] = p; if (f + 1 < N) L[(f + 1) * CH + c] = q; }
    if (progress && f % 4000 === 0) progress(f / N);
  }
  let mx = 0; const s = []; for (let i = 0; i < L.length; i += 97) s.push(L[i]); s.sort((a, b) => a - b); mx = s[Math.floor(s.length * .99)] || 1;
  for (let i = 0; i < L.length; i++) L[i] = Math.log1p(1000 * L[i] / mx);
  const B = Array.from({ length: NB }, () => new Float32Array(N)), odf = new Float32Array(N), nb = new Float32Array(NB); band.forEach(b => nb[b]++);
  for (let f = 1; f < N - 1; f++) for (let c = 0; c < CH; c++) { const d = L[(f + 1) * CH + c] - L[(f - 1) * CH + c]; if (d > 0) { B[band[c]][f] += d / nb[band[c]]; odf[f] += d / CH; } }
  const m = box(odf, 87), raw = odf.map((v, i) => Math.max(0, v - m[i]));
  return { n: N, odf, bands: B, raw, x: smooth(level(odf)) };
}

const box = (x, w) => { const n = x.length, c = new Float64Array(n + 1), o = new Float32Array(n), h = w >> 1; for (let i = 0; i < n; i++) c[i + 1] = c[i] + x[i]; for (let i = 0; i < n; i++) { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1); o[i] = (c[b] - c[a]) / (b - a); } return o; };
// remove the slow background, then scale to the loudness of the strokes around each moment
function level(x) {
  const n = x.length, m = box(x, 87), a = new Float32Array(n); let tot = 0;
  for (let i = 0; i < n; i++) { a[i] = Math.max(0, x[i] - m[i]); tot += a[i]; }
  const s = box(a, 700), g = .3 * tot / n + 1e-9, o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = Math.min(6, a[i] / (s[i] + g));
  return o;
}

const smooth = x => { const o = new Float32Array(x.length); for (let i = 2; i < x.length - 2; i++) o[i] = .25 * (x[i - 2] + x[i + 2]) + .6 * (x[i - 1] + x[i + 1]) + x[i]; return o; };

const COST = { lam: 1.5e4, jit: 150, first: 2000 }, STEP = .0125;
// Most likely run of matras from frame s forward to frame e. Each state is (frame of a matra, period): the period may only
// drift slowly, single matras may fall a little early or late. The run has to pass through every frame in `pins`.
// lo, hi: limits of the period; a performance speeds up more than it slows down.
// unit: score is counted per this many frames. must: the run ends exactly on e. mod: the number of matras from s to e has to be a multiple of this.
function run(x, s, e, P0, { pins = [], must = false, mod = 1, lo = P0 * .62, hi = P0 * 1.45, unit = P0 } = {}) {
  const { lam, jit, first } = COST, n = e - s + 1, K = Math.ceil(Math.log(hi / lo) / STEP) + 1, per = Float32Array.from({ length: K }, (_, k) => lo * Math.exp(k * STEP)), mid = per.map(p => Math.round(p));
  const J = Math.max(2, Math.ceil(P0 * .04)), W = 4, NEG = -1e9, Q = K * mod, R = Math.ceil(hi) + J + 2;
  const M = new Float32Array(R * Q).fill(NEG), S = new Float32Array(Q), bk = new Uint8Array(n * Q), bd = new Int8Array(n * Q);
  const cost = Float32Array.from({ length: 2 * W + 1 }, (_, i) => lam * ((i - W) * STEP) ** 2), P = pins.filter(p => p > s && p <= e).map(p => p - s).sort((a, b) => a - b);
  const spread = t => { const o = (t % R) * Q, h = t * Q; for (let c = 0; c < mod; c++) for (let k = 0, i = c * K; k < K; k++, i++) { let b = NEG, a = k; const z = Math.min(K - 1, k + W); for (let q = Math.max(0, k - W); q <= z; q++) { const v = S[c * K + q] - cost[q - k + W]; if (v > b) { b = v; a = q; } } M[o + i] = b; bk[h + i] = a; } };
  S.fill(NEG); for (let k = 0; k < K; k++) S[k] = -first * Math.log(per[k] / P0) ** 2;
  spread(0);
  let pi = 0, wall = 0, best = NEG, bt = 0, bs = 0;
  for (let t = 1; t < n; t++) {
    while (pi < P.length && P[pi] < t) wall = P[pi++];
    const h = t * Q; let any = false; S.fill(NEG);
    for (let c = 0; c < mod; c++) { const f = ((c + mod - 1) % mod) * K;
      for (let k = 0; k < K; k++) { const p = per[k], m = mid[k]; let b = NEG, a = 0;
        for (let j = -J; j <= J; j++) { const u = t - m - j; if (u < wall || u >= t) continue; const v0 = M[(u % R) * Q + f + k]; if (v0 < NEG / 2) continue; const r = (m + j - p) / p, v = v0 - jit * r * r; if (v > b) { b = v; a = j; } }
        if (b > NEG / 2) { const i = c * K + k; S[i] = b + x[s + t] * p / unit; bd[h + i] = a; any = true; if (must ? t == n - 1 && c == 0 && S[i] > best : t + p >= n - 1 && S[i] > best) { best = S[i]; bt = t; bs = i; } } } }
    if (any) spread(t); else M.fill(NEG, (t % R) * Q, (t % R + 1) * Q);
  }
  if (best <= NEG / 2) return null;
  const out = []; let t = bt, c = bs / K | 0, k = bs % K;
  while (t > 0) { out.push(s + t); const u = t - mid[k] - bd[t * Q + c * K + k]; c = (c + mod - 1) % mod; k = bk[u * Q + c * K + k]; t = u; }
  out.push(s); return { beats: out.reverse(), score: best, last: per[bs % K] };
}

// the stroke nearest to a tap, in frames; the tap itself when nothing was struck there
function snap(x, f, P) { const w = Math.min(10, .2 * P); let b = 1.2, s = Math.round(f); for (let i = Math.max(0, Math.ceil(f - w)); i <= f + w && i < x.length; i++) { const v = x[i] * Math.exp(-.5 * ((i - f + 2) / (w * .6)) ** 2); if (v > b) { b = v; s = i; } } return s; }

// period of the matra around frame f: try the spacings at which the strokes repeat, and keep the one whose matras land on the strongest strokes.
// Spacings near 0.55 s are preferred when several fit.
function period(x, f, span = 16) {
  const n = Math.min(x.length, Math.round(span * FPS)), a = Math.max(0, Math.min(Math.round(f), x.length - n)), y = x.subarray(a, a + n), L = Math.min(Math.ceil(1.4 * FPS), n >> 1); let m = 0; for (const v of y) m += v / y.length;
  const r = new Float32Array(L + 2); for (let l = 0; l < r.length; l++) { let s = 0; for (let i = 0; i + l < y.length; i++) s += (y[i] - m) * (y[i + l] - m); r[l] = s / (y.length - l); }
  const c = []; for (let l = Math.round(.25 * FPS); l <= L; l++) if (r[l] >= r[l - 1] && r[l] >= r[l + 1] && r[l] > 0) c.push(l);
  c.sort((p, q) => r[q] - r[p]); let b = 0, P = .55 * FPS;
  for (const l of c.slice(0, 8)) { const q = run(y, Math.max(0, Math.min(Math.round(f) - a, n - 3 * l)), n - 1, l, { lo: l * .9, hi: l * 1.1 }); if (!q || q.beats.length < 4) continue;
    let v = 0; for (const t of q.beats) v += y[t] / q.beats.length; v *= Math.exp(-.5 * (Math.log2(l / FPS / .55) / .9) ** 2); if (v > b) { b = v; P = (q.beats.at(-1) - q.beats[0]) / (q.beats.length - 1); } }
  return P;
}

// Fill in one section. pins: frames the matras have to pass through, the first one starts the section. end: frame of the next section's first sam, or null.
// P0: matra period to start from.
function fillSection(x, pins, end, P0, back = false) {
  const all = end == null ? pins : [...pins, end], f = run(x, pins[0], end ?? x.length - 1, P0, { pins: all, must: end != null });
  let beats = f ? f.beats : all;
  if (back && pins[0] > P0) { const r = run(Float32Array.from(x.subarray(0, pins[0] + 1)).reverse(), 0, pins[0], P0); if (r) beats = r.beats.slice(1).reverse().map(t => pins[0] - t).concat(beats); }
  return beats;
}

// Count again between two sams so that whole cycles of n matras fit. count: matras found there so far.
// Returns the run and what it costs against the free count; null when the gap is too long to do in one go.
// before: matra period just before the gap; a count that keeps that laya is preferred.
function refit(x, a, b, n, count, before) {
  const g = b - a, unit = g / Math.max(1, count), free = run(x, a, b, unit, { must: true, unit }); let best = null;
  for (const m of new Set([Math.max(1, Math.floor(count / n)), Math.ceil(Math.max(1, count) / n)])) {
    const P = g / m / n, lo = P * .78, hi = P * 1.28, K = Math.ceil(Math.log(hi / lo) / STEP) + 1; if (P < .12 * FPS) continue; if (g * K * n > 2.5e7) return null;
    const r = run(x, a, b, P, { must: true, mod: n, lo, hi, unit }); if (r && (!best || r.score > best.score)) best = r; }
  const jump = p => 300 * Math.log(p / before) ** 2;
  return best && { ...best, cost: (free ? free.score - best.score : 0) + jump(g / (best.beats.length - 1)) - jump(unit) };
}

// Indexes of the first and last matra with tabla under them, going outwards from the marked sams i0..i1.
// raw: onset curve before levelling, where tabla strokes stand far above the melody.
function tablaRange(raw, beats, i0, i1) {
  const v = beats.map(f => Math.max(raw[f] || 0, raw[f - 1] || 0, raw[f + 1] || 0)), med = a => a.sort((p, q) => p - q)[a.length >> 1];
  const go = (i, d) => { let last = i; for (let k = i; k >= 0 && k < v.length; k += d) {
    const back = [], on = []; for (let j = 0; j < 32 && v[k - d * j] != null; j++) back.push(v[k - d * j]); for (let j = 0; back.length < 32 && v[k + d * j] != null && j < 32; j++) back.push(v[k + d * j]); for (let j = 1; j <= 12 && v[k + d * j] != null; j++) on.push(v[k + d * j]);
    const ref = med(back); if (v[k] > .4 * ref) last = k; if (on.length > 2 && med(on) < .3 * ref) { for (let j = 1; j <= 4; j++) if (v[k + d * j] > .6 * ref) last = k + d * j; break; } } return last; };
  return [go(i0, -1), go(i1, 1)];
}

// Work out all matras. sections: [{ taps: [{ f, exact, force }], n, factor, period }], f in frames (exact: not a tap, use as it is),
// period: matra period to start from in frames when it is known, n matras in the taal or 0, one section per change of sam, laya or taal.
// A later sam that already falls on a whole number of cycles leaves the matras alone. One that doesn't makes the matras before it be counted again;
// when that would need an unlikely laya it is reported in `off` instead, unless the listener forces it. quiet: matras counted there until the tabla falls silent, if it does.
// A section with a gap (a frame) begins after the playing left the taal there: no matras between that frame and its first sam.
// from, to: frames where the listener says the taal starts and ends.
function fillAll({ x: whole, raw }, sections, from = null, to = null) {
  const place = (t, P) => t.exact ? Math.round(t.f) : snap(whole, t.f, P);
  const starts = sections.map(s => place(s.taps[0], .5 * FPS)), beats = [], out = [], nearest = (a, f) => { let b = 0; for (let i = 1; i < a.length; i++) if (Math.abs(a[i] - f) < Math.abs(a[b] - f)) b = i; return b; };
  sections.forEach((s, q) => { const x = whole.subarray(0, sections[q + 1]?.gap != null ? Math.max(starts[q] + 2, Math.round(sections[q + 1].gap) + 1) : whole.length);
    const gap = sections[q + 1]?.gap ?? null, end = q + 1 < starts.length && gap == null ? starts[q + 1] : null, a = starts[q], n = s.n, was = s.gap != null && beats.length > 8 ? beats.slice(-17) : null;
    // with a gap the section stops there, and the one after it begins at the laya the playing left with
    let P = s.period ? s.period * (s.factor || 1) : was ? (was.at(-1) - was[0]) / (was.length - 1) * (s.factor || 1) / (sections[q - 1].factor || 1) : period(x, a) * (s.factor || 1);
    // two sams are at least one cycle apart, which settles laya that was taken as half as fast
    if (n && s.taps[1]) { const g = s.taps[1].f - a, c = Math.max(1, Math.round(g / n / P)), p = g / n / c; if (Math.abs(Math.log(p / P)) < .3 || (g / n < .7 * P && (s.factor || 1) == 1)) P = p; }
    let b = fillSection(x, [a], end, P, q == 0), prev = b.indexOf(a); const idx = [prev], off = [];
    for (let i = 1; i < s.taps.length; i++) { let k = nearest(b, s.taps[i].f); const count = k - prev, far = Math.abs(b[k] - s.taps[i].f + 3) > .22 * ((b[k + 1] ?? 2 * b[k] - b[k - 1]) - b[k]);
      if (n && (count % n || far)) { const p0 = b[prev], z = Math.max(0, prev - 9), before = prev - z > 3 ? (p0 - b[z]) / (prev - z) : P, loc = count > 0 ? (b[k] - p0) / count : P, p1 = place(s.taps[i], loc), r = p1 > p0 + loc ? refit(x, p0, p1, n, count, before) : null;
        if (r && (s.taps[i].force || r.cost < (count % n ? 10 : 1.5))) { b = b.slice(0, prev).concat(r.beats.slice(0, -1), fillSection(x, [p1], end, r.last)); k = b.indexOf(p1); }
        else if (count % n) { const q = tablaRange(raw, b.slice(0, k + 1), prev, prev)[1]; off.push({ i, count, canFit: !!r, quiet: k - q > 4 ? q - prev : null }); } }
      idx.push(k); prev = k; }
    if (q && beats.at(-1) === b[0]) beats.pop();
    const base = beats.length; for (const f of b) beats.push(f); out.push({ start: base + idx[0], marks: idx.map(i => i + base), off, period: P });
  });
  const lo = out[0].marks[0], hi = out.at(-1).marks.at(-1); let [i0, i1] = tablaRange(raw, beats, lo, hi);
  if (from != null) i0 = Math.min(lo, nearest(beats, from)); if (to != null) i1 = Math.max(hi, nearest(beats, to));
  for (const o of out) { o.start -= i0; o.marks = o.marks.map(i => i - i0); }
  return { beats: beats.slice(i0, i1 + 1), sections: out };
}

if (typeof module !== 'undefined') module.exports = { HOP, RATE, FPS, NB, onsets, level, box, smooth, run, snap, period, fillSection, refit, tablaRange, fillAll };
