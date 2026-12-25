'use strict';
const $ = i => document.getElementById(i);
const TAALS = [['Teentaal', 16, [4, 4, 4, 4]], ['Ektaal', 12, [2, 2, 2, 2, 2, 2]], ['Jhaptaal', 10, [2, 3, 2, 3]], ['Rupak', 7, [3, 2, 2]], ['Keherwa', 8, [4, 4]], ['Dadra', 6, [3, 3]], ['Matta taal', 9, [2, 2, 2, 3]], ['Tilwada', 16, [4, 4, 4, 4]], ['Jhoomra', 14, [3, 4, 3, 4]], ['Deepchandi', 14, [3, 4, 3, 4]], ['Ada Chautal', 14, [2, 2, 2, 2, 2, 2, 2]], ['Dhamar', 14, [5, 2, 3, 4]], ['Chautal', 12, [2, 2, 2, 2, 2, 2]], ['Sultaal', 10, [2, 2, 2, 2, 2]], ['Tivra', 7, [3, 2, 2]], ['Rudra taal', 11, []], ['Pancham Sawari', 15, []]];
const RATE = 22050, SPAN = 5, vibhag = n => TAALS.find(t => t[0] == n)?.[2] || [], clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
$('taal').innerHTML = '<option value="">Choose the taal</option>' + TAALS.map(t => `<option value="${t[0]}">${t[0]} (${t[1]} matras)</option>`).join('') + '<option value="Other">Other, type the matras</option><option value="Not sure">Not sure</option>';

// file: name and length of the recording. D: what the tracker found. M: what the listener marked.
// A sam: tap (when the button was pressed), at (moved to this moment by hand), t and beat (where it landed in D.beats).
// A sam with sec starts a new section there; M.head belongs to the first section. sec.gap: the playing left the taal at that time and comes back with this sam.
// M.to: the taal stops there for good.
const blank = () => ({ taal: '', matras: 0, factor: 1 }), fresh = () => ({ head: blank(), sams: [], raag: '', note: '', from: null, to: null });
let file = null, buf = null, D = null, M = fresh(), ctx = null, src = null, pos = 0, t0 = 0, playing = false, sel = null, clickAt = 0, shown = -1, heard = null, more = null, passed = '', last = '';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } } };

// ---- tracker
const worker = new Worker(URL.createObjectURL(new Blob([$('wk').textContent], { type: 'text/javascript' })));
let job = 0, wait = null, asked = null, again = false, busy = false;
worker.onmessage = e => { const m = e.data; if (!wait || m.id != wait.id) return; if (m.progress != null) return wait.progress(m.progress); const w = wait; wait = null; m.error ? w.fail(Error(m.error)) : w.done(m); };
const ask = (msg, move, progress) => new Promise((done, fail) => { wait = { id: ++job, done, fail, progress }; worker.postMessage({ ...msg, id: job }, move || []); });
const groups = () => { const g = [{ of: M.head, sams: [] }]; for (const s of M.sams) { if (s.sec) g.push({ of: s.sec, sams: [] }); g.at(-1).sams.push(s); } return g; };
// count the matras again from the marks as they are now; a change made meanwhile starts another round
async function fill() {
  if (busy) { again = true; return; } busy = true;
  const F = file;
  do { again = false; const g = groups().filter(x => x.sams.length); if (!g.length) { D.beats = []; D.secs = []; break; } report();
    try { const r = await ask({ fill: g.map(x => ({ n: x.of.matras, factor: x.of.factor || 1, laya: startLaya(x.sams[0].at ?? x.sams[0].tap, x.of.matras), gap: x.of.gap ?? null, taps: x.sams.map(s => ({ t: s.at ?? s.tap, exact: s.at != null, force: !!s.force })) })), from: M.from, to: M.to });
      if (again) continue; D.beats = r.beats; D.secs = r.sections; g.forEach((x, i) => x.sams.forEach((s, k) => { s.beat = r.sections[i].marks[k]; s.t = r.beats[s.beat]; s.off = r.sections[i].off.find(o => o.i == k) || null; })); }
    catch (err) { if (file == F) { $('fit').textContent = 'The matras could not be counted: ' + err.message; busy = false; } return; }
  } while (again);
  busy = false; report(); remember();
}

// ---- cycles found without marks: D.cycles = [{ from, to, sure, readings: [{ matras, laya: [start, end] }] }], likeliest reading first
const cycleAt = (t, slack = 0) => D.cycles.find(c => t >= c.from && t <= c.to) || D.cycles.find(c => t >= c.from - slack && t <= c.to + slack) || null;
const layaAt = (c, r, t) => r.laya[0] + (r.laya[1] - r.laya[0]) * Math.min(1, Math.max(0, (t - c.from) / (c.to - c.from)));
// matras a minute to start counting from at moment t, for a taal of n matras (0: not chosen yet); 0 when nothing found there agrees with n
function startLaya(t, n) { const c = cycleAt(t, 25), r = c && (n ? c.readings.find(r => r.matras == n) : c.readings[0]); return r ? layaAt(c, r, t) : 0; }
const about = r => { const [a, b] = r.laya.map(Math.round); return Math.abs(a - b) < 5 ? `about ${a} a minute` : `about ${a} to ${b} a minute`; };

