// Opens a recording a piece at a time, so that a phone never holds the whole
// unpacked stereo file, and progress can be shown.
//   readFile(file, onProgress) -> all its bytes
//   unpackPieces(bytes, rate, onProgress) -> mono Float32Array at `rate`,
//   or null when it is not M4A with AAC (then use decodeAudioData on all of it).
// onProgress(0..1) may throw to stop.
const PIECE = 30, LEAD = 10, STUCK = 20000; // seconds per piece, extra frames each side, ms without an answer

async function readFile(file, onProgress) {
  const out = new Uint8Array(file.size), step = 1 << 20;
  for (let i = 0; i < file.size; i += step) {
    out.set(new Uint8Array(await inTime(file.slice(i, i + step).arrayBuffer(), 'the phone stopped handing over the file')), i);
    onProgress(Math.min(1, (i + step) / file.size));
  }
  return out;
}

function inTime(promise, why) {
  let t;
  return Promise.race([promise, new Promise((_, no) => { t = setTimeout(() => no(Error(why)), STUCK); })]).finally(() => clearTimeout(t));
}

// Where each AAC frame sits in the file, from the MP4 tables (ordinary or fragmented).
function aacFrames(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), u32 = p => v.getUint32(p), u64 = p => u32(p) * 2 ** 32 + u32(p + 4);
  const name = p => String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
  const boxes = (a, z) => { const r = []; while (a + 8 <= z) { let n = u32(a), h = 8; if (n == 1) { n = u64(a + 8); h = 16; } if (!n) n = z - a; if (n < h) break; r.push({ type: name(a + 4), at: a, a: a + h, z: Math.min(z, a + n) }); a += n; } return r; };
  const find = (b, ...path) => path.reduce((x, t) => x && boxes(x.a, x.z).find(y => y.type == t), b);
  const top = boxes(0, u8.length), moov = top.find(b => b.type == 'moov');
  if (top[0]?.type != 'ftyp' || !moov) return null;
  for (const trak of boxes(moov.a, moov.z).filter(b => b.type == 'trak')) {
    const stbl = find(trak, 'mdia', 'minf', 'stbl'), stsd = find(stbl, 'stsd'); if (!stsd || name(stsd.a + 12) != 'mp4a') continue;
    const entry = stsd.a + 8, ext = [0, 16, 36][v.getUint16(entry + 16)] ?? 0;
    const esds = boxes(entry + 36 + ext, entry + u32(entry)).find(b => b.type == 'esds'); if (!esds) return null;
    // descriptors: 3 (elementary stream) > 4 (decoder) > 5 (the two bytes that describe the AAC)
    let p = esds.a + 4, asc = 0; const len = () => { let n = 0, b; do { b = u8[p++]; n = n << 7 | b & 127; } while (b & 128); return n; };
    while (p < esds.z && !asc) { const tag = u8[p++], n = len(); if (tag == 3) { const f = u8[p + 2]; p += 3 + (f & 128 ? 2 : 0) + (f & 64 ? 1 + u8[p + 3 + (f & 128 ? 2 : 0)] : 0) + (f & 32 ? 2 : 0); } else if (tag == 4) p += 13; else if (tag == 5) asc = p; else p += n; }
    if (!asc) return null;
    // Plain AAC (2), or HE-AAC (5, and 29 with one stored channel), common in low bitrate files. HE-AAC is a plain AAC
    // stream at half the rate plus extra data for the high notes, so its frames can be handed over as plain AAC too.
    const kind = u8[asc] >> 3, sr = (u8[asc] & 7) << 1 | u8[asc + 1] >> 7, ch = u8[asc + 1] >> 3 & 15, he = kind == 5 || kind == 29;
    if (kind != 2 && !he || sr > 12 || !ch || ch > 2) return null;
    if (he ? (u8[asc + 1] & 7) << 1 == 14 || (u8[asc + 2] >> 2 & 31) != 2 || u8[asc + 2] & 2 : u8[asc + 1] & 4) return null; // 1024 samples a frame only
    const sampleRate = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350][sr];
    const at = [], size = [], stsz = find(stbl, 'stsz'), stsc = find(stbl, 'stsc'), stco = find(stbl, 'stco'), co64 = find(stbl, 'co64'), off = stco || co64;
    if (stsz && stsc && off) {
      const same = u32(stsz.a + 4), total = u32(stsz.a + 8), runs = u32(stsc.a + 4), chunks = u32(off.a + 4);
      for (let c = 0, r = 0; c < chunks && size.length < total; c++) {
        while (r + 1 < runs && u32(stsc.a + 8 + 12 * (r + 1)) <= c + 1) r++;
        let q = stco ? u32(off.a + 8 + 4 * c) : u64(off.a + 8 + 8 * c);
        for (let k = u32(stsc.a + 12 + 12 * r); k-- && size.length < total;) { const n = same || u32(stsz.a + 12 + 4 * size.length); at.push(q); size.push(n); q += n; }
      }
    }
    const id = u32(find(trak, 'tkhd').a + (u8[find(trak, 'tkhd').a] ? 20 : 12));
    const trex = boxes(find(moov, 'mvex')?.a ?? 0, find(moov, 'mvex')?.z ?? 0).find(b => b.type == 'trex' && u32(b.a + 4) == id), usual = trex ? u32(trex.a + 16) : 0;
    for (const moof of top.filter(b => b.type == 'moof')) for (const traf of boxes(moof.a, moof.z).filter(b => b.type == 'traf')) {
      const inside = boxes(traf.a, traf.z), tfhd = inside.find(b => b.type == 'tfhd'); if (!tfhd || u32(tfhd.a + 4) != id) continue;
      const f = u32(tfhd.a) & 0xffffff; let q = tfhd.a + 8, base = moof.at, std = usual;
      if (f & 1) { base = u64(q); q += 8; } if (f & 2) q += 4; if (f & 8) q += 4; if (f & 16) std = u32(q);
      let pos = base;
      for (const trun of inside.filter(b => b.type == 'trun')) {
        const g = u32(trun.a) & 0xffffff; let n = u32(trun.a + 4), w = trun.a + 8; if (g & 1) { pos = base + v.getInt32(w); w += 4; } if (g & 4) w += 4;
        while (n--) { if (g & 0x100) w += 4; const s = g & 0x200 ? u32(w) : std; if (g & 0x200) w += 4; if (g & 0x400) w += 4; if (g & 0x800) w += 4; at.push(pos); size.push(s); pos += s; }
      }
    }
    if (!size.length || at.some((q, i) => q + size[i] > u8.length)) return null;
    // the edit list says how much of the start is the encoder warming up
    const elst = find(trak, 'edts', 'elst'), mdhd = find(trak, 'mdia', 'mdhd'), scale = u32(mdhd.a + (u8[mdhd.a] ? 20 : 12));
    let skip = 0; if (elst) { const big = u8[elst.a]; for (let i = 0, q = elst.a + 8; i < u32(elst.a + 4); i++, q += big ? 20 : 12) { const m = big ? u64(q + 8) : v.getInt32(q + 4); if (m >= 0 && m < 2 ** 40) { skip = m / scale; break; } } }
    return { at, size, sr, ch, sampleRate, skip };
  }
  return null;
}

