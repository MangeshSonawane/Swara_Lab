// Finds the laya and the length of the cycle with no marks. Input: what onsets() in tracker.js returns.
// 1. autoBeats follows an even pulse through the whole recording. 2. findCycles looks in each stretch for the number of pulses
// after which the strokes repeat. 3. The pulse can be the matra, half a matra or two matras, so each stretch gets a list of readings.
const CY = { WIN: 75, STEP: 25, MIN: 5, MAX: 40, NEAR: .92, LOW: .04, FAINT: .015, HIGH: .1, COUNTS: [6, 7, 8, 9, 10, 11, 12, 14, 15, 16] };

// Most likely run of pulses, .29 to 2.1 s apart. State: (period, place within it); the period may change only on a pulse.
function autoBeats(raw, fps, lam = 60) {
  const n = raw.length, dec = 2, T = Math.floor(n / dec), rate = fps / dec, c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + raw[i];
  const g = .3 * c[n] / n + 1e-9, on = new Float32Array(T), no = new Float32Array(T);
  for (let t = 0; t < T; t++) { const f = t * dec, a = Math.max(0, f - 350), b = Math.min(n, f + 350); let v = 0; for (let i = Math.max(0, f - 1); i < Math.min(n, f + 3); i++) v = Math.max(v, raw[i]);
    const q = Math.min(8, Math.max(1e-3, v / ((c[b] - c[a]) / (b - a) + g))) / 2.5, r = q ** 1.5, p = Math.min(.995, Math.max(.005, r / (1 + r))); on[t] = Math.log(p); no[t] = Math.log((1 - p) / 12); }
  const per = [...new Set(Array.from({ length: 60 }, (_, i) => Math.round(rate * .29 * Math.pow(2.1 / .29, i / 59))))], K = per.length, off = new Int32Array(K + 1); per.forEach((p, k) => off[k + 1] = off[k] + p);
  const cost = new Float32Array(K * K); for (let k = 0; k < K; k++) for (let j = 0; j < K; j++) cost[k * K + j] = lam * Math.abs(Math.log(per[k] / per[j]));
  // each period keeps a ring, so moving on by one frame costs one step per period; the "no stroke" scores are added up on the side
  const ring = new Float64Array(off[K]), from = new Uint8Array(T * K), end = new Float64Array(K); let sum = 0;
  for (let t = 0; t < T; t++) {
    for (let k = 0; k < K; k++) end[k] = ring[off[k] + t % per[k]] + sum;
    sum += no[t];
    for (let k = 0; k < K; k++) { let m = -Infinity, a = 0; for (let j = 0; j < K; j++) { const v = end[j] - cost[k * K + j]; if (v > m) { m = v; a = j; } } from[t * K + k] = a; ring[off[k] + t % per[k]] = m + on[t] - sum; }
  }
  let best = -Infinity, k = 0, t = 0; for (let j = 0; j < K; j++) for (let d = 0; d < per[j] && d < T; d++) { const u = T - 1 - d, v = ring[off[j] + u % per[j]]; if (v > best) { best = v; k = j; t = u; } }
  const out = []; while (t >= 0) { out.push(t * dec); k = from[t * K + k]; t -= per[k]; }
  return out.reverse();
}

// stroke strength in each band on every pulse and halfway between
function pulseFeatures(bands, beats) {
  const D = bands.length * 2, F = new Float32Array((beats.length - 1) * D);
  for (let i = 0; i + 1 < beats.length; i++) for (let h = 0; h < 2; h++) { const f = Math.round(beats[i] + h * (beats[i + 1] - beats[i]) / 2);
    bands.forEach((b, q) => { let v = 0; for (let j = Math.max(0, f - 3); j <= f + 4 && j < b.length; j++) v = Math.max(v, b[j]); F[i * D + h * bands.length + q] = v; }); }
  return { F, D };
}

// share of the variation explained by a pattern that repeats every c pulses, corrected so that chance gives 0
function repeats({ F, D }, a, z) {
  const N = z - a, X = new Float32Array(N * D), r = {};
  for (let d = 0; d < D; d++) { let m = 0, s = 0; for (let i = 0; i < N; i++) m += F[(a + i) * D + d] / N; for (let i = 0; i < N; i++) s += (F[(a + i) * D + d] - m) ** 2 / N; s = Math.sqrt(s) + 1e-9; for (let i = 0; i < N; i++) X[i * D + d] = Math.max(-3, Math.min(3, (F[(a + i) * D + d] - m) / s)); }
  let tot = 0; for (const v of X) tot += v * v;
  for (let c = CY.MIN; c <= CY.MAX && N >= 3 * c; c++) { const m = new Float64Array(c * D), k = new Int32Array(c); for (let i = 0; i < N; i++) { k[i % c]++; for (let d = 0; d < D; d++) m[i % c * D + d] += X[i * D + d]; }
    let fit = 0; for (let j = 0; j < c; j++) for (let d = 0; d < D; d++) fit += m[j * D + d] ** 2 / k[j]; r[c] = 1 - (tot - fit) / (N - c) / (tot / (N - 1)); }
  return r;
}