// ---- position and playing
const at = s => s.t ?? s.at ?? s.tap;
const end = () => file.duration - .05;
const now = () => playing ? Math.min(end(), Math.max(pos, pos + ctx.currentTime - t0 - (ctx.outputLatency || ctx.baseLatency || 0))) : pos;
const near = t => { const b = D.beats; if (!b.length) return -1; const l = Math.max(0, floorBeat(t)), h = Math.min(b.length - 1, l + 1); return t - b[l] < b[h] - t ? l : h; };
const floorBeat = t => { let l = -1, h = D.beats.length; while (h - l > 1) { const m = l + h >> 1; D.beats[m] <= t + .02 ? l = m : h = m; } return l; };
const sections = () => groups().map((g, i) => ({ ...g, beat: i ? g.sams[0].beat ?? 1e9 : -1 }));
const secAt = b => { const a = sections(); let i = 0; while (a[i + 1] && a[i + 1].beat <= b) i++; return i; };
const same = ({ taal, matras, factor }) => ({ taal, matras, factor }), alikeSet = (a, b) => a.taal == b.taal && a.matras == b.matras && (a.factor || 1) == (b.factor || 1);
const gaps = () => [...M.sams.filter(s => s.sec?.gap != null).map(s => ({ from: s.sec.gap, to: at(s), sam: s })), ...(M.to != null && M.sams.length ? [{ from: M.to, to: null }] : [])], gapAt = t => gaps().find(g => t >= g.from - .02 && t < (g.to ?? 1e9) - .03) || null;
const placed = g => g.sams.filter(s => s.beat != null);
const count = (b, q = sections()) => { if (b < 0) return 0; let i = 0; while (q[i + 1] && q[i + 1].beat <= b) i++; const n = q[i].of.matras, s = placed(q[i]); if (!s.length || !n) return 0; let a = s[0]; for (const x of s) if (x.beat <= b) a = x; return ((b - a.beat) % n + n) % n + 1; };
function play() { ctx ??= new (window.AudioContext || webkitAudioContext)(); ctx.resume(); src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); t0 = ctx.currentTime + .06; src.start(t0, pos); playing = true; clickAt = pos; $('play').textContent = 'Pause'; }
function stop() { if (!playing) return; const p = now(); playing = false; src.stop(); src.disconnect(); pos = p; $('play').textContent = 'Play'; }
function seek(t) { const p = playing; stop(); pos = Math.min(end() - .1, Math.max(0, t)); if (p) play(); }
setInterval(() => { if (!playing || !$('click').checked) return; const h = pos + ctx.currentTime - t0 + .25, b = D.beats, q = sections();
  for (let i = floorBeat(clickAt) + 1; i < b.length && b[i] < h; i++) { clickAt = b[i]; const c = count(i, q), at = t0 + b[i] - pos; if (at < ctx.currentTime) continue; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = c == 1 ? 1900 : 1150; g.gain.setValueAtTime(c == 1 ? .5 : .22, at); g.gain.exponentialRampToValueAtTime(.001, at + .05); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .06); } }, 60);

