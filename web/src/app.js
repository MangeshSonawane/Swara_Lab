// Swara Lab in the browser: page logic. Heavy work runs in worker.js.
import { parsePitch, noteHz, shiftRatio, noteName, saTitle, foldSa, placeSa, parseSwaras, inferSwaras, RAGAS,
         ROMAN, DEVANAGARI, JUST_CENTS, EQUAL_CENTS } from './pitch.js';
import { noteOf } from './sa.js';
import { showCurve } from './view.js';

const $ = id => document.getElementById(id);
const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const st = { file: null, buf: null, url: null, sa: null, saKey: '', curve: null, curveKey: '', busy: false, mp3: null, wav: null, outName: '' };

// ---------- worker plumbing ----------
const worker = new Worker(URL.createObjectURL(new Blob([document.getElementById('worker-src').textContent], { type: 'text/javascript' })));
let nextId = 1; const pending = new Map(); let onProgress = null;
worker.onmessage = ev => {
  const d = ev.data;
  if (d.need) {               // the worker asks for a piece of the decoded audio
    const { start, len } = d.need, chans = [];
    for (let c = 0; c < st.buf.numberOfChannels; c++) chans.push(st.buf.getChannelData(c).slice(start, start + len));
    worker.postMessage({ cmd: 'chunk', data: chans }, chans.map(a => a.buffer));
    return;
  }
  if (d.progress !== undefined) { onProgress && onProgress(d); return; }
  const p = pending.get(d.id); if (!p) return; pending.delete(d.id);
  d.error ? p.rej(new Error(d.error)) : p.res(d.ok);
};
function run(cmd, args = {}, transfer = []) {
  return new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); worker.postMessage({ cmd, id, ...args }, transfer); });
}

// ---------- helpers ----------
const fmt = t => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; };
function parseTime(s) {
  s = (s || '').trim(); if (!s) return null;
  const parts = s.split(':'); if (parts.length > 3 || parts.some(p => p === '' || isNaN(+p))) throw new Error(`Can't read time "${s}"; use e.g. 90, 1:30 or 1:02:03`);
  return parts.reduce((t, p) => t * 60 + +p, 0);
}
const centsStr = c => `${c >= 0 ? '+' : '−'}${Math.abs(c).toFixed(1)} cents`;
function setStatus(el, text, kind = '') { el.textContent = text; el.className = 'status ' + kind; }
function progressTo(bar, label) {
  return d => { bar.hidden = false; bar.value = d.progress; label.textContent = `${d.phase} ${Math.round(d.progress * 100)}%` + (d.elapsed ? ` · ${fmt(d.elapsed)}` : ''); };
}
async function busy(btns, fn) {
  if (st.busy) return; st.busy = true; btns.forEach(b => b.disabled = true);
  try { await fn(); } finally { st.busy = false; btns.forEach(b => b.disabled = !st.buf); refreshOff(); }
}
const allButtons = () => ['find-sa', 'do-shift', 'do-curve'].map($);

// grey out (and disable) options that don't apply to the current choices
function setOff(el, off) {
  el.classList.toggle('off', off);
  el.querySelectorAll('input,select,button').forEach(i => { i.disabled = off || (i.tagName === 'BUTTON' && !st.buf && !i.classList.contains('nobuf')); });
  if (el.matches('button')) el.disabled = off || !st.buf;
}
function refreshOff() {
  const mode = saMode(), tgt = byTarget();
  document.querySelectorAll('.manual').forEach(e => setOff(e, mode !== 'manual'));
  document.querySelectorAll('.sung').forEach(e => setOff(e, mode !== 'sung'));
  if (rec) rec.btn.disabled = false;
  setOff($('find-sa'), mode !== 'auto');
  $('sa-result').classList.toggle('off', mode !== 'auto');
  document.querySelectorAll('.by-target').forEach(e => setOff(e, !tgt));
  const keep = $('shift-mode').value === 'none';
  document.querySelectorAll('.by-semi').forEach(e => setOff(e, tgt || keep));
  setOff($('formants-row'), keep);
  setOff($('swaras-row'), $('swaras').value !== 'custom');
  setOff($('curve-src-row'), !(st.results && st.results.length));
}

// ---------- downloads ----------
async function saveFile(name, blob, statusEl) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setStatus(statusEl, `Saved ${name}.`, 'ok');
}