// the shortest cycle that explains nearly as much as the best one, and how far it is ahead of cycles that are not its multiples or parts
function pick(r) {
  const c = Object.keys(r).map(Number); if (!c.length) return { n: 0, lead: 0 }; const top = c.reduce((a, b) => r[b] > r[a] ? b : a), n = c.find(k => top % k == 0 && r[k] >= CY.NEAR * r[top]) || top;
  return { n, lead: r[n] - Math.max(0, ...c.filter(k => k % n && n % k).map(k => r[k])) };
}

// Ways to read a cycle of n pulses as a taal, likeliest first. speed: matras per pulse.
// twice: the pattern of 2n pulses explains clearly more than that of n, so n is likely only half a cycle.
// pace: pulses a minute. A 14-matra taal is rarely that fast, so a quick 14 is more likely Rupak counted in half matras.
function readings(n, twice = false, pace = 0) {
  const out = [], add = (m, speed) => { if (CY.COUNTS.includes(m) && !out.some(o => o.matras == m && o.speed == speed)) out.push({ matras: m, speed }); };
  if (n == 14 && pace > 140) add(7, .5);
  if (twice) add(n, .5);
  if (n == 8 || n == 5) add(2 * n, 1);   // the two halves of Teentaal and Jhaptaal sound alike
  add(n, 1); if (n >= 9) add(n, .5); if (n % 2 == 0) add(n / 2, .5); add(2 * n, 1); add(2 * n, 2); return out;
}

// Stretches of the recording with one cycle: { from, to (frames), pulses, readings: [{ matras, laya: [start, end] in matras a minute }], sure: 'high' | 'low' }.
// Stretches where nothing repeats (alaap, solo, unclear) are left out.
function findCycles(on, fps) {
  const beats = autoBeats(on.raw, fps), P = pulseFeatures(on.bands, beats), W = [], at = f => { let l = 0, h = beats.length; while (l < h) { const m = l + h >> 1; beats[m] < f ? l = m + 1 : h = m; } return l; }, end = beats.length - 1, last = on.n / fps;
  for (let s = 0; s == 0 || s + CY.WIN - CY.STEP < last; s += CY.STEP) { const a = at(s * fps), z = Math.min(end, at((s + CY.WIN) * fps)); if (z - a < 24) continue; const r = repeats(P, a, z); W.push({ s, r, ...pick(r) }); }
  const kin = (a, b) => Math.max(a, b) % Math.min(a, b) == 0 && Math.max(a, b) <= 4 * Math.min(a, b), runs = [];
  for (const w of W) { if (w.lead < CY.LOW) continue; const g = runs.at(-1); if (g && w.s - g.at(-1).s <= 3 * CY.STEP && kin(w.n, g.n)) g.push(w); else { const q = [w]; q.n = w.n; runs.push(q); } }
  // the ends of a stretch are often played freely: take in the windows next to it that still show the same cycle, only less clearly
  for (const g of runs) g.core = [...g];
  for (const g of runs) { const used = w => runs.some(q => q.includes(w)); for (const d of [-1, 1]) for (;;) { const e = d < 0 ? g[0] : g.at(-1), w = W[W.indexOf(e) + d]; if (!w || used(w) || w.lead < CY.FAINT || !kin(w.n, g.n)) break; d < 0 ? g.unshift(w) : g.push(w); } }
  const out = []; for (const g of runs) { const r = {}; for (const c of Object.keys(g.core[0].r)) if (g.core.every(w => c in w.r)) r[c] = g.core.reduce((s, w) => s + w.r[c], 0) / g.core.length;
    const { n, lead } = pick(r), from = g[0].s + CY.STEP * (g[0].s ? 1 : 0), to = Math.min(last, g.at(-1).s + CY.WIN - (g.at(-1).s + CY.WIN < last ? CY.STEP : 0)), a = at(from * fps), z = Math.min(end, at(to * fps)), mid = (i, j) => { const d = []; for (let q = i; q < j; q++) d.push(beats[q + 1] - beats[q]); const m = d.sort((p, q) => p - q)[d.length >> 1], e = d.filter(v => Math.abs(v - m) < .15 * m); return 60 * fps * e.length / e.reduce((p, q) => p + q, 0); }, w = Math.min(48, z - a),
      top = g.map(w => w.lead).sort((p, q) => p - q)[g.length >> 1], clear = g.filter(w => w.lead >= .5 * top), a1 = Math.min(z - w, Math.max(a, at((clear[0].s + CY.WIN / 2) * fps) - (w >> 1))), z1 = Math.max(a + w, Math.min(z, at((clear.at(-1).s + CY.WIN / 2) * fps) + (w >> 1))), rd = readings(n, r[2 * n] > 1.03 * r[n], mid(a1, a1 + w));
    if (w < 24 || !rd.length) continue; out.push({ from: from * fps, to: to * fps, pulses: n, lead, sure: lead >= CY.HIGH && g.core.length > 1 ? 'high' : 'low', readings: rd.map(o => ({ matras: o.matras, laya: [mid(a1, a1 + w) * o.speed, mid(z1 - w, z1) * o.speed] })) }); }
  return { beats, cycles: out, windows: W };
}

if (typeof module !== 'undefined') module.exports = { autoBeats, findCycles, readings, pick, CY };
