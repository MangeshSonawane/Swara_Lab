// Web Worker: all heavy work (Essentia, Rubber Band, LAME) runs here, off the page's thread.
import { EssentiaWASM } from 'essentia.js/dist/essentia-wasm.es.js';
import Essentia from 'essentia.js/dist/essentia.js-core.es.js';
import { RubberBandInterface } from 'rubberband-wasm';
import { createEncoder } from 'wasm-media-encoders';
import mp3WasmB64 from '../build/mp3.b64';
import rbWasmB64 from '../build/rb.b64';
import { analyse, ANALYSIS_SR } from './sa.js';
import { computeSpec } from './spec.js';
import { cleanup, trackFromMelodia, sungSa, MELODIA_VOICING_TOLERANCE, HOP_S } from './pitch.js';

let ess = null, mono = null, rb = null;
const monos = {};   // orig = the recording (also `mono`), new = the last step-3 result, for its pitch curve

function wavHeader(n, c, sr) {
  const h = new DataView(new ArrayBuffer(44)), ws = (o, s) => { for (let i = 0; i < s.length; i++) h.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); h.setUint32(4, 36 + n * c * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true);
  h.setUint16(22, c, true); h.setUint32(24, sr, true); h.setUint32(28, sr * c * 2, true); h.setUint16(32, c * 2, true); h.setUint16(34, 16, true);
  ws(36, 'data'); h.setUint32(40, n * c * 2, true);
  return new Uint8Array(h.buffer);
}
const CRC_T = (() => { const t = new Int32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
function crc32(u8, crc) { crc = ~crc; for (let i = 0; i < u8.length; i++) crc = CRC_T[(crc ^ u8[i]) & 255] ^ (crc >>> 8); return ~crc; }
const post = (m, t) => postMessage(m, t || []);
const essentia = () => ess || (ess = new Essentia(EssentiaWASM));
const tonic = y => { const e = essentia(), v = e.arrayToVector(y); const t = e.TonicIndianArtMusic(v, 10, 2048, 0.85, 512, 1, 40, 375, 100, 20, 5, 55, ANALYSIS_SR).tonic; v.delete && v.delete(); return t; };
const toArr = vec => { const n = vec.size(), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = vec.get(i); return a; };
function b64(b) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

// chunk requests to the page (the page keeps the decoded audio; we ask for pieces)
let chunkWait = null;
function getChunk(start, len) { return new Promise(res => { chunkWait = res; post({ need: { start, len } }); }); }

const jobs = {
  unload(d) { delete monos[d.slot]; return {}; },
  load(d) { const slot = d.slot || 'orig'; monos[slot] = d.mono; if (slot === 'orig') { mono = d.mono; for (const k of Object.keys(monos)) if (k !== 'orig') delete monos[k]; } return { loaded: d.mono.length }; },

  sa(d) {
    let last = 0;
    const an = analyse(mono, { start: d.start, end: d.end, tonic,
      progress: f => { const now = performance.now(); if (now - last > 300) { last = now; post({ progress: f, phase: 'Finding Sa' }); } } });
    delete an.frameTimes; delete an.frameOn;
    for (const s of an.segments) delete s.idx;
    return { sa: an };
  },

  // Sa from a short sung clip (separate from the loaded recording)
  voice(d) {
    const hz = melodia(d.clip, ANALYSIS_SR, MELODIA_VOICING_TOLERANCE).hz;
    return { sung: sungSa(hz), seconds: d.clip.length / ANALYSIS_SR };
  },

  curve(d) {
    const y = monos[d.slot || 'orig'], sr = ANALYSIS_SR, a = Math.max(0, Math.floor((d.start || 0) * sr)), b = d.end != null ? Math.min(y.length, Math.floor(d.end * sr)) : y.length;
    const x = y.subarray(a, b);
    post({ progress: 0.05, phase: 'Tracing pitch' });
    const { hz, hzU } = melodia(x, sr, d.voicing ?? MELODIA_VOICING_TOLERANCE, () => post({ progress: 0.9, phase: 'Cleaning the curve' }),
                                { unsure: !!d.unsure, onHalf: () => post({ progress: 0.5, phase: 'Tracing unsure pitch' }) });
    return { curve: { hz, hzU, t0: a / sr } };
  },

  // spectrogram of [t0, t1] seconds of a loaded audio (the curve view's Spectrum mode)
  spec(d) {
    const y = monos[d.slot || 'orig'];
    if (!y) throw new Error('Audio not loaded');
    const t1 = Math.min(d.t1, y.length / ANALYSIS_SR), t0 = Math.max(0, Math.min(d.t0, t1));
    const s = computeSpec(y, ANALYSIS_SR, { t0, t1, nfft: d.nfft, hop: d.hop, rowCents: d.rowCents });
    return { spec: s, transfer: [s.data.buffer] };
  },
};

// One Melodia pass. guessUnvoiced=true: voiced frames are the same as with false; guessed frames get confidence <= 0.
function melodiaPass(e, eq, sr, voicing, peakDist) {
  const r = e.PredominantPitchMelodia(eq, 10, 3, 2048, true, 0.8, 441, 1, 40, 1500, 100, 60, 20, peakDist, 0.9, 27.5625, 55, sr, 100, false,
                                       voicing);
  const out = [toArr(r.pitch), toArr(r.pitchConfidence)];
  [r.pitch, r.pitchConfidence].forEach(o => o && o.delete && o.delete());
  return out;
}

// hz: the confident curve. hzU (when asked): "unsure" pitch for the frames hz leaves empty, from a looser second pass
// (peakDistributionThreshold 1.5 fills the big gaps), else from the first pass's own guesses. Drawn as a faint grey line.
function melodia(x, sr, voicing, onTracked, { unsure = false, onHalf } = {}) {
  const e = essentia();
  const v = e.arrayToVector(x), eq = e.EqualLoudness(v).signal;
  const n = Math.ceil(x.length / sr / HOP_S - 1e-9);
  const [f0, conf] = melodiaPass(e, eq, sr, voicing, 0.9);
  const main = trackFromMelodia(f0, conf, n);
  let unc = null;
  if (unsure) {
    onHalf && onHalf();
    const [f0L] = melodiaPass(e, eq, sr, voicing, 1.5);
    const ones = Float64Array.from(f0L, () => 1);
    const loose = trackFromMelodia(f0L, ones, n), guess = trackFromMelodia(f0, ones, n);
    unc = new Float64Array(n).fill(NaN);
    for (let i = 0; i < n; i++) if (!Number.isFinite(main[i])) unc[i] = Number.isFinite(loose[i]) ? loose[i] : guess[i];
  }
  [v, eq].forEach(o => o && o.delete && o.delete());
  onTracked && onTracked();
  return { hz: cleanup(main, x, sr), hzU: unc && cleanup(unc, x, sr) };
}

Object.assign(jobs, {

  async shift(d) {
    const { nch, sr, n0, n1, ratio, timeRatio = 1, finer, formants, bitrate, fade, wantMp3 = true, wantWav = false } = d;
    const t0 = performance.now();
    if (!rb) rb = await RubberBandInterface.initialize(await WebAssembly.compile(b64(rbWasmB64)));
    const n = n1 - n0, nOut = Math.round(n * timeRatio), CH = 65536, fadeN = fade ? Math.min(Math.floor(0.3 * sr), n >> 1) : 0;
    let opts = 0x10000000;                     // ChannelsTogether (as the CLI)
    if (finer) opts |= 0x20000000;             // EngineFiner = R3
    if (formants) opts |= 0x01000000;          // FormantPreserved
    const st = rb.rubberband_new(sr, nch, opts, timeRatio, ratio);   // time ratio > 1 = slower
    rb.rubberband_set_max_process_size(st, CH);
    rb.rubberband_set_expected_input_duration(st, n);
    const arr = rb.malloc(nch * 4), ptr = [];
    for (let c = 0; c < nch; c++) { const p = rb.malloc(CH * 4); ptr.push(p); rb.memWritePtr(arr + c * 4, p); }
    let enc = null;
    if (wantMp3) {
      enc = await createEncoder('audio/mpeg', b64(mp3WasmB64));   // bytes, not a data: URL (fetch is blocked in some hosts)
      enc.configure({ sampleRate: sr, channels: nch, bitrate });
    }
    const mp3 = []; let mp3Bytes = 0, written = 0, last = 0;
    // 16-bit WAV, built as Blob parts (the browser can keep big blobs out of the JS heap); CRC-32 for a zip wrapper
    const wavHead = wantWav ? wavHeader(nOut, nch, sr) : null;
    let wav = wantWav ? new Blob([wavHead]) : null, wavParts = [], wavPending = 0, crc = wantWav ? crc32(wavHead, 0) : 0;
    const prog = (f, phase) => { const now = performance.now(); if (now - last > 400) { last = now; post({ progress: f, phase, elapsed: (now - t0) / 1000 }); } };
    const feed = async (r) => {
      const m = Math.min(CH, n - r), chans = await getChunk(n0 + r, m);
      if (fadeN) for (const ch of chans) for (let i = 0; i < m; i++) {
        const k = r + i;
        if (k < fadeN) ch[i] *= k / (fadeN - 1);
        else if (k >= n - fadeN) ch[i] *= (n - 1 - k) / (fadeN - 1);
      }
      chans.forEach((ch, c) => rb.memWrite(ptr[c], ch));
      return m;
    };
    const pull = () => {
      let av;
      while ((av = rb.rubberband_available(st)) > 0) {
        const g = rb.rubberband_retrieve(st, arr, Math.min(av, CH)), take = Math.min(g, nOut - written);
        if (take > 0) emit(ptr.map(p => rb.memReadF32(p, g).subarray(0, take)), take);
        written += g;
      }
    };
    const emit = (pcm, take) => {   // one block of output: MP3 and/or 16-bit WAV
      if (enc) { const out = enc.encode(pcm); if (out.length) { mp3.push(out.slice()); mp3Bytes += out.length; } }
      if (wav) {
        const s16 = new Int16Array(take * nch);
        for (let c = 0; c < nch; c++) { const s = pcm[c]; for (let k = 0; k < take; k++) { const v = s[k]; s16[k * nch + c] = v >= 1 ? 32767 : v <= -1 ? -32767 : Math.round(v * 32767); } }
        const u8 = new Uint8Array(s16.buffer); crc = crc32(u8, crc); wavParts.push(u8); wavPending += u8.length;
        if (wavPending > 16e6) { wav = new Blob([wav, ...wavParts]); wavParts = []; wavPending = 0; }
      }
    };
    for (let r = 0; r < n; r += CH) { const m = await feed(r); rb.rubberband_study(st, arr, m, r + m >= n ? 1 : 0); prog(0.1 * r / n, 'Studying'); }
    for (let r = 0; r < n; r += CH) { const m = await feed(r); rb.rubberband_process(st, arr, m, r + m >= n ? 1 : 0); pull(); prog(0.1 + 0.9 * r / n, 'Processing'); }
    pull();
    while (written < nOut) { const k = Math.min(CH, nOut - written); emit(ptr.map(() => new Float32Array(k)), k); written += k; }   // exact length (header)
    if (enc) { const tail = enc.finalize(); if (tail.length) { mp3.push(tail.slice()); mp3Bytes += tail.length; } }
    if (wav) wav = new Blob([wav, ...wavParts], { type: 'audio/wav' });
    ptr.forEach(p => rb.free(p)); rb.free(arr); rb.rubberband_delete(st);
    return { mp3: enc ? new Blob(mp3, { type: 'audio/mpeg' }) : null, wav, wavCrc: crc >>> 0,
             seconds: (performance.now() - t0) / 1000, bytes: mp3Bytes, wavBytes: wav ? wav.size : 0 };
  },
});

onmessage = async (ev) => {
  const d = ev.data;
  if (d.cmd === 'chunk') { const r = chunkWait; chunkWait = null; r && r(d.data); return; }
  try { const ok = await jobs[d.cmd](d), tr = ok && ok.transfer; if (tr) delete ok.transfer; post({ id: d.id, ok }, tr); }
  catch (e) { post({ id: d.id, error: String((e && e.message) || e) }); }
};