// ---------- 1. recording ----------
async function useBuffer(buf, name, url, statusText) {
  const oc = new OfflineAudioContext(1, Math.ceil(buf.duration * 44100), 44100);
  const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start();
  const mono = (await oc.startRendering()).getChannelData(0).slice();
  await run('load', { mono }, [mono.buffer]);
  if (st.url) URL.revokeObjectURL(st.url);
  if (st.playUrl) { URL.revokeObjectURL(st.playUrl); st.playUrl = null; }
  Object.assign(st, { file: { name }, buf, url, sa: null, saKey: '', curve: null, curveKey: '', mp3: null });
  clearResults(); window.__pvLoop = { a: null, b: null };
  setStatus($('file-status'), statusText || `${fmt(buf.duration)} · ${buf.numberOfChannels === 2 ? 'stereo' : buf.numberOfChannels + ' ch'} · ${(buf.sampleRate / 1000).toFixed(1)} kHz`, 'ok');
  const sa = $('src-audio'); sa.pause(); sa.src = url; sa.hidden = false;   // listen right away, before any analysis
  $('sa-result').hidden = true; $('curve-view').hidden = true;
  allButtons().forEach(b => b.disabled = false);
  refreshOff(); updateSummary();
}
// one player at a time: starting any player pauses the others
document.addEventListener('play', e => { document.querySelectorAll('audio').forEach(x => { if (x !== e.target) x.pause(); }); }, true);
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  if (st.busy) { setStatus($('file-status'), 'Wait for the current job to finish.', 'warn'); return; }
  allButtons().forEach(b => b.disabled = true);
  setStatus($('file-status'), `Reading ${f.name} …`);
  $('save-live').hidden = true;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ac.decodeAudioData(await f.arrayBuffer()); ac.close && ac.close();
    await useBuffer(buf, f.name, URL.createObjectURL(f));
  } catch (e) { setStatus($('file-status'), `Couldn't read this file: ${e.message || e}`, 'warn'); }
};

// ---------- microphone ----------
// Raw samples via Web Audio (no codec round trip); voice processing off so pitch and dynamics aren't touched.
let rec = null;   // one capture at a time: { btn, ... }
// Say why the microphone failed: the page is embedded in another app (no mic allowed there), opened as a phone
// file (content://, mic always blocked), or the browser/phone blocked it
async function micBlockedReason(e) {
  const name = e && e.name;
  let embedded = false;
  try { embedded = window.self !== window.top; } catch (_) { embedded = true; }
  const pol = document.permissionsPolicy || document.featurePolicy;
  if (pol && pol.allowsFeature && !pol.allowsFeature('microphone')) embedded = true;
  if (embedded) return 'This page is shown inside another app, which doesn\'t allow the microphone. ' +
    'To record, open https://mangeshsonawane.github.io/swaralab/ in Chrome. Or record with your phone\'s recorder app and choose the file here.';
  if (location.protocol === 'content:') return 'Phones block the microphone for pages opened from a downloaded file. ' +
    'To record, open https://mangeshsonawane.github.io/swaralab/ in Chrome. Or record with your phone\'s recorder app and choose the file here.';
  let state = '';
  try { state = (await navigator.permissions.query({ name: 'microphone' })).state; } catch (_) {}
  if (state !== 'denied' && name !== 'NotAllowedError' && name !== 'SecurityError')
    return `Couldn't open the microphone (${name || e}). Check that no other app is using it, then press Record again.`;
  return 'The browser blocked the microphone' + (state === 'denied' ? ' for this page' : '') + '. In Chrome: tap the icon left of the address (or ⋮ › Settings › Site settings › Microphone) and allow it. ' +
    'On Android also check Settings › Apps › Chrome › Permissions › Microphone. Then press Record again.';
}
const micStream = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
async function startCapture({ btn, maxSec, statusEl, label, onDone, computer = false }) {
  if (rec) return;
  if (!computer) document.querySelectorAll('audio').forEach(x => x.pause());   // no playback into the mic
  const md = navigator.mediaDevices;
  if (!md || !(computer ? md.getDisplayMedia : md.getUserMedia)) {
    setStatus(statusEl, window.isSecureContext ? 'This browser can\'t record here.' : 'Recording needs a secure page (https, or the file opened in Chrome).', 'warn'); return;
  }
  let stream;
  try { stream = await (computer ? computerStream() : micStream()); }
  catch (e) {
    setStatus(statusEl, computer ? shareFailReason(e) : await micBlockedReason(e), 'warn');
    return;
  }
  if (computer && !stream.getAudioTracks().length) {
    stream.getTracks().forEach(t => t.stop());
    setStatus(statusEl, NO_SHARED_SOUND, 'warn'); return;
  }
  // stopping the share from the browser's own bar ends the recording like Stop does
  stream.getTracks().forEach(t => t.addEventListener('ended', () => { if (rec && rec.stream === stream) stopCapture(); }));
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  const srcNode = ac.createMediaStreamSource(stream), proc = ac.createScriptProcessor(4096, 1, 1), parts = [];
  let peak = 0;
  proc.onaudioprocess = ev => { const x = ev.inputBuffer.getChannelData(0); parts.push(x.slice()); for (let i = 0; i < x.length; i += 8) peak = Math.max(peak, Math.abs(x[i])); };
  srcNode.connect(proc); proc.connect(ac.destination);   // must reach the output to run; it writes silence
  const t0 = performance.now(), idle = btn.textContent;
  const tick = () => {
    const s = (performance.now() - t0) / 1000;
    btn.textContent = `■ Stop (${fmt(s)})`;
    setStatus(statusEl, `${label} · level ${'▮'.repeat(Math.round(Math.min(1, peak) * 10)).padEnd(10, '▯')}${peak > 0.98 ? ' · too loud' : ''}`, peak > 0.98 ? 'warn' : '');
    peak *= 0.6;
    if (s >= maxSec) stopCapture();
  };
  rec = { btn, stream, ac, proc, srcNode, parts, onDone, statusEl, idle, timer: setInterval(tick, 250) };
  btn.classList.add('rec'); tick();
}
async function stopCapture() {
  const r = rec; if (!r) return; rec = null;
  clearInterval(r.timer); r.proc.disconnect(); r.srcNode.disconnect(); r.stream.getTracks().forEach(t => t.stop());
  const sr = r.ac.sampleRate; r.ac.close && r.ac.close();
  r.btn.textContent = '● Record again'; r.btn.classList.remove('rec');
  const n = r.parts.reduce((a, p) => a + p.length, 0), x = new Float32Array(n);
  let o = 0; for (const p of r.parts) { x.set(p, o); o += p.length; }
  if (n < sr * 0.8) { setStatus(r.statusEl, 'Too short to use.', 'warn'); return; }
  const b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: sr }); b.getChannelData(0).set(x);
  try { await r.onDone(b, x, sr); } catch (e) { setStatus(r.statusEl, e.message || String(e), 'warn'); }
}
const recButton = (btn, opts) => btn.onclick = () => rec ? (rec.btn === btn && stopCapture()) : startCapture({ btn, ...opts });