// ---- drawing
const probe = document.createElement('i'), C = {}; probe.hidden = true; document.body.append(probe);
const colours = () => { for (const k of ['ink', 'muted', 'line', 'accent', 'sam', 'onsam', 'stroke']) { probe.style.color = `var(--${k})`; C[k] = getComputedStyle(probe).color; } };
colours(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', colours);
const sheet = c => { const d = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight; if (c.width != Math.round(w * d) || c.height != Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; };
function draw() {
  requestAnimationFrame(draw); if (!D) return; let t = now(); if (playing && t >= end() - .02) { stop(); t = pos; }
  const q = sections(), bi = floorBeat(t); const G = gaps(), out = gapAt(t), side = `${M.sams.includes(sel) ? '' : M.sams.filter(s => at(s) < t).length} ${out?.from ?? ''}`; if (secAt(bi) != shown || cycleAt(t) != heard || side !== passed) { passed = side; report(); }
  const inside = !out && D.beats.length && t > D.beats[0] - .02 && t < D.beats.at(-1) + 2, c = inside ? count(bi, q) : 0, txt = c ? String(c) : ''; if (txt != last) { last = txt; $('matra').textContent = txt; $('matra').className = c == 1 ? 'sam' : ''; }
  let [g, w, h] = sheet($('strip')); const x = s => w / 2 + (s - t) * w / SPAN, a = t - SPAN / 2, z = t + SPAN / 2, base = h - 26;
  g.fillStyle = C.stroke; for (let k = Math.max(0, Math.floor(a / D.step)), e = Math.min(D.strokes.length, Math.ceil(z / D.step)); k < e; k++) { const v = D.strokes[k] / 99 * (base - 34); g.fillRect(x(k * D.step), base - v, Math.max(1.5, w / SPAN * D.step - .6), v); }
  g.font = '14px system-ui,sans-serif'; g.textAlign = 'center';
  for (let i = Math.max(0, floorBeat(a)); i < D.beats.length && D.beats[i] < z + .3; i++) { const n = count(i, q), X = x(D.beats[i]); if (n == 1) { g.fillStyle = C.sam; g.globalAlpha = .55; g.fillRect(X - 1, 24, 2, base - 24); g.globalAlpha = 1; } else { g.fillStyle = C.muted; g.fillRect(X - .5, base - 12, 1, 12); } g.fillStyle = n == 1 ? C.sam : C.muted; if (n) g.fillText(n, X, h - 8); }
  for (const v of G) { const l = Math.max(0, x(v.from)), e = Math.min(w, x(v.to ?? file.duration)); if (e <= l) continue; g.fillStyle = C.muted; g.globalAlpha = .16; g.fillRect(l, 0, e - l, h); g.globalAlpha = 1; if (e - l > 70) { g.font = '14px system-ui,sans-serif'; g.fillText('No taal', (l + e) / 2, h - 8); } }
  for (const s of M.sams) { const X = x(s.t ?? s.tap); if (X < -60 || X > w + 60) continue; g.fillStyle = C.sam; g.fillRect(X - 1.5, 0, 3, base); const W = s.sec ? 58 : 24; g.beginPath(); g.roundRect(X - W, 2, 2 * W, 24, 5); g.fill(); g.fillStyle = C.onsam; g.font = '700 14px system-ui,sans-serif'; g.fillText(s.sec ? s.sec.gap != null ? 'Taal is back' : 'New section' : 'Sam', X, 19); if (s == sel) { g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(); } }
  g.fillStyle = C.accent; g.fillRect(w / 2 - 1, 0, 2, h);
  [g, w, h] = sheet($('over')); const o = s => s / file.duration * w; g.fillStyle = C.line; g.fillRect(0, h - 20, w, 4); if (D.beats.length) { g.fillStyle = C.stroke; g.fillRect(o(D.beats[0]), h - 20, o(D.beats.at(-1)) - o(D.beats[0]), 4); g.fillStyle = C.line; for (const v of G) if (v.to) g.fillRect(o(v.from), h - 20, o(v.to) - o(v.from), 4); }
  g.fillStyle = C.sam; for (const s of M.sams) g.fillRect(o(s.t ?? s.tap) - 1.5, h - 32, 3, 28); g.fillStyle = C.accent; g.beginPath(); g.arc(Math.min(w - 7, Math.max(7, o(t))), h - 18, 7, 0, 7); g.fill();
  g.fillStyle = C.muted; g.font = '13px system-ui,sans-serif'; g.textAlign = 'left'; g.fillText(clock(t), 8, 16); g.textAlign = 'right'; g.fillText(clock(file.duration), w - 8, 16);
}

// ---- taals that fit
// how alike the strokes are n matras apart, from matra a to matra z
function alike(n, a, z) { const b = D.beats, v = []; for (let i = a; i < z && i + 1 < b.length; i++) { const w = (b[i + 1] - b[i]) / 4; for (let q = 0; q < 4; q++) { const k = Math.round((b[i] + q * w - w / 2) / D.step), e = Math.round((b[i] + q * w + w / 2) / D.step); let m = 0; for (let j = Math.max(0, k); j < e; j++) m = Math.max(m, D.strokes[j] || 0); v.push(m); } }
  const L = n * 4, N = v.length - L; if (N < n * 4) return 0; let x = 0, y = 0, xx = 0, yy = 0, xy = 0; for (let i = 0; i < N; i++) { const p = v[i], q = v[i + L]; x += p; y += q; xx += p * p; yy += q * q; xy += p * q; } return (xy - x * y / N) / Math.sqrt((xx - x * x / N) * (yy - y * y / N) || 1); }
function guesses(i, q) { const s = placed(q[i]); if (s.length < 2) return []; const g = s.slice(1).map((x, k) => x.beat - s[k].beat), a = Math.max(0, s[0].beat - 32), z = Math.min(q[i + 1]?.beat ?? 1e9, s.at(-1).beat + 160, D.beats.length), out = [];
  for (const n of new Set(TAALS.map(t => t[1]))) for (const [f, how] of [[1, ''], [2, 'matras half as fast'], [.5, 'matras twice as fast']]) { const span = n * f; if (span % 1) continue; const ok = g.filter(v => v % span == 0).length; if (ok * 2 < g.length || !ok) continue; const exact = g.filter(v => v == span).length / g.length; if (f != 1 && !exact) continue; out.push({ n, f, how, ok, of: g.length, score: ok / g.length + alike(span, a, z) + .3 * exact - (f == 1 ? 0 : 1) }); }
  return out.sort((a, b) => b.score - a.score).filter((g, i, a) => a.findIndex(x => x.n == g.n) == i).slice(0, 4); }

// ---- what is written above and below the strip
const speed = (a, z) => { const b = D.beats, w = Math.min(18, z - a); if (w < 2) return ''; const f = i => Math.round(60 * w / (b[i + w] - b[i])), x = f(a), y = f(z - w); return Math.abs(x - y) < 3 ? `${x} matras a minute` : `${x} to ${y} matras a minute`; };
function span(i, q) { const s = placed(q[i]), a = i ? q[i].beat : 0, z = q[i + 1] ? Math.min(q[i + 1].beat - (q[i + 1].of.gap != null ? 1 : 0), D.beats.length - 1) : D.beats.length - 1, n = q[i].of.matras; return { a, z, cut: q[i + 1] && n && s.length ? ((z - s.at(-1).beat) % n + n) % n : 0 }; }
// The answer at the top of the card: the listener's taal once chosen, before that what fits their sams or was found without them.
function answer(q, i, h, r) {
  const o = q[i].of, n = o.matras, s = placed(q[i]), laya = r && s.length && !busy ? speed(r.a, r.z).replace(' matras', '') : '', gaps = s.slice(1).map((x, j) => x.beat - s[j].beat); let say = '', hint = '', chips = [];
  // before any cycle, or between two, the next one is shown; with sections only the one playing, as each has its own taal
  const c = h || (q.length > 1 || s.length ? null : D.cycles.find(x => x.from > now()) || D.cycles.at(-1)), top = c?.readings[0], chip = (t, note, factor) => { const b = document.createElement('button'), e = document.createElement('small'); e.textContent = note == null ? '' : ` ${t[1]} matras${note}`; b.append(t[0], e); b.onclick = () => { o.taal = t[0]; o.matras = t[1]; o.factor = factor; edit(); }; return b; };
  const heardChips = l => l.flatMap(x => TAALS.filter(t => t[1] == x.matras).map(t => chip(t, x == top ? null : ', ' + about(x), c.readings.find(y => y.matras == x.matras).laya[0] / x.laya[0])));
  const g = busy ? null : gapAt(now());
  if (g) { say = g.to ? `The taal doesn't fit here, ${clock(g.from)} to ${clock(g.to)}` : `The taal stops at ${clock(g.from)}`; hint = g.to ? `It resumes with the sam at ${clock(g.to)}.` : 'If it comes back later, go there and mark the sam. Otherwise leave it like this.'; }
  else if (n) { const f = !laya && c && c.readings.find(x => x.matras == n); say = [o.taal == 'Other' ? '' : o.taal, `${n} matras`, laya || (f && !s.length ? about(f) : '')].filter(Boolean).join(', '); if (!M.sams.length) hint = 'Now play, and mark a sam to fill in the matras.'; }
  else if (gaps.length) { say = `${[...new Set(gaps)].join(', ')} matras between your sams${laya ? ', ' + laya : ''}`; const G = guesses(i, q); hint = G.length ? 'These taals fit, best match first. Tap one to use it.' : 'No taal in my list fits. Check the marks, or choose Other.';
    chips = G.flatMap(g => TAALS.filter(t => t[1] == g.n).map(t => chip(t, `${g.how ? ', ' + g.how : ''}${g.ok < g.of ? `, fits ${g.ok} of ${g.of} gaps` : ''}`, (o.factor || 1) * g.f))).slice(0, 8); }
  else if (c) { say = `${top.matras} matras, ${laya || about(top)}${s.length ? '' : `, from ${clock(c.from)}`}${c.sure == 'high' ? '' : ', not sure'}`; hint = 'Found by itself. Tap the taal if you agree.'; chips = heardChips([top]);
    const rest = heardChips(c.readings.slice(1, 3)); if (rest.length) { if (more == c || !chips.length) chips.push(...rest); else { const b = document.createElement('button'); b.className = 'more'; b.textContent = `More (${rest.length})`; b.onclick = () => { more = c; report(); }; chips.push(b); } } }
  else if (s.length) { say = `Matras found${laya ? ', ' + laya : ''}`; hint = 'Choose the taal, or mark one more sam to see which taals fit.'; }
  else { say = D.cycles.length ? 'No steady cycle found here' : 'No steady cycle found'; hint = 'Mark two sams to see which taals fit, or choose the taal.'; }
  $('say').textContent = say; $('hint').textContent = hint; $('hint').hidden = !hint; $('chips').replaceChildren(...chips);
  // until the taal is chosen the box never shrinks, so that the button for marking stays put while listening
  const box = $('answer'); box.style.minHeight = n ? '' : Math.max(parseFloat(box.style.minHeight) || 0, box.offsetHeight) + 'px';
}
function report() {
  if (!D) return; const q = sections(), i = secAt(floorBeat(now())), o = q[i].of, n = o.matras, s = placed(q[i]), ready = D.beats.length > 0; shown = i;
  $('taalname').textContent = q.length > 1 ? `Taal, section ${i + 1}` : 'Taal'; if (document.activeElement != $('taal')) { $('taal').value = o.taal; $('matras').hidden = o.taal != 'Other'; if (document.activeElement != $('matras')) $('matras').value = o.matras || ''; }
  const out = gapAt(now()); $('of').textContent = out ? 'No taal here' : n && s.length ? `of ${n}` : s.length ? 'Choose the taal, or mark one more sam' : 'Play, then tap on the sam';
  const bad = busy ? null : s.find(x => x.off), k = s.indexOf(bad); let m = '';
  if (busy) m = 'Counting the matras…'; else if (out && !bad) m = '';
  else if (bad) m = `Between the sams at ${clock(s[k - 1].t)} and ${clock(bad.t)} I count ${bad.off.count} matras, which isn't a multiple of ${n}. If a mark is wrong, correct it. If not, choose what happened:`;
  else if (n && s.length == 1) m = "Matras filled in from your sam. Listen on and check that 1 keeps landing on sam. Mark another sam where it doesn't.";
  else if (n && s.length > 1) m = `All ${s.length} sams ${q.length > 1 ? 'in this section ' : ''}fit: every gap is a whole number of ${n}-matra cycles.`;
  $('fit').textContent = m; $('fit').className = bad ? 'warn' : '';
  $('force').hidden = !bad?.off.canFit; if (bad) { $('force').textContent = 'Both marks are right, make the matras fit'; $('force').onclick = () => { bad.force = true; edit(); }; }
  const h = heard = cycleAt(now()), r = ready ? span(i, q) : null; if (!busy || n) answer(q, i, h, r);
  $('left').hidden = !bad; $('left').onclick = () => { const j = s[k - 1].beat + (bad.off.quiet ?? Math.max(0, Math.floor(bad.off.count / n) - 1) * n); bad.sec = { ...same(o), gap: +(D.beats[j] + .05).toFixed(3) }; sel = null; stop(); pos = bad.sec.gap; edit(); };
  $('stopt').hidden = busy || !M.sams.length || now() <= at(M.sams[0]) + .05; $('stopt').textContent = out ? 'Taal stops here instead' : 'Taal stops here'; $('nogap').hidden = busy || !out;
  $('nogap').onclick = () => { if (!out.sam) M.to = null; else { const j = groups().findIndex(x => x.of == out.sam.sec); if (alikeSet(out.sam.sec, groups()[j - 1].of)) delete out.sam.sec; else delete out.sam.sec.gap; } edit(); };
  $('found').hidden = !D.cycles.length; $('hearlist').replaceChildren(...D.cycles.map(x => { const b = document.createElement('button'), e = document.createElement('small'); b.setAttribute('aria-current', x == h); e.textContent = `${x.readings[0].matras} matras, ${about(x.readings[0])}${x.sure == 'high' ? '' : ', not sure'}`; b.append(`${clock(x.from)} to ${clock(x.to)}`, e); b.onclick = () => { sel = null; seek(Math.max(x.from, now() >= x.from && now() <= x.to ? now() : x.from)); report(); }; return b; }));
  const c = M.sams.includes(sel) ? sel : bad; $('sec').hidden = busy || !c || M.sams[0] == c || c.sec?.gap != null; if (c) $('sec').textContent = c == bad && c != sel ? `The sam moved: new section from ${clock(c.t)}` : c.sec ? `Join the section at ${clock(c.t)} to the one before` : `New section from the sam at ${clock(c.t)}`;
  $('sec').onclick = () => { if (c.sec) delete c.sec; else { const p = groups().find(g => g.sams.includes(c)).of, y = cycleAt(c.t); c.sec = y && p.matras && !y.readings.some(r => r.matras == p.matras) ? blank() : same(p); } delete c.force; sel = c; if (!playing) pos = c.t; edit(); };
  $('slow').disabled = busy || !s.length || (o.factor || 1) >= 16; $('fast').disabled = busy || !s.length || (o.factor || 1) <= .25;
  $('secs').hidden = q.length < 2 || busy; if (q.length > 1 && !busy) $('seclist').replaceChildren(...q.flatMap((x, j) => { const { a, z, cut } = span(j, q), b = document.createElement('button'), e = document.createElement('small'); b.setAttribute('aria-current', j == i && !out); e.textContent = [speed(a, z), cut ? `last cycle is cut at ${cut} of ${x.of.matras} matras` : ''].filter(Boolean).join(', '); b.append(`${j + 1}. ${clock(D.beats[a])} to ${clock(D.beats[z])}, ${x.of.taal || 'taal not chosen'}`, e); b.onclick = () => { sel = null; seek(D.beats[a]); report(); }; if (x.of.gap == null) return b; const d = document.createElement('button'); d.setAttribute('aria-current', out?.sam?.sec == x.of); d.textContent = `Taal doesn't fit, ${clock(x.of.gap)} to ${clock(D.beats[a])}`; d.onclick = () => { sel = null; seek(x.of.gap); report(); }; return [d, b]; }));
  const on = M.sams.includes(sel); $('samedit').hidden = !on; $('samnav').hidden = !M.sams.length; $('samno').textContent = on ? `Sam ${M.sams.indexOf(sel) + 1} of ${M.sams.length}, ${clock(at(sel))}` : `${M.sams.length} sam${M.sams.length > 1 ? 's' : ''} marked`; $('samback').disabled = !before(); $('samfwd').disabled = !after(); $('prev').disabled = $('next').disabled = busy || !on || sel.beat == null; $('auto').hidden = M.from == null && M.to == null; $('from').disabled = !ready; $('keep').hidden = false; $('save').disabled = busy || !ready;
}

// ---- edits
const edit = () => { remember(); fill(); };
const nearest = (t, max) => M.sams.reduce((a, s) => Math.abs(at(s) - t) <= (a ? Math.abs(at(a) - t) : max) ? s : a, null);
// after moving through the recording: the sam at the line is the one to correct, and one that has left the screen is let go
const settle = () => { const t = now(); sel = nearest(t, .5) || (M.sams.includes(sel) && Math.abs(at(sel) - t) < SPAN / 2 ? sel : null); report(); };
const goTo = s => { if (!s) return; stop(); sel = s; pos = at(s); report(); };
const before = () => { const t = M.sams.includes(sel) ? at(sel) : now(); return M.sams.findLast(s => s != sel && at(s) < t); }, after = () => { const t = M.sams.includes(sel) ? at(sel) : now(); return M.sams.find(s => s != sel && at(s) > t); };
$('samback').onclick = () => goTo(before()); $('samfwd').onclick = () => goTo(after());
// a sam marked where there was no taal is where it comes back
const resume = (s, next, of) => { if (M.to != null && s.tap > M.to) { s.sec = { ...same(of), gap: M.to }; M.to = null; }
  else if (next?.sec?.gap != null && s.tap > next.sec.gap) { s.sec = { ...same(of), gap: next.sec.gap }; if (alikeSet(next.sec, of)) delete next.sec; else delete next.sec.gap; } };
$('stopt').onclick = () => { const t = +now().toFixed(3), i = M.sams.findIndex(s => at(s) > t + .05), next = M.sams[i]; if (!i) return; if (!next) M.to = t; else if (next.sec) next.sec.gap = t; else next.sec = { ...same(groups().find(g => g.sams.includes(next)).of), gap: t }; sel = null; edit(); };
$('mark').onclick = () => { const tap = +now().toFixed(3), same = M.sams.find(s => Math.abs((s.t ?? s.tap) - tap) < .15); if (same) { sel = same; return report(); } const s = { tap }; M.sams.push(s); M.sams.sort((a, b) => (a.t ?? a.tap) - (b.t ?? b.tap)); if (M.sams[0] == s && M.sams[1]) { const n = M.sams[1]; if (n.sec) s.sec = undefined; } const i = M.sams.indexOf(s); if (i) resume(s, M.sams[i + 1], groups().find(g => g.sams.includes(s)).of); sel = s; edit(); };
const move = d => { const b = sel.beat + d; if (b < 0 || b >= D.beats.length || M.sams.some(x => x != sel && x.beat == b)) return; sel.at = D.beats[b]; delete sel.force; if (!playing) pos = sel.at; edit(); };
$('prev').onclick = () => move(-1); $('next').onclick = () => move(1);
$('del').onclick = () => { const i = M.sams.indexOf(sel); M.sams.splice(i, 1); if (sel.sec && i) { if (!M.sams[i]) M.to = sel.sec.gap ?? M.to; else if (!M.sams[i].sec) M.sams[i].sec = sel.sec; else M.sams[i].sec.gap ??= sel.sec.gap; } if (M.sams[0]?.sec) { M.head = same(M.sams[0].sec); delete M.sams[0].sec; } if (!M.sams.length) M.to = null; sel = null; edit(); };
$('play').onclick = () => playing ? (stop(), settle()) : (pos >= end() - .2 && (pos = 0), play()); $('back').onclick = () => { seek(now() - 5); settle(); }; $('fwd').onclick = () => { seek(now() + 5); settle(); };
let target = null; const here = () => sections()[secAt(floorBeat(now()))].of; for (const k of ['taal', 'matras']) $(k).addEventListener('focus', () => target = here());
$('taal').onchange = e => { const t = TAALS.find(t => t[0] == e.target.value), o = target || here(); o.taal = e.target.value; $('matras').hidden = o.taal != 'Other'; o.matras = t ? t[1] : o.taal == 'Other' ? +$('matras').value || 0 : 0; e.target.blur(); target = null; edit(); };
$('matras').onchange = e => { const v = Math.round(+e.target.value), o = target || here(); o.matras = v >= 2 && v <= 64 ? v : 0; edit(); };
$('slow').onclick = () => { const o = here(); o.factor = (o.factor || 1) * 2; edit(); }; $('fast').onclick = () => { const o = here(); o.factor = (o.factor || 1) / 2; edit(); };
$('from').onclick = () => { M.from = +now().toFixed(3); edit(); }; $('auto').onclick = () => { M.from = M.to = null; edit(); };
let sure = 0; $('clear').onclick = () => { if (Date.now() - sure > 4000) { sure = Date.now(); $('clear').textContent = 'Press again to remove all marks'; setTimeout(() => $('clear').textContent = 'Remove all marks', 4000); return; } sure = 0; $('clear').textContent = 'Remove all marks'; const { raag, note } = M; M = { ...fresh(), raag, note }; sel = null; edit(); };
$('optbtn').onclick = () => { const h = $('opts').hidden = !$('opts').hidden; $('optbtn').setAttribute('aria-expanded', !h); };
$('raag').onchange = e => { M.raag = e.target.value.trim(); remember(); }; $('note').onchange = e => { M.note = e.target.value.trim(); remember(); };
{ let d = null; const c = $('strip');
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); d = { x: e.clientX, p: now(), m: 0, was: playing }; };
  c.onpointermove = e => { if (!d) return; const dx = e.clientX - d.x; if (!d.m && Math.abs(dx) < (e.pointerType == 'mouse' ? 6 : 12)) return; if (!d.m) { stop(); d.m = 1; } pos = Math.min(end() - .1, Math.max(0, d.p - dx * SPAN / c.clientWidth)); };
  c.onpointerup = e => { if (!d) return; const q = d; d = null; if (q.m) { if (q.was) play(); settle(); return; } const r = c.getBoundingClientRect(), t = now() + (e.clientX - r.left - r.width / 2) * SPAN / r.width, s = nearest(t, 26 * SPAN / r.width); if (s && !playing) goTo(s); else if (s) { sel = s; report(); } else { seek(t); settle(); } };
  c.onpointercancel = () => { if (d?.m && d.was) play(); d = null; };
  c.onkeydown = e => { const k = { ArrowLeft: -.1, ArrowRight: .1 }[e.key]; if (k) { e.preventDefault(); seek(now() + k); } };
  $('over').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * file.duration); settle(); }; }
