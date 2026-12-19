// Pitch curve cleanup and swar helpers: a JavaScript port of swaralab/pitch.py (cleanup)
// and swaralab/swar.py. Pure functions; NaN marks unvoiced frames.

export const HOP_S = 0.01, FMIN = 60, FMAX = 1500;
export const MELODIA_VOICING_TOLERANCE = 1.4;

export const ROMAN = ["S", "r", "R", "g", "G", "m", "M", "P", "d", "D", "n", "N"];
export const DEVANAGARI = ["सा", "रे॒", "रे", "ग॒", "ग", "म", "म॑", "प", "ध॒", "ध", "नि॒", "नि"];
const JUST_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 16 / 9, 15 / 8];
export const JUST_CENTS = JUST_RATIOS.map(r => 1200 * Math.log2(r));
export const EQUAL_CENTS = [...Array(12).keys()].map(i => 100 * i);
export const RAGAS = {
  bhupali: "S R G P D", durga: "S R m P D", yaman: "S R G M P D N", bhairav: "S r G m P d N",
  bhairavi: "S r g m P d n", kafi: "S R g m P D n", khamaj: "S R G m P D n N", bilawal: "S R G m P D N",
  todi: "S r g M P d N", malkauns: "S g m d n", "nat bhairav": "S R G m P d N",
};
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const NOTE_INDEX = { C: 0, "C#": 1, DB: 1, D: 2, "D#": 3, EB: 3, E: 4, F: 5, "F#": 6, GB: 6, G: 7, "G#": 8, AB: 8, A: 9, "A#": 10, BB: 10, B: 11 };