// ---------- computer audio (screen/tab share, sound only) ----------
// Chrome and Edge on a computer share a tab's sound, or on Windows the whole system's sound. The picture that
// comes with the share is never shown or kept: it is asked for at a low rate because the browser insists on it.
const canShareSound = () => !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) &&
  !(navigator.userAgentData ? navigator.userAgentData.mobile : /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));
const computerStream = () => navigator.mediaDevices.getDisplayMedia({
  video: { frameRate: 1, width: 320, height: 240 },
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
  systemAudio: 'include', surfaceSwitching: 'include' });
const NO_SHARED_SOUND = 'No sound came with the share. Press Record again and tick "Share tab audio" (for a tab) or ' +
  '"Share system audio" (for the entire screen, on Windows). Firefox and Safari can\'t share sound: use Chrome or Edge.';
function shareFailReason(e) {
  const name = e && e.name;
  if (name === 'NotAllowedError' || name === 'AbortError') return 'Sharing was cancelled, so nothing was recorded.';
  if (name === 'NotSupportedError' || name === 'TypeError') return 'This browser can\'t record the computer\'s sound. Use Chrome or Edge on a computer.';
  return `Couldn't start sharing (${name || e}). Press Record again.`;
}

// ---------- step 1 options: which ways in are shown ----------
let inOpts = { live: false, sys: false, yt: false };
try { Object.assign(inOpts, JSON.parse(localStorage.getItem('swaralab.input') || '{}')); } catch (_) {}
function showInputs() {
  const sysOk = canShareSound();
  $('opt-live').checked = inOpts.live; $('opt-sys').checked = sysOk && inOpts.sys; $('opt-sys').disabled = !sysOk;
  $('opt-sys-row').classList.toggle('off', !sysOk);
  $('opt-sys-note').textContent = sysOk ? 'Records the sound playing on this computer, from another tab or app.'
    : 'Recording the computer\'s sound needs Chrome or Edge on a computer. Phones can\'t do it.';
  $('live-row').hidden = !inOpts.live;
  $('sys-row').hidden = $('sys-help').hidden = !(sysOk && inOpts.sys);
  const more = [!inOpts.live && 'from the microphone', sysOk && !inOpts.sys && 'from this computer\'s sound'].filter(Boolean);
  $('opt-yt').checked = inOpts.yt; $('yt-box').hidden = !inOpts.yt;
  if (!inOpts.yt) $('yt-frame').replaceChildren();   // switching it off stops the video
  const parts = [more.length && `record ${more.join(' or ')}`, !inOpts.yt && 'listen to a YouTube video here'].filter(Boolean);
  $('in-hint').textContent = parts.length ? `You can also ${parts.join(', or ')}: turn ${more.length + !inOpts.yt > 1 ? 'these' : 'it'} on in ⚙ Options.` : '';
  $('in-hint').hidden = !parts.length;
}
function saveInputs() { try { localStorage.setItem('swaralab.input', JSON.stringify(inOpts)); } catch (_) {} showInputs(); }
$('in-opts-btn').onclick = () => { const box = $('in-opts'); box.hidden = !box.hidden; $('in-opts-btn').classList.toggle('on', !box.hidden); };
$('opt-live').onchange = () => { inOpts.live = $('opt-live').checked; saveInputs(); };
$('opt-sys').onchange = () => { inOpts.sys = $('opt-sys').checked; saveInputs(); };
$('opt-yt').onchange = () => { inOpts.yt = $('opt-yt').checked; saveInputs(); };