addEventListener('keydown', e => { if (/INPUT|SELECT|BUTTON|TEXTAREA/.test(e.target.tagName) || !D) return; if (e.key == ' ') { e.preventDefault(); $('play').click(); } if (e.key == 'm') $('mark').click(); });

// ---- saving. The file has the same fields as the marks in the dataset.
function record() {
  const q = sections(), marked = new Set(M.sams.map(s => s.beat)), b = D.beats, ready = b.length > 0;
  return { recording: file.name, duration: +file.duration.toFixed(2), raag: M.raag, taal: M.head.taal, matras: M.head.matras, vibhag: vibhag(M.head.taal), tabla_from: b[0] ?? null, tabla_to: b.at(-1) ?? null,
    sams_marked: M.sams.map(s => ({ t: s.t ?? s.at ?? s.tap, tap: s.tap, ...(s.at != null ? { at: s.at } : {}), ...(s.force ? { force: true } : {}), ...(s.sec ? { sec: { ...s.sec } } : {}) })),
    sams_filled: b.filter((_, i) => !marked.has(i) && count(i, q) == 1), matras_filled: b,
    sections: ready ? q.map((x, i) => { const { a, z, cut } = span(i, q); return { from: b[a], to: b[z], taal: x.of.taal, matras: x.of.matras, vibhag: vibhag(x.of.taal), lastCycleCutAt: cut }; }) : [],
    gaps: gaps().map(({ from, to }) => ({ from, to })), factor: M.head.factor || 1, taal_from: M.from, taal_to: M.to, note: M.note, source: `Taal and sams marked by ear in Layalab ${document.querySelector('.ver').textContent}; matras and unmarked sams filled in by its tracker` };
}
const keyOf = () => `layalab:${file.name}:${Math.round(file.duration)}`;
function remember() { if (!file || !D) return; if (!store.set(keyOf(), record())) $('saved').textContent = 'This device could not remember the marks. Save them to a file.'; }
const num = v => v == null || !isFinite(v) ? null : +v, setup = s => ({ taal: String(s?.taal || ''), matras: Math.round(+s?.matras) || 0, factor: +s?.factor || 1 });
function restore(r) { if (!r || !Array.isArray(r.sams_marked)) throw Error('this is not a marks file');
  M = { head: setup(r), raag: String(r.raag || ''), note: String(r.note || ''), from: num(r.taal_from), to: num(r.taal_to), sams: r.sams_marked.filter(s => isFinite(s.t ?? s.tap) && (s.t ?? s.tap) < file.duration).map(s => ({ tap: num(s.tap) ?? +s.t, ...(num(s.at) != null ? { at: +s.at } : {}), t: num(s.t) ?? +s.tap, ...(s.force ? { force: true } : {}), ...(s.sec ? { sec: { ...setup(s.sec), ...(num(s.sec.gap) != null ? { gap: +s.sec.gap } : {}) } } : {}) })).sort((a, b) => a.t - b.t) };
  if (M.sams[0]?.sec) { M.head = same(M.sams[0].sec); delete M.sams[0].sec; } sel = null; $('raag').value = M.raag; $('note').value = M.note; }