// tonic.parse_pitch: '146.8', 'D#3', 'Eb', 'C#3+20'
export function parsePitch(text, defaultOctave = 3) {
  const t = String(text).trim().toUpperCase().replace("HZ", "");
  if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const m = t.match(/^([A-G][#B]?)(\d)?([+-]\d+(?:\.\d+)?)?$/);
  if (!m || !(m[1] in NOTE_INDEX)) throw new Error(`Can't read pitch "${text}"; use e.g. D#3, E, 155.6 or C#3+20`);
  const octave = m[2] ? +m[2] : defaultOctave, cents = m[3] ? +m[3] : 0;
  const midi = 12 * (octave + 1) + NOTE_INDEX[m[1]];
  return 440 * 2 ** ((midi - 69) / 12 + cents / 1200);
}
export function noteHz(noteIndex, octave, cents = 0) { return 440 * 2 ** ((12 * (octave + 1) + noteIndex - 69) / 12 + cents / 1200); }

// tonic.shift_ratio
export function shiftRatio(src, dst, nearestOctave = true) {
  let r = dst / src;
  if (nearestOctave) r = r / 2 ** Math.round(Math.log2(r));
  return r;
}

// swar.note_name: 'C#3+12'
export function noteName(hz) {
  const midi = 69 + 12 * Math.log2(hz / 440), n = Math.round(midi), c = 100 * (midi - n);
  return `${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}${c >= 0 ? "+" : "-"}${Math.abs(c).toFixed(0)}`;
}
export const saTitle = hz => `Sa = ${noteName(hz)} (${hz.toFixed(1)} Hz)`;

export function foldSa(sa, octave = 3) {
  const c = 440 * 2 ** ((12 * (octave + 1) - 69) / 12), lo = c * 2 ** (-0.5 / 12);
  while (sa < lo) sa *= 2;
  while (sa >= lo * 2) sa /= 2;
  return sa;
}
export function placeSa(sa, hz) {
  const f = hz.filter(v => v > 0 && isFinite(v));
  let best = [foldSa(sa, 3), 3, -1];
  if (!f.length) return [best[0], best[1]];
  const lo = 2 ** (-200 / 1200);
  for (let o = 1; o <= 6; o++) {
    const s = foldSa(sa, o);
    let k = 0; for (const v of f) if (v >= s * lo && v < 2 * s * lo) k++;
    const share = k / f.length;
    if (share > best[2] + 1e-9) best = [s, o, share];
  }
  return [best[0], best[1]];
}

export function parseSwaras(text) {
  let t = text.trim();
  if (RAGAS[t.toLowerCase()]) t = RAGAS[t.toLowerCase()];
  const toks = (t.includes(" ") || t.includes(",")) ? t.split(/[\s,]+/) : [...t];
  const out = new Set([0]);
  for (let tok of toks) {
    tok = tok.replace(/[,']/g, "");
    if (!tok) continue;
    const i = ROMAN.indexOf(tok);
    if (i < 0) throw new Error(`unknown swara "${tok}"; use ${ROMAN.join(" ")} or a raga name`);
    out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

export function inferSwaras(cents, tuning = "just", minShare = 0.035) {
  const g = (tuning === "just" ? JUST_CENTS : EQUAL_CENTS).concat([1200]);
  const counts = new Array(12).fill(0); let n = 0;
  for (const c of cents) {
    if (!isFinite(c)) continue;
    n++;
    const w = ((c % 1200) + 1200) % 1200;
    let bi = 0, bd = Infinity;
    for (let k = 0; k < 13; k++) { const d = Math.abs(w - g[k]); if (d < bd) { bd = d; bi = k; } }
    if (bd <= 25) counts[bi % 12]++;
  }
  const share = counts.map(c => c / Math.max(n, 1));
  const used = [...Array(12).keys()].filter(i => share[i] >= minShare);
  if (!used.includes(0)) used.unshift(0);
  return { swaras: used, share };
}

// ---- cleanup (pitch.cleanup) ---------------------------------------------------------------
function runs(mask) {
  const out = []; let s = -1;
  for (let i = 0; i <= mask.length; i++) {
    const v = i < mask.length && mask[i];
    if (v && s < 0) s = i; else if (!v && s >= 0) { out.push([s, i]); s = -1; }
  }
  return out;
}
const median = a => { const b = Float64Array.from(a).sort(), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
function percentile(a, p) {   // numpy linear interpolation
  const b = Float64Array.from(a).sort(), pos = (b.length - 1) * p / 100, i = Math.floor(pos), f = pos - i;
  return i + 1 < b.length ? b[i] * (1 - f) + b[i + 1] * f : b[i];
}

// pitch._frame_db: 30 ms RMS (dB) around each 10 ms frame
export function frameDb(x, sr, n) {
  const hop = Math.floor(sr * HOP_S), total = (n + 2) * hop;
  const rms = new Float64Array(n + 2);
  for (let f = 0; f < n + 2; f++) {
    let s = 0;
    for (let k = 0; k < hop; k++) { const idx = f * hop + k - hop; const v = idx >= 0 && idx < x.length ? x[idx] : 0; s += v * v; }
    rms[f] = Math.sqrt(s / hop + 1e-12);
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = 20 * Math.log10(Math.max(rms[i], rms[i + 1], rms[i + 2]));
  return out;
}

export function cleanup(hz, audio, sr, { gateDb = 45, minIslandS = 0.05, fixOctaves = true, med = 3 } = {}) {
  const n = hz.length, cents = new Float64Array(n);
  const h = Float64Array.from(hz);
  if (audio) {
    const db = frameDb(audio, sr, n), ref = percentile(db, 95);
    for (let i = 0; i < n; i++) if (db[i] < ref - gateDb) h[i] = NaN;
  }
  for (let i = 0; i < n; i++) cents[i] = 1200 * Math.log2(h[i] / 100);
  const finite = () => Array.from(cents, v => Number.isFinite(v));
  if (fixOctaves) {
    const w = 25;
    for (const [a, b] of runs(finite())) {
      const seg = cents.subarray(a, b);
      if (seg.length < 3) continue;
      for (let i = 0; i < seg.length; i++) {
        const ctx = median(seg.subarray(Math.max(0, i - w), Math.min(seg.length, i + w + 1)));
        const d = seg[i] - ctx;
        if (Math.abs(Math.abs(d) - 1200) < 250) seg[i] -= 1200 * Math.sign(d);
      }
    }
  }
  if (med > 1) {
    const r = med >> 1;
    for (const [a, b] of runs(finite())) {
      if (b - a < med) continue;
      const src = cents.slice(a, b);
      for (let i = 0; i < src.length; i++) {
        const win = [];
        for (let k = -r; k <= r; k++) win.push(src[Math.min(src.length - 1, Math.max(0, i + k))]);   // scipy mode='nearest'
        cents[a + i] = median(win);
      }
    }
  }
  const minLen = Math.round(minIslandS / HOP_S);
  for (const [a, b] of runs(finite())) if (b - a < minLen) for (let i = a; i < b; i++) cents[i] = NaN;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = 100 * 2 ** (cents[i] / 1200);
  return out;
}

// pitch.track for Melodia output (hop 441 at 44.1 kHz = 10 ms already)
export function trackFromMelodia(f0, conf, nFrames, threshold = 0) {
  const hz = new Float64Array(nFrames).fill(NaN);
  for (let i = 0; i < Math.min(f0.length, nFrames); i++) {
    const f = f0[i];
    if (f > 0 && conf[i] > threshold && f >= FMIN * 0.95 && f <= FMAX * 1.05) hz[i] = f;
  }
  return hz;
}

// ---- note readout (research/note_readout_spike.py) -----------------------------------------
// Detail 1..5: how strict "a held note" is (tolerance around the swara, max pitch movement, min length).
export const DETAIL = {
  1: { tol: 40, maxSlope: 500, minDur: 0.15 },
  2: { tol: 40, maxSlope: 500, minDur: 0.10 },
  3: { tol: 50, maxSlope: 800, minDur: 0.10 },
  4: { tol: 50, maxSlope: 1200, minDur: 0.08 },
  5: { tol: 60, maxSlope: 1600, minDur: 0.06 },
};
// cents: per 10 ms frame, cents above Sa (null/NaN = unvoiced). Returns notes [{t0, t1, k}] where
// k = octave*12 + swara index (0 = madhya Sa), and phrases (arrays of note indices).
export function segmentNotes(cents, t0, swaras, tuning = "just", detail = 3, phraseGap = 0.35, bridge = 0.08) {
  const { tol, maxSlope, minDur } = DETAIL[detail] || DETAIL[3];
  const g = tuning === "just" ? JUST_CENTS : EQUAL_CENTS, n = cents.length, hop = 0.01;
  const c = Float64Array.from(cents, v => (v === null || v === undefined) ? NaN : v);
  const lab = new Int32Array(n).fill(-999);
  for (let i = 1; i < n - 1; i++) {
    const ci = c[i];
    if (!Number.isFinite(ci)) continue;
    const slope = Math.abs(c[i + 1] - c[i - 1]) / (2 * hop);
    if (!(slope <= maxSlope)) continue;
    const o = Math.floor(ci / 1200); let best = -999, bd = tol;
    for (let oo = o - 1; oo <= o + 1; oo++) for (const s of swaras) {
      const d = Math.abs(ci - (oo * 1200 + g[s]));
      if (d <= bd) { best = oo * 12 + s; bd = d; }
    }
    lab[i] = best;
  }
  const raw = [];
  for (let i = 0; i < n;) {
    if (lab[i] === -999) { i++; continue; }
    let j = i; while (j + 1 < n && lab[j + 1] === lab[i]) j++;
    raw.push({ a: i, b: j + 1, k: lab[i] }); i = j + 1;
  }
  const merged = [];
  for (const r of raw) {
    const m = merged[merged.length - 1];
    if (m && m.k === r.k && (r.a - m.b) * hop <= bridge) {
      let voiced = true; for (let i = m.b; i < r.a; i++) if (!Number.isFinite(c[i])) { voiced = false; break; }
      if (voiced) { m.b = r.b; continue; }
    }
    merged.push({ ...r });
  }
  const notes = merged.filter(m => (m.b - m.a) * hop >= minDur - 1e-9).map(m => ({ t0: t0 + m.a * hop, t1: t0 + m.b * hop, k: m.k }));
  const phrases = [];
  notes.forEach((nt, i) => {
    if (!phrases.length || nt.t0 - notes[i - 1].t1 > phraseGap) phrases.push([]);
    phrases[phrases.length - 1].push(i);
  });
  return { notes, phrases };
}

// ---------- Sa from a sung clip ----------
// The singer holds Sa (any octave; a few other notes are fine). We take the pitch class held longest:
// frames that are voiced and steady (moving < maxSlope c/s; normal vibrato passes), folded to one octave, 10-cent bins smoothed ±25 c.
// Returns {hz, held, share, other} or null. hz is in the octave the singer used most for that pitch class.
export function sungSa(hz, { hop = HOP_S, maxSlope = 600, minHeld = 0.5 } = {}) {
  const n = hz.length, c = new Float64Array(n).fill(NaN);
  for (let i = 0; i < n; i++) if (hz[i] > 0 && Number.isFinite(hz[i])) c[i] = 1200 * Math.log2(hz[i] / 440) + 5700;   // cents above C0
  const held = [];
  for (let i = 2; i < n - 2; i++) {
    if (![c[i - 2], c[i], c[i + 2]].every(Number.isFinite)) continue;
    if (Math.abs(c[i + 2] - c[i - 2]) / (4 * hop) <= maxSlope) held.push(c[i]);
  }
  if (held.length * hop < minHeld) return null;
  const B = 120, hist = new Float64Array(B), sm = new Float64Array(B);
  for (const v of held) hist[Math.floor((((v % 1200) + 1200) % 1200) / 10) % B]++;
  for (let b = 0; b < B; b++) for (let k = -2; k <= 2; k++) sm[b] += hist[(b + k + B) % B] * (3 - Math.abs(k)) / 3;
  const peakOf = h => h.reduce((best, v, i) => v > h[best] ? i : best, 0);
  const p = peakOf(sm), pc = p * 10 + 5;
  const dist = v => { const d = (((v - pc) % 1200) + 1200) % 1200; return d > 600 ? d - 1200 : d; };
  const near = held.filter(v => Math.abs(dist(v)) <= 50);
  // trimmed mean, not median: Melodia reports pitch in 10-cent steps, and averaging over vibrato recovers the finer value
  const offs = near.map(dist).sort((a, b) => a - b), cut = Math.floor(offs.length * 0.1), mid = offs.slice(cut, offs.length - cut);
  const med = mid.reduce((x, y) => x + y, 0) / mid.length;
  const octs = new Map(); for (const v of near) { const o = Math.round((v - dist(v)) / 1200 - pc / 1200); octs.set(o, (octs.get(o) || 0) + 1); }
  const oct = [...octs].sort((a, b) => b[1] - a[1])[0][0];
  const cents = oct * 1200 + pc + med;
  // the next-strongest pitch class at least 80 c away: a warning if the singer held another note nearly as long
  const sm2 = sm.map((v, b) => Math.abs((((b * 10 + 5 - pc) % 1200) + 1800) % 1200 - 600) < 80 ? 0 : v);
  const q = peakOf(sm2), other = sm2[q] > 0.5 * sm[p] ? 440 * 2 ** ((q * 10 + 5 + oct * 1200 - 5700) / 1200) : null;
  return { hz: 440 * 2 ** ((cents - 5700) / 1200), held: near.length * hop, share: near.length / held.length, other };
}