// ---------- YouTube player: a plain embed for listening; nothing on the page reads or records it ----------
function youtubeId(text) {
  text = (text || '').trim();
  if (/^[\w-]{11}$/.test(text)) return { id: text, start: 0 };
  let u; try { u = new URL(/^https?:/i.test(text) ? text : 'https://' + text); } catch (_) { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (/^youtube(-nocookie)?\.com$/.test(host))
    id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/) || [])[1];
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start') || '';
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const start = m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  return { id, start };
}
function showYoutube() {
  const raw = $('yt-url').value, v = youtubeId(raw);
  if (!raw.trim()) { $('yt-frame').replaceChildren(); setStatus($('yt-status'), 'For listening alongside the page. The video is not recorded or analysed.'); return; }
  if (!v) { $('yt-frame').replaceChildren(); setStatus($('yt-status'), "That doesn't look like a YouTube link. Paste the address of a video, e.g. https://youtu.be/…", 'warn'); return; }
  const f = document.createElement('iframe');
  f.src = `https://www.youtube-nocookie.com/embed/${v.id}?rel=0&playsinline=1${v.start ? '&start=' + v.start : ''}`;
  f.title = 'YouTube video player';
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
  $('yt-frame').replaceChildren(f);
  setStatus($('yt-status'), location.protocol === 'file:'
    ? 'YouTube videos only play when this page is opened from the web, not from a saved file.'
    : 'For listening alongside the page. The video is not recorded or analysed.', location.protocol === 'file:' ? 'warn' : '');
}
$('yt-url').onchange = showYoutube;
$('yt-url').addEventListener('paste', () => setTimeout(showYoutube, 0));
$('yt-url').addEventListener('keydown', e => { if (e.key === 'Enter') showYoutube(); });
showInputs();

// a live or computer recording = the recording for every step
const recordingDone = (prefix, what) => async (b, x, sr) => {
  if (st.busy) throw new Error('Recording kept, but a job is running: wait for it, then record again.');
  const d = new Date(), pad = v => String(v).padStart(2, '0');
  const name = `${prefix}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.wav`;
  const wav = wav16(x, sr);
  setStatus($('file-status'), 'Preparing the recording…');
  await useBuffer(b, name, URL.createObjectURL(wav), `${what} · ${fmt(b.duration)} · mono · ${(sr / 1000).toFixed(1)} kHz`);
  st.liveWav = wav; $('save-live').hidden = false;
};
recButton($('live-btn'), { maxSec: 30 * 60, statusEl: $('file-status'), label: 'Recording', onDone: recordingDone('recording', 'Live recording') });
recButton($('sys-btn'), { maxSec: 30 * 60, statusEl: $('file-status'), label: 'Recording computer audio', computer: true,
  onDone: recordingDone('computer-audio', 'Computer audio') });
$('save-live').onclick = () => st.liveWav && saveFile(st.file.name, st.liveWav, $('file-status'));

function windowSecs() { return { start: parseTime($('from').value), end: parseTime($('to').value) }; }

// ---------- 2. Sa ----------
function fillNotes(sel, def) { sel.innerHTML = NOTES.map(n => `<option${n === def ? ' selected' : ''}>${n}</option>`).join(''); }
fillNotes($('src-note'), 'E'); fillNotes($('dst-note'), 'D#');
const saMode = () => $('sa-mode').value;
const autoSa = () => saMode() === 'auto';
$('sa-mode').onchange = () => { refreshOff(); updateSummary(); };
['src-note', 'src-cents'].forEach(id => $(id).oninput = updateSummary);

async function ensureSa() {
  const w = windowSecs(), key = JSON.stringify(w);
  if (st.sa && st.saKey === key) return st.sa;
  onProgress = progressTo($('sa-prog'), $('sa-prog-label'));
  $('sa-prog-wrap').hidden = false;
  try { st.sa = (await run('sa', w)).sa; st.saKey = key; }
  finally { $('sa-prog-wrap').hidden = true; onProgress = null; }
  showSa();
  return st.sa;
}
function showSa() {
  const an = st.sa, est = an.estimate;
  $('sa-result').hidden = false;
  $('sa-big').textContent = an.confidence.ok ? `Sa ≈ ${noteOf(est.hz)}` : `Sa uncertain (best guess ${noteOf(est.hz)})`;
  $('sa-big').className = 'sa-big' + (an.confidence.ok ? '' : ' warn');
  $('sa-hz').textContent = `${est.hz.toFixed(2)} Hz · the octave may be off by one; it doesn't matter for shifting`;
  $('sa-conf').innerHTML = ''; an.confidence.lines.forEach(l => { const li = document.createElement('li'); li.textContent = l; $('sa-conf').appendChild(li); });
  $('sa-timeline').innerHTML = '';
  for (const [a, b, d] of an.timeline) { const tr = document.createElement('tr'); [`${fmt(a)}–${fmt(b)}`, d].forEach(t => { const td = document.createElement('td'); td.textContent = t; tr.appendChild(td); }); $('sa-timeline').appendChild(tr); }
  $('sa-music').textContent = `Music detected ${fmt(an.musicStart)}–${fmt(an.musicEnd)} (what "Trim" keeps).`;
  updateSummary();
}
$('find-sa').onclick = () => busy(allButtons(), async () => {
  try { await ensureSa(); } catch (e) { setStatus($('sa-status'), e.message, 'warn'); }
});
function sourceSa() {   // Hz, or null when it still needs detecting
  if (saMode() === 'manual') return noteHz(NOTES.indexOf($('src-note').value), 3, +$('src-cents').value || 0);
  if (saMode() === 'sung') return st.voice ? st.voice.hz : null;
  return st.sa ? st.sa.estimate.hz : null;
}