// Frames a..z as an .aac file: each frame gets a 7-byte ADTS header.
function adts(u8, t, a, z) {
  let n = 0; for (let i = a; i < z; i++) n += t.size[i] + 7;
  const out = new Uint8Array(n);
  for (let i = a, p = 0; i < z; i++) { const s = t.size[i] + 7;
    out.set([0xff, 0xf1, 1 << 6 | t.sr << 2 | t.ch >> 2, (t.ch & 3) << 6 | s >> 11, s >> 3 & 255, (s & 7) << 5 | 31, 0xfc], p);
    out.set(u8.subarray(t.at[i], t.at[i] + t.size[i]), p + 7); p += s; }
  return out.buffer;
}

async function unpackPieces(u8, rate, onProgress = () => {}) {
  const t = aacFrames(u8); if (!t) return null;
  // pieces and leads are multiples of 5 frames: a whole number of samples at 22050 Hz, so the joins line up
  const total = t.size.length, per = 5 * Math.round(PIECE * t.sampleRate / 5120), hop = 1024 * rate / t.sampleRate, skip = Math.round(t.skip * rate);
  const y = new Float32Array(Math.round(total * hop) - skip), Ctx = window.OfflineAudioContext || webkitOfflineAudioContext;
  for (let a = 0; a < total; a += per) {
    const z = Math.min(total, a + per), from = Math.max(0, a - LEAD), to = Math.min(total, z + LEAD);
    const b = await inTime(new Ctx(1, 1, rate).decodeAudioData(adts(u8, t, from, to)), 'the browser got stuck unpacking it');
    const c = Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i)), lost = Math.round((to - from) * hop) - b.length;
    const shift = Math.round(from * hop) + (lost > hop / 2 ? lost : 0); // Firefox leaves out the first frame of a piece
    for (let i = Math.max(skip, Math.round(a * hop)), end = Math.min(y.length + skip, Math.round(z * hop)); i < end; i++) { const l = c[0][i - shift] || 0; y[i - skip] = c[1] ? (l + (c[1][i - shift] || 0)) / 2 : l; }
    onProgress(z / total);
  }
  return y;
}
