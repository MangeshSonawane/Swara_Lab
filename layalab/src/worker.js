// Runs the tracker away from the page. Messages in: {audio} once per recording, then {fill} with the marked sams.
let onset = null; const LATE = .017;
onmessage = e => { const m = e.data;
  try {
    if (m.audio) { onset = null; onset = onsets(m.audio, p => postMessage({ id: m.id, progress: p }));
      const cycles = findCycles(onset, FPS).cycles.map(c => ({ from: c.from / FPS, to: c.to / FPS, sure: c.sure, readings: c.readings })), step = .02, n = Math.floor(m.audio.length / RATE / step), s = new Float32Array(n), r = onset.raw; for (let k = 0; k < n; k++) { const f = Math.floor(k * step * FPS); s[k] = Math.max(r[f] || 0, r[f + 1] || 0, r[f + 2] || 0); }
      const top = Float32Array.from(s).sort()[Math.floor(n * .995)] || 1; postMessage({ id: m.id, step, cycles, strokes: Uint8Array.from(s, v => Math.min(99, 99 * Math.pow(v / top, .7))) }); }
    else if (m.fill) { const fr = t => (t + LATE) * FPS, r = fillAll(onset, m.fill.map(s => ({ ...s, period: s.laya ? 60 * FPS / s.laya : 0, gap: s.gap == null ? null : fr(s.gap), taps: s.taps.map(t => ({ ...t, f: fr(t.t) })) })), m.from == null ? null : fr(m.from), m.to == null ? null : fr(m.to));
      postMessage({ id: m.id, beats: r.beats.map(f => +(f / FPS - LATE).toFixed(3)), sections: r.sections.map(s => ({ ...s, period: s.period / FPS })) }); }
  } catch (err) { postMessage({ id: m.id, error: String(err && err.message || err) }); } };