// ---------- 2b. Sa from your voice ----------
recButton($('rec-btn'), { maxSec: 30, statusEl: $('voice-status'), label: 'Recording… sing and hold Sa', onDone: b => voiceSa(b) });
$('voice-file').onchange = async () => {
  const f = $('voice-file').files[0]; if (!f) return;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const b = await ac.decodeAudioData(await f.arrayBuffer()); ac.close && ac.close();
    await voiceSa(b);
  } catch (e) { setStatus($('voice-status'), `Couldn't read this clip: ${e.message || e}`, 'warn'); }
};
async function voiceSa(buf) {
  const stEl = $('voice-status');
  if (buf.duration > 120) { setStatus(stEl, 'Use a clip under 2 minutes for this.', 'warn'); return; }
  setStatus(stEl, 'Listening for Sa…');
  const oc = new OfflineAudioContext(1, Math.ceil(buf.duration * 44100), 44100);
  const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start();
  const clip = (await oc.startRendering()).getChannelData(0).slice();
  if (st.voiceUrl) URL.revokeObjectURL(st.voiceUrl);
  st.voiceUrl = URL.createObjectURL(wav16(clip, 44100)); $('voice-audio').src = st.voiceUrl;
  const { sung } = await run('voice', { clip }, [clip.buffer]);
  $('voice-result').hidden = false;
  if (!sung) {
    st.voice = null; $('voice-big').textContent = 'No steady note found'; $('voice-big').className = 'sa-big warn'; $('voice-hz').textContent = '';
    setStatus(stEl, 'Hold Sa steadily for 2–3 seconds, close to the phone, and try again.', 'warn');
  } else {
    st.voice = sung;
    $('voice-big').textContent = `Sa ≈ ${noteOf(sung.hz)}`; $('voice-big').className = 'sa-big' + (sung.other ? ' warn' : '');
    $('voice-hz').textContent = `${sung.hz.toFixed(2)} Hz · held ${sung.held.toFixed(1)} s`;
    setStatus(stEl, sung.other ? `You also held ${noteOf(sung.other).split(' ')[0].replace(/\d/, '')} nearly as long. If that was your Sa, sing again holding only Sa.` : 'This Sa is used for the shift and the pitch curve.', sung.other ? 'warn' : 'ok');
  }
  updateSummary();
}
// The pitch-curve player needs exact seeking (tap to jump, A-B loop). Browsers seek variable-bitrate MP3s only
// approximately (measured: 1.2 s off at 0:30 on a VBR file) while reporting the requested time, so the line drifts
// from the sound. WAV seeks exactly, so an MP3 original plays from a WAV made from the decoded audio.
// (Our own versions are constant-bitrate MP3, which seek exactly; M4A seeks exactly too.)
function originalPlayUrl() {
  if (!/\.mp3$/i.test(st.file.name) && !/mpeg/.test(st.file.type || '')) return st.url;
  if (!st.playUrl) st.playUrl = URL.createObjectURL(bufferWav(st.buf));
  return st.playUrl;
}
function bufferWav(buf) {   // 16-bit WAV, built in pieces; mono for very long files to save memory
  const sr = buf.sampleRate, n = buf.length, nch = buf.duration > 20 * 60 ? 1 : Math.min(2, buf.numberOfChannels);
  const ch = [...Array(buf.numberOfChannels).keys()].map(c => buf.getChannelData(c)), parts = [];
  const h = new DataView(new ArrayBuffer(44)), ws = (o, t) => { for (let i = 0; i < t.length; i++) h.setUint8(o + i, t.charCodeAt(i)); };
  ws(0, 'RIFF'); h.setUint32(4, 36 + n * nch * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, nch, true);
  h.setUint32(24, sr, true); h.setUint32(28, sr * nch * 2, true); h.setUint16(32, nch * 2, true); h.setUint16(34, 16, true); ws(36, 'data'); h.setUint32(40, n * nch * 2, true);
  parts.push(h);
  const STEP = sr * 10;
  for (let s0 = 0; s0 < n; s0 += STEP) {
    const m = Math.min(STEP, n - s0), out = new Int16Array(m * nch);
    for (let i = 0; i < m; i++) {
      if (nch === 1) { let v = 0; for (const c of ch) v += c[s0 + i]; v /= ch.length; out[i] = Math.max(-1, Math.min(1, v)) * 32767; }
      else for (let c = 0; c < 2; c++) out[i * 2 + c] = Math.max(-1, Math.min(1, ch[Math.min(c, ch.length - 1)][s0 + i])) * 32767;
    }
    parts.push(out);
  }
  return new Blob(parts, { type: 'audio/wav' });
}
function wav16(x, sr) {
  const n = x.length, b = new DataView(new ArrayBuffer(44 + n * 2)), ws = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); ws(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Blob([b], { type: 'audio/wav' });
}