$('save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(record(), null, 1)], { type: 'application/json' })); a.download = file.name.replace(/\.[^.]+$/, '') + '.taal.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); $('saved').textContent = `Saved as ${a.download} in your downloads.`; };
$('open').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const r = JSON.parse(await f.text()); restore(r); const other = r.recording && r.recording.split('/').pop() != file.name; $('saved').textContent = `Opened ${f.name}.${other ? ` It was made for ${r.recording.split('/').pop()}, so check that it fits this recording.` : ''}`; if (M.sams.length) seek(M.sams[0].t - 3); fill(); } catch (err) { $('saved').textContent = `Could not open ${f.name}: ${err instanceof SyntaxError ? 'this is not a marks file' : err.message}.`; } };

// ---- opening a recording
let opening = 0;
$('file').onclick = e => { e.target.value = ''; };
$('file').onchange = async e => { const f = e.target.files[0]; if (!f) return; const no = ++opening; stop(); D = null; buf = null; $('work').hidden = $('keep').hidden = true; const say = (t, warn) => { $('state').textContent = t; $('state').className = warn ? 'small warn' : 'small'; };
  try { $('prog').hidden = false; $('prog').value = 0;
    const step = t => p => { if (no != opening) throw Error('another recording was chosen'); $('prog').value = p; say(`${t} ${Math.round(p * 100)}%`); };
    step('Reading the file…')(0); const u8 = await readFile(f, step('Reading the file…')); step('Unpacking the audio…')(0);
    let y = null; try { y = await unpackPieces(u8, RATE, step('Unpacking the audio…')); } catch (err) { if (err?.name != 'EncodingError') throw err; }
    if (!y) { // MP3, WAV and the rest: all in one go, so there is no progress to show
      say('Unpacking the audio…'); $('prog').removeAttribute('value'); const slow = setTimeout(() => { if (no == opening) say('Still unpacking the audio. A long recording can be too big for a phone in this format. If nothing happens in a minute, try it as M4A.'); }, 20000);
      let b; try { b = await new (window.OfflineAudioContext || webkitOfflineAudioContext)(1, 1, RATE).decodeAudioData(u8.buffer); } finally { clearTimeout(slow); } if (no != opening) return;
      // one channel is enough, and saves memory on a phone
      y = new Float32Array(b.getChannelData(0)); if (b.numberOfChannels > 1) { const r = b.getChannelData(1); for (let i = 0; i < y.length; i++) y[i] = (y[i] + r[i]) / 2; }
    }
    const mono = new AudioBuffer({ length: y.length, sampleRate: RATE, numberOfChannels: 1 }); mono.copyToChannel(y, 0); if (y.length < RATE * 5) throw Error('it is shorter than 5 seconds');
    say('Listening for the strokes…'); while (busy) await new Promise(r => setTimeout(r, 50));
    const r = await ask({ audio: y }, [y.buffer], p => { if (no == opening) $('prog').value = p; }); if (no != opening) return;
    file = { name: f.name, duration: mono.duration }; $('answer').style.minHeight = ''; buf = mono; D = { ...r, beats: [], secs: [] }; M = fresh(); sel = null; pos = 0; shown = -1; $('raag').value = $('note').value = '';
    const old = store.get(keyOf()); let n = 0; if (old) try { restore(old); n = M.sams.length; } catch { M = fresh(); }
    say(`${clock(file.duration)} long.${n ? ` Your ${n} mark${n > 1 ? 's' : ''} from last time ${n > 1 ? 'are' : 'is'} back.` : ''}`); if (n) pos = Math.max(0, M.sams[0].t - 3);
    $('saved').textContent = 'Your marks are also remembered on this device, for when you open the same recording again.'; $('lead').hidden = true; $('work').hidden = $('keep').hidden = false; await fill(); }
  catch (err) { if (no == opening) say(err?.name == 'EncodingError' ? 'This browser could not read the file. Try MP3, M4A or WAV.' : `Could not open the recording: ${err.message}.`, true); }
  finally { if (no == opening) $('prog').hidden = true; } };
draw();