// ---------- 3. shift ----------
const byTarget = () => $('shift-mode').value === 'target';
$('shift-mode').onchange = () => { refreshOff(); updateSummary(); };
['semis', 'dst-note', 'dst-cents', 'dst-octave', 'speed'].forEach(id => $(id).oninput = updateSummary);
const speedPct = () => { const v = parseFloat($('speed').value); return Number.isFinite(v) && v > 0 ? Math.min(400, Math.max(25, v)) : 100; };
function plan() {   // {ratio, label, src, dst} or {need: 'sa'}
  if ($('shift-mode').value === 'none') { const src = sourceSa(); return { ratio: 1, src, dst: src, tag: '' }; }
  if (!byTarget()) {
    const s = parseFloat($('semis').value) || 0, ratio = 2 ** (s / 12), src = sourceSa();
    return { ratio, src, dst: src && src * ratio, tag: `${s > 0 ? '+' : ''}${s}st` };
  }
  const src = sourceSa(); if (!src) return { need: 'sa' };
  const oct = $('dst-octave').value, cents = +$('dst-cents').value || 0, idx = NOTES.indexOf($('dst-note').value);
  const dst = noteHz(idx, oct === 'nearest' ? 3 : +oct, cents);
  const ratio = shiftRatio(src, dst, oct === 'nearest');
  return { ratio, src, dst: src * ratio, tag: `to_${$('dst-note').value.replace('#', 's')}${cents ? (cents > 0 ? '+' : '') + cents : ''}` };
}
function updateSummary() {
  const p = plan(), el = $('shift-summary');
  if (p.need) { el.textContent = saMode() === 'sung' ? 'Source Sa: sing it in step 2 first.' : 'Source Sa: found automatically when you start (or set it yourself above).'; return; }
  const c = 1200 * Math.log2(p.ratio), sp = speedPct();
  let txt = $('shift-mode').value === 'none' ? 'Sa unchanged' : p.src ? `Sa ${noteName(p.src)} → ${noteName(p.dst)}  (${centsStr(c)})` : `Shift ${centsStr(c)}`;
  if (sp !== 100) txt += ` · speed ${sp}%` + (st.buf ? ` (${fmt(st.buf.duration)} → ${fmt(st.buf.duration * 100 / sp)})` : '');
  el.textContent = txt;
}
// ---------- 3b. results list: up to 5 versions, each with a letter, player, saves and delete ----------
// Each result keeps its MP3 (to listen and save) and the settings that made it, so Save WAV can rebuild
// a full-quality WAV from the original instead of keeping a big WAV in memory.
const MAX_RESULTS = 5;
st.results = []; st.nextTag = 0;
const tagName = i => i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + i % 26);
const slug = t => t.trim().toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
$('do-shift').onclick = () => busy(allButtons(), async () => {
  const stEl = $('shift-status'); setStatus(stEl, '');
  try {
    if (st.results.length >= MAX_RESULTS) { setStatus(stEl, `The list is full (${MAX_RESULTS}). Delete one with 🗑 to make another.`, 'warn'); return; }
    if (byTarget() && saMode() === 'sung' && !st.voice) { setStatus(stEl, 'Sing Sa in step 2 first (or pick another way to set it).', 'warn'); return; }
    if ((byTarget() && autoSa()) || $('trim').checked) await ensureSa();
    if (byTarget() && autoSa() && !st.sa.confidence.ok) { setStatus(stEl, 'Not converting: Sa is uncertain. Set the source Sa yourself, or narrow From / To.', 'warn'); return; }
    const p = plan(); updateSummary();
    const sp = speedPct();
    if (Math.abs(p.ratio - 1) < 1e-9 && sp === 100) { setStatus(stEl, 'Nothing to change: pick a new Sa or a speed other than 100.', 'warn'); return; }
    const sr = st.buf.sampleRate, nAll = st.buf.length;
    let n0 = 0, n1 = nAll;
    if ($('trim').checked) { n0 = Math.floor(st.sa.musicStart * sr); n1 = Math.min(nAll, Math.floor(st.sa.musicEnd * sr)); }
    const job = { nch: Math.min(2, st.buf.numberOfChannels), sr, n0, n1, ratio: p.ratio, timeRatio: 100 / sp, finer: $('engine').value === 'r3',
                  formants: $('formants').checked, bitrate: +$('bitrate').value, fade: $('trim').checked };
    onProgress = progressTo($('shift-prog'), $('shift-prog-label')); $('shift-prog-wrap').hidden = false;
    const r = await run('shift', { ...job, wantMp3: true, wantWav: false });
    const tag = tagName(st.nextTag++), label = $('out-label').value.trim();
    const desc = ($('shift-mode').value === 'none' ? 'Sa unchanged' : p.src ? `${noteName(p.src)} → ${noteName(p.dst)}` : `${centsStr(1200 * Math.log2(p.ratio))}`)
               + (sp !== 100 ? ` · ${sp}%` : '') + ($('trim').checked ? ' · trimmed' : '');
    const name = `${st.file.name.replace(/\.[^.]+$/, '')}_${tag}` + (label ? `_${slug(label)}` : '') + (p.tag ? `_${p.tag}` : '') + (sp !== 100 ? `_speed${sp}` : '');
    addResult({ tag, label, desc, name, job, mp3: r.mp3, url: URL.createObjectURL(r.mp3), ratio: p.ratio, srcHz: p.src || null,
                timeRatio: 100 / sp, offset: n0 / sr, slot: 'r' + tag, loaded: false });
    $('out-label').value = '';
    setStatus(stEl, `${tag} done in ${fmt(r.seconds)} · ${(r.bytes / 1e6).toFixed(1)} MB MP3` + ($('trim').checked ? ` · trimmed to ${fmt(st.sa.musicStart)}–${fmt(st.sa.musicEnd)}` : ''), 'ok');
  } catch (e) { setStatus(stEl, e.message, 'warn'); }
  finally { $('shift-prog-wrap').hidden = true; onProgress = null; }
});
function addResult(res) {
  st.results.push(res);
  const box = document.createElement('div'); box.className = 'res'; res.el = box;
  const head = document.createElement('div'); head.className = 'res-head';
  const t = document.createElement('b'); t.textContent = res.tag;
  const d = document.createElement('span'); d.textContent = (res.label ? res.label + ' · ' : '') + res.desc;
  const del = document.createElement('button'); del.className = 'trash nobuf'; del.textContent = '🗑'; del.title = del.ariaLabel = `Delete ${res.tag}`;
  head.append(t, d, del);
  const au = document.createElement('audio'); au.controls = true; au.preload = 'metadata'; au.src = res.url;
  const acts = document.createElement('div'); acts.className = 'actions';
  const bm = document.createElement('button'); bm.className = 'nobuf'; bm.textContent = 'Save MP3';
  const bw = document.createElement('button'); bw.className = 'nobuf'; bw.textContent = 'Save WAV';
  acts.append(bm, bw);
  const pw = document.createElement('div'); pw.className = 'prog'; pw.hidden = true;
  const pb = document.createElement('progress'); pb.max = 1; const pl = document.createElement('div'); pw.append(pb, pl);
  const ps = document.createElement('p'); ps.className = 'status';
  box.append(head, au, acts, pw, ps);
  $('results').appendChild(box);
  bm.onclick = () => saveFile(res.name + '.mp3', res.mp3, ps);
  // full-quality WAV: run the same shift again from the original, save it, then let it go
  bw.onclick = () => busy([...allButtons(), bw], async () => {
    try {
      onProgress = progressTo(pb, pl); pw.hidden = false; setStatus(ps, 'Building the WAV from the original…');
      const r = await run('shift', { ...res.job, wantMp3: false, wantWav: true });
      pw.hidden = true; onProgress = null;
      await saveFile(res.name + '.wav', r.wav, ps);
    } catch (e) { setStatus(ps, e.message, 'warn'); }
    finally { pw.hidden = true; onProgress = null; bw.disabled = false; }
  });
  del.onclick = () => { if (!st.busy) removeResult(res); else setStatus(ps, 'Wait for the current job to finish.', 'warn'); };
  refreshResults();
}
function removeResult(res) {
  st.results = st.results.filter(x => x !== res);
  res.el.remove(); URL.revokeObjectURL(res.url);
  if (res.loaded) run('unload', { slot: res.slot }).catch(() => {});
  if (st.curveSlot === res.slot) { $('curve-view').hidden = true; st.curveSlot = null; }
  if (st.curveKey.startsWith(res.slot)) { st.curve = null; st.curveKey = ''; }
  refreshResults();
}
function clearResults() { [...st.results].forEach(removeResult); st.nextTag = 0; }
function refreshResults() {   // step 3 header line and step 4's Audio list
  const n = st.results.length;
  $('results-head').hidden = !n;
  $('results-count').textContent = `${n} of ${MAX_RESULTS}`;
  const sel = $('curve-src'), keep = sel.value;
  sel.innerHTML = '';
  const add = (v, text) => { const o = document.createElement('option'); o.value = v; o.textContent = text; sel.appendChild(o); };
  add('orig', 'Original');
  for (const r of st.results) add(r.slot, `${r.tag} · ${r.label ? r.label + ' · ' : ''}${r.desc}`);
  sel.value = [...sel.options].some(o => o.value === keep) ? keep : 'orig';
  refreshOff();
}

// ---------- 4. pitch curve ----------
$('swaras').innerHTML = '<option value="infer">Infer from the melody</option>' +
  Object.keys(RAGAS).map(r => `<option value="${r}">${r[0].toUpperCase() + r.slice(1)} (${RAGAS[r]})</option>`).join('') + '<option value="custom">Type them…</option>';
$('swaras').onchange = refreshOff;
$('curve-src').onchange = () => { st.curveKey = ''; };
async function loadResult(nr) {   // decode a result's MP3 once, for the worker
  if (nr.loaded) return;
  setStatus($('curve-status'), `Reading ${nr.tag}…`);
  const ac = new (window.AudioContext || window.webkitAudioContext)();
  const buf = await ac.decodeAudioData(await nr.mp3.arrayBuffer()); ac.close && ac.close();
  const oc = new OfflineAudioContext(1, Math.ceil(buf.duration * 44100), 44100);
  const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start();
  const mono = (await oc.startRendering()).getChannelData(0).slice();
  await run('load', { mono, slot: nr.slot }, [mono.buffer]);
  nr.loaded = true; setStatus($('curve-status'), '');
}
$('do-curve').onclick = () => busy(allButtons(), async () => {
  const stEl = $('curve-status'); setStatus(stEl, '');
  try {
    const nr = st.results.find(r => r.slot === $('curve-src').value), useNew = !!nr, slot = nr ? nr.slot : 'orig';
    let w = windowSecs();
    if (saMode() === 'sung' && !st.voice) { setStatus(stEl, 'Sing Sa in step 2 first (or pick another way to set it).', 'warn'); return; }
    const needAn = useNew ? !nr.srcHz && autoSa() : (autoSa() || !$('keep-talk').checked);
    if (needAn) await ensureSa();
    if (useNew) {   // From / To are times in the original: map them onto the new audio
      await loadResult(nr);
      const m = t => t == null ? null : Math.max(0, (t - nr.offset) * nr.timeRatio);
      w = { start: m(w.start), end: m(w.end) };
    }
    const voicing = parseFloat($('voicing').value) || 1.4;
    const unsure = $('unsure').checked;
    const key = slot + JSON.stringify([w, voicing, unsure]);
    if (!st.curve || st.curveKey !== key) {
      onProgress = progressTo($('curve-prog'), $('curve-prog-label')); $('curve-prog-wrap').hidden = false;
      st.curve = (await run('curve', { ...w, voicing, slot, unsure })).curve; st.curveKey = key;
    }
    const hz = Float64Array.from(st.curve.hz), t0 = st.curve.t0, n = hz.length, info = [],
          hzU = st.curve.hzU ? Float64Array.from(st.curve.hzU) : new Float64Array(n).fill(NaN);
    const a = t0, b = t0 + n * 0.01;
    const shaded = [];
    if (!useNew && st.sa && !$('keep-talk').checked) {
      if (st.sa.musicStart - a > 1) shaded.push([a, st.sa.musicStart, 'no music (talk?)']);
      if (b - st.sa.musicEnd > 1) shaded.push([st.sa.musicEnd, b, 'no music (applause/talk?)']);
      for (const [s0, s1] of shaded) for (let i = 0; i < n; i++) { const t = t0 + i * 0.01; if (t >= s0 && t < s1) hz[i] = hzU[i] = NaN; }
    }
    let sa = useNew ? (nr.srcHz || sourceSa()) * nr.ratio : sourceSa();
    if (useNew) info.push(`version ${nr.tag}: ${nr.label ? nr.label + ', ' : ''}${nr.desc}`);
    if (saMode() === 'sung') info.push('Sa from your voice');
    if (autoSa() && !st.sa.confidence.ok) info.push('Sa uncertain: check it, or set it yourself');
    const oct = $('sa-octave').value;
    if (oct !== 'auto') sa = foldSa(sa, +oct);
    else { let o; [sa, o] = placeSa(sa, hz); info.push(`madhya Sa placed in octave ${o} to fit the melody`); }
    const cents = Array.from(hz, h => Number.isFinite(h) ? 1200 * Math.log2(h / sa) : null);
    const centsU = Array.from(hzU, h => Number.isFinite(h) ? Math.round(12000 * Math.log2(h / sa)) / 10 : null);
    let swaras, source;
    const sv = $('swaras').value, tuning = $('tuning-default').value;
    if (sv === 'infer') { swaras = inferSwaras(cents.map(c => c ?? NaN), tuning).swaras; source = 'inferred'; }
    else { swaras = parseSwaras(sv === 'custom' ? $('swaras-text').value : sv); source = 'given'; }
    const voiced = cents.filter(c => c !== null).length / Math.max(n, 1);
    info.push(`pitch found in ${Math.round(100 * voiced)}% of frames`);
    $('curve-view').hidden = false;
    showCurve({
      title: useNew ? nr.name : st.file.name.replace(/\.[^.]+$/, ''), t0, hop: 0.01, cents: cents.map(c => c === null ? null : Math.round(c * 10) / 10),
      centsU,
      sa_hz: sa, sa_title: saTitle(sa), tuning, script: $('script-default').value, swaras, swaras_source: source,
      just: JUST_CENTS, equal: EQUAL_CENTS, roman: ROMAN, devanagari: DEVANAGARI, shaded, method: 'melodia', info,
      tmap: useNew ? { offset: nr.offset, ratio: nr.timeRatio } : { offset: 0, ratio: 1 },
      spec: o => run('spec', { ...o, slot }).then(r => r.spec), specKey: key,
    }, useNew ? nr.url : originalPlayUrl());
    st.curveSlot = slot; st.csvName = (useNew ? nr.name : st.file.name.replace(/\.[^.]+$/, '')) + '_pitch.csv';
    st.csv = () => {
      const rows = ['time_s,hz,cents_above_sa,uncertain_hz'];
      for (let i = 0; i < n; i++) rows.push(`${(t0 + i * 0.01).toFixed(2)},${Number.isFinite(hz[i]) ? hz[i].toFixed(2) : ''},${cents[i] === null ? '' : cents[i].toFixed(1)},${Number.isFinite(hzU[i]) ? hzU[i].toFixed(2) : ''}`);
      return new Blob([rows.join('\n') + '\n'], { type: 'text/csv' });
    };
    $('curve-view').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { setStatus(stEl, e.message, 'warn'); }
  finally { $('curve-prog-wrap').hidden = true; onProgress = null; }
});
$('save-csv').onclick = () => st.csv && saveFile(st.csvName, st.csv(), $('curve-status'));
updateSummary();
refreshOff();
