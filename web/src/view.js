// Interactive pitch-curve view: the CLI's pitch_view.html script (swaralab/pitch_view.html),
// wrapped as a function. Keep the two in step.
/* global Plotly */
import { segmentNotes } from './pitch.js';
import { SPEC_DETAIL } from './spec.js';
let GEN = 0;
let OVERVIEW = { key: null, spec: null, top: 0 };   // whole-range spectrum, kept while the same curve is shown
export function showCurve(D, audioSrc) {
const gen = ++GEN;
const audioEl = document.getElementById("pv-audio");
if (audioEl.getAttribute("src") !== audioSrc) audioEl.src = audioSrc;
const old = document.getElementById("pv-plot"); try { Plotly.purge(old); } catch (e) {}
const fresh = old.cloneNode(false); old.replaceWith(fresh);   // drop old listeners
const audio = document.getElementById("pv-audio");
const gd = document.getElementById("pv-plot");
const head = document.getElementById("pv-playhead");
// Options menu choices, kept on this device (localStorage). Switched-off controls leave the bar.
const SAVED = { "pv-lines": "value", "pv-raxis": "value", "pv-west-now": "checked", "pv-unc-on": "checked",
                "pv-notes-on": "checked", "pv-loop-on": "checked", "pv-speed-on": "checked",
                "pv-mode": "value", "pv-spec-detail": "value", "pv-spec-range": "value", "pv-spec-curve": "checked" };
let saved = {};
try { saved = JSON.parse(localStorage.getItem("swaralab.view") || "{}"); } catch (e) {}
for (const [id, prop] of Object.entries(SAVED)) if (saved[id] !== undefined) document.getElementById(id)[prop] = saved[id];
const saveOpts = () => {
  const o = {};
  for (const [id, prop] of Object.entries(SAVED)) o[id] = document.getElementById(id)[prop];
  try { localStorage.setItem("swaralab.view", JSON.stringify(o)); } catch (e) {}
};
const state = { tuning: D.tuning, script: D.script, lines: document.getElementById("pv-lines").value, follow: true, win: 30,
                raxis: document.getElementById("pv-raxis").value, westNow: document.getElementById("pv-west-now").checked,
                notesOn: document.getElementById("pv-notes-on").checked, detail: +document.getElementById("pv-detail").value,
                mode: document.getElementById("pv-mode").value, specCurve: document.getElementById("pv-spec-curve").checked };

const N = D.cents.length;
const X = new Float64Array(N), Y = new Array(N);
let ymin = Infinity, ymax = -Infinity;
const voicedVals = [];
for (let i = 0; i < N; i++) {
  X[i] = D.t0 + i * D.hop;
  const c = D.cents[i];
  Y[i] = (c === null) ? null : c;
  if (c !== null) voicedVals.push(c);
}
voicedVals.sort((a, b) => a - b);
const pct = p => voicedVals.length ? voicedVals[Math.min(voicedVals.length - 1, Math.floor(p * voicedVals.length))] : 0;
ymin = Math.min(-100, pct(0.002) - 120);
ymax = Math.max(1300, pct(0.998) + 120);

function grid() { return D[state.tuning]; }
function mark(o) {
  if (o === 0) return "";
  const n = Math.min(Math.abs(o), 2);
  return o > 0 ? (n === 1 ? "̇" : "̈") : (n === 1 ? "̣" : "̤");
}
// Devanagari mandra: the nukta (U+093C) straight after the consonant, not a Latin dot at the end.
// A Latin dot below after the tivra line breaks the cluster (dotted circle); the nukta shapes in every font.
function name(i, o) {
  const s = D[state.script][i];
  if (state.script !== "devanagari" || o >= 0) return s + mark(o);
  const nk = "\u093C", base = s[0] + nk + s.slice(1);
  if (o === -1) return base;
  return s.includes("\u0951") ? s[0] + nk + nk + s.slice(1) : base + "\u0323";
}
function nearest(c) {
  const g = grid().concat([1200]);
  let o = Math.floor(c / 1200), w = c - 1200 * o, best = 0;
  for (let k = 1; k < g.length; k++) if (Math.abs(w - g[k]) < Math.abs(w - g[best])) best = k;
  const off = w - g[best];
  if (best === 12) { best = 0; o += 1; }
  return name(best, o) + " " + (off >= 0 ? "+" : "−") + Math.abs(off).toFixed(0) + "c";
}
function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - 60 * m;
  return m + ":" + (s < 10 ? "0" : "") + s.toFixed(2);
}
// Western note name for a frequency (A4 = 440 Hz, equal tempered), with cents off when asked
const WEST = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
function western(hz, withCents) {
  const m = 69 + 12 * Math.log2(hz / 440), k = Math.round(m), off = Math.round(100 * (m - k));
  const nm = WEST[((k % 12) + 12) % 12] + (Math.floor(k / 12) - 1);
  return withCents ? nm + " " + (off >= 0 ? "+" : "−") + Math.abs(off) + "c" : nm;
}
const hzOf = c => D.sa_hz * Math.pow(2, c / 1200);
function customdata() {
  const cd = new Array(N);
  for (let i = 0; i < N; i++) {
    const c = Y[i];
    cd[i] = c === null ? null : [fmtTime(X[i]), hzOf(c).toFixed(1), nearest(c), c.toFixed(0), western(hzOf(c), true)];
  }
  return cd;
}
const SAPTAK = { "-2": "ati-mandra", "-1": "mandra", "0": "madhya", "1": "taar", "2": "ati-taar" };

function axisAndShapes() {
  const g = grid(), raga = new Set(D.swaras), dark = state.mode === "spec";
  const o0 = Math.floor(ymin / 1200) - 1, o1 = Math.ceil(ymax / 1200) + 1;
  const tickvals = [], ticktext = [], hzvals = [], hztext = [], shapes = [], ann = [];
  for (let o = o0; o <= o1; o++) {
    if (o % 2 !== 0 && !dark) shapes.push({ type: "rect", xref: "paper", x0: 0, x1: 1, y0: o * 1200, y1: (o + 1) * 1200,
      fillcolor: "rgba(15,23,42,0.035)", line: { width: 0 }, layer: "below" });
    if (SAPTAK[o] !== undefined) ann.push({ xref: "paper", x: 0.004, y: o * 1200 + 12, yanchor: "bottom", xanchor: "left",
      text: SAPTAK[o], showarrow: false, font: { size: 11, color: dark ? "#d0d7de" : "#8c959f" } });
    for (let i = 0; i < 12; i++) {
      const v = o * 1200 + g[i], inRaga = raga.has(i);
      if (!inRaga && state.lines !== "all") continue;
      tickvals.push(v);
      ticktext.push(inRaga ? "<b>" + name(i, o) + "</b>" : "<span style='color:#a0a7b0'>" + name(i, o) + "</span>");
      const hz = D.sa_hz * Math.pow(2, v / 1200), hzs = hz >= 100 ? hz.toFixed(0) : hz.toFixed(1), wn = western(hz);
      hzvals.push(hz);
      hztext.push(state.raxis === "hz" ? hzs : state.raxis === "west" ? wn : hzs + " · " + wn);
      shapes.push({ type: "line", xref: "paper", x0: 0, x1: 1, y0: v, y1: v, layer: "below",
        line: dark ? (i === 0 ? { color: "rgba(255,255,255,0.7)", width: 1.3 }
                    : inRaga ? { color: "rgba(255,255,255,0.32)", width: 1 } : { color: "rgba(255,255,255,0.16)", width: 1, dash: "dot" })
             : i === 0 ? { color: "#57606a", width: 1.3 }
             : inRaga ? { color: "#c3c9d0", width: 1 } : { color: "#e6e9ec", width: 1, dash: "dot" } });
    }
  }
  for (const [a, b, txt] of D.shaded) {
    shapes.push({ type: "rect", xref: "x", yref: "paper", x0: a, x1: b, y0: 0, y1: 1,
      fillcolor: dark ? "rgba(0,0,0,0.45)" : "rgba(140,149,159,0.16)", line: { width: 0 }, layer: "below" });
    ann.push({ xref: "x", yref: "paper", x: (a + b) / 2, y: 0.99, yanchor: "top", text: txt, showarrow: false,
      font: { size: 11, color: dark ? "#d0d7de" : "#57606a" } });
  }
  return { tickvals, ticktext, hzvals, hztext, shapes, ann };
}

function hzRange(r) { return [Math.log10(D.sa_hz * Math.pow(2, r[0] / 1200)), Math.log10(D.sa_hz * Math.pow(2, r[1] / 1200))]; }

function layoutFor(xr, yr) {
  const a = axisAndShapes();
  const dark = state.mode === "spec";
  return {
    paper_bgcolor: dark ? "rgba(0,0,0,0)" : "#fff", plot_bgcolor: dark ? "rgba(0,0,0,0)" : "#fff",
    margin: { l: 62, r: state.raxis === "west+hz" ? 92 : state.raxis === "west" ? 60 : 64, t: 10, b: 42 },
    dragmode: "pan", hovermode: "closest", showlegend: false,
    xaxis: { title: { text: "time (m:ss)" }, range: xr, zeroline: false, showgrid: true, gridcolor: dark ? "rgba(255,255,255,0.12)" : "#f0f2f4",
             tickformat: "", ticks: "outside" },
    yaxis: { title: { text: "swar (cents above Sa)", standoff: 6 }, range: yr, tickmode: "array",
             tickvals: a.tickvals, ticktext: a.ticktext, showgrid: false, zeroline: false, fixedrange: false },
    yaxis2: { overlaying: "y", side: "right", type: "log", range: hzRange(yr), tickmode: "array",
              tickvals: a.hzvals, ticktext: a.hztext, showgrid: false,
              title: { text: state.raxis === "hz" ? "Hz" : state.raxis === "west" ? "Western note" : "Hz · Western note", standoff: 4 },
              fixedrange: true, tickfont: { color: "#8c959f", size: 11 } },
    yaxis3: { overlaying: "y", range: [0, 1], visible: false, fixedrange: true },
    shapes: a.shapes, annotations: a.ann,
  };
}

function timeTicks(xr) {
  // m:ss ticks at a sensible step for the visible span
  const span = xr[1] - xr[0];
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find(s => span / s <= 12) || 1200;
  const vals = [], txt = [];
  for (let t = Math.ceil(xr[0] / step) * step; t <= xr[1]; t += step) {
    vals.push(t);
    const m = Math.floor(t / 60), s = t - 60 * m;
    txt.push(m + ":" + (s < 10 ? "0" : "") + (step < 1 ? s.toFixed(1) : s.toFixed(0)));
  }
  return { "xaxis.tickmode": "array", "xaxis.tickvals": vals, "xaxis.ticktext": txt };
}

const CURVE_COLOR = getComputedStyle(document.documentElement).getPropertyValue("--curve").trim() || "#1d4ed8";
const curveShown = () => state.mode !== "spec" || state.specCurve;
const trace = {
  type: "scattergl", mode: "lines", x: X, y: Y, connectgaps: false,
  line: { color: CURVE_COLOR, width: 1.6 },
  customdata: customdata(),
  hovertemplate: "%{customdata[0]}<br><b>%{customdata[2]}</b> · %{customdata[4]}<br>%{customdata[1]} Hz · %{customdata[3]} c<extra></extra>",
};
const dummy = { type: "scatter", x: [], y: [], yaxis: "y2", hoverinfo: "skip" };

// "Unsure" pitch: a faint grey line where the main curve is empty (D.centsU). Big jumps break it, and bits
// shorter than 0.1 s are dropped (mostly noise).
const YU = D.centsU ? Array.from(D.centsU) : [];
for (let i = 1; i < YU.length; i++) if (YU[i] !== null && YU[i - 1] !== null && Math.abs(YU[i] - YU[i - 1]) > 250) YU[i - 1] = null;
for (let i = 0; i < YU.length;) {
  if (YU[i] === null) { i++; continue; }
  let j = i; while (j < YU.length && YU[j] !== null) j++;
  if (j - i < 10) for (let k = i; k < j; k++) YU[k] = null;
  i = j;
}
state.uncOn = document.getElementById("pv-unc-on").checked;
document.getElementById("pv-unc-on").disabled = !YU.some(v => v !== null);
const uncTrace = () => ({ type: "scattergl", mode: "lines", x: X, y: YU, connectgaps: false, hoverinfo: "skip",
  line: { color: "#9aa3ad", width: 1.2 }, opacity: 0.6, visible: state.uncOn && YU.length > 0 && curveShown() });
// the curve in this mode: on the spectrum it is light cyan, and only shown when asked for
const curveTrace = () => Object.assign({}, trace, { customdata: customdata(), visible: curveShown(),
  line: state.mode === "spec" ? { color: "#67e8f9", width: 1.4 } : trace.line });
// trace order: 0 curve, 1 dummy (right axis), 2 note lane, 3 unsure line
const traces = () => [curveTrace(), dummy, ...laneTraces(), uncTrace()];

// note lane: held notes as text in one row above the curve, each at its own time
// (research/note_readout_spike.py). The row can be moved up or down with its handle.
let R = { notes: [], phrases: [] }, lanePos = 0.94, curIdx = -2, laneVisible = true;
const noteName = k => { const o = Math.floor(k / 12); return name(k - 12 * o, o); };
function computeNotes() {
  R = segmentNotes(Y, D.t0, D.swaras, state.tuning, state.detail);
  document.getElementById("pv-detail-n").textContent = `${Math.round(R.notes.length / Math.max(1, (N * D.hop) / 60))}/min`;
  curIdx = -2;
}
// Labels that would overlap at the current zoom are thinned: two staggered rows, and where both
// are taken the shorter note gives way. Recomputed when the visible span changes.
let laneSpanKey = 0, laneShown = { x: [], y: [], text: [] };
const ROW_GAP = 0.045;
function laneLayout(pxPerSec) {
  const minGap = (state.script === "roman" ? 16 : 24) / pxPerSec;   // seconds between label centres
  const order = R.notes.map((n, i) => i).sort((a, b) => (R.notes[b].t1 - R.notes[b].t0) - (R.notes[a].t1 - R.notes[a].t0));
  const rows = [[], []], keep = [];
  const free = (row, c) => rows[row].every(o => Math.abs(o - c) >= minGap);
  for (const i of order) {
    const n = R.notes[i], c = (n.t0 + n.t1) / 2;
    const row = free(0, c) ? 0 : free(1, c) ? 1 : -1;
    if (row < 0) continue;
    rows[row].push(c); keep.push([c, row, n.k]);
  }
  keep.sort((a, b) => a[0] - b[0]);
  laneShown = { x: keep.map(k => k[0]), row: keep.map(k => k[1]), text: keep.map(k => noteName(k[2])) };
  return laneShown;
}
function laneY() { return laneShown.row.map(r => lanePos - r * ROW_GAP); }
function laneTraces() {
  const on = state.notesOn && laneVisible;
  const fl = gd._fullLayout, xa = fl && fl.xaxis;
  const pxPerSec = xa && xa._length ? xa._length / (xa.range[1] - xa.range[0]) : 30;
  laneLayout(pxPerSec); laneSpanKey = pxPerSec;
  return [
    { type: "scatter", mode: "text", yaxis: "y3", x: laneShown.x, y: laneY(), text: laneShown.text,
      textfont: { size: 15, color: state.mode === "spec" ? "#ffffff" : "#3b4048", shadow: "auto" }, hoverinfo: "skip", cliponaxis: true, visible: on },
  ];
}
computeNotes();

const tEnd = D.t0 + N * D.hop;
const startAt = D.shaded.length && D.shaded[0][0] <= D.t0 + 0.5 ? D.shaded[0][1] : D.t0;
let xr0 = [startAt, Math.min(tEnd, startAt + state.win)];

document.getElementById("pv-title").textContent = D.title;
document.getElementById("pv-satitle").textContent = D.sa_title;
document.getElementById("pv-info").textContent =
  [ "Tracker: " + D.method,
    "Raga swaras (" + D.swaras_source + "): " + D.swaras.map(i => D.roman[i]).join(" ") ].concat(D.info).join("  ·  ");
document.getElementById("pv-tuning").value = state.tuning;
document.getElementById("pv-script").value = state.script;

// The spectrum view opens taller than the curve, so the overtones above the melody are in sight.
const SPEC_TOP = 1200 * Math.log2(7900 / D.sa_hz);
function yRangeFor(mode) { return mode === "spec" ? [ymin, Math.max(ymax, Math.min(ymax + 2400, SPEC_TOP))] : [ymin, ymax]; }

function withTicks(layout, xr) {
  const t = timeTicks(xr);
  Object.assign(layout.xaxis, { tickmode: "array", tickvals: t["xaxis.tickvals"], ticktext: t["xaxis.ticktext"] });
  return layout;
}
Plotly.newPlot(gd, traces(), withTicks(layoutFor(xr0, yRangeFor(state.mode)), xr0),
  { responsive: true, scrollZoom: true, displaylogo: false, modeBarButtonsToRemove: ["select2d", "lasso2d"] });

let syncing = false;
gd.on("plotly_relayout", ev => {
  if (syncing) return;
  const upd = {};
  const yr = gd._fullLayout.yaxis.range;
  if (Object.keys(ev).some(k => k.startsWith("yaxis.") || k === "autosize")) upd["yaxis2.range"] = hzRange(yr);
  if (Object.keys(ev).some(k => k.startsWith("xaxis.range") || k.startsWith("xaxis.autorange")))
    Object.assign(upd, timeTicks(gd._fullLayout.xaxis.range));
  if (Object.keys(upd).length) { syncing = true; Plotly.relayout(gd, upd).then(() => { syncing = false; }); }
});

// ---- Spectrum view ----------------------------------------------------------------------------------------
// Drawn on a canvas behind the (then transparent) plot, so the swar lines, labels and axes stay on top.
// The whole range is worked out once at modest detail (OVERVIEW); when the view is 30 s or less, the
// visible stretch is redone sharper (detail) with the window length chosen in Options.
const specCv = document.getElementById("pv-spec"), specMsg = document.getElementById("pv-spec-msg");
const SR2 = 22050, DETAIL_MAX_SPAN = 30;
let detail = null, detailBusy = false, detailTimer = 0, specDrawn = "", dragRange = null;
const specKey = D.specKey || "";
// inferno-like colour map (polynomial fit), 0..1 -> [r, g, b]
function inferno(t) {
  const c = [[0.0002, 0.0016, -0.0194], [0.1065, 0.5640, 3.9327], [11.6025, -3.9729, -15.9424], [-41.7040, 17.4364, 44.3541],
             [77.1629, -33.4023, -81.8073], [-71.3194, 32.6261, 73.2095], [25.1311, -12.2427, -23.0703]];
  const out = [0, 0, 0];
  for (let k = 0; k < 3; k++) { let v = 0; for (let i = 6; i >= 0; i--) v = v * t + c[i][k]; out[k] = Math.max(0, Math.min(255, Math.round(v * 255))); }
  return out;
}
let lut = null, lutKey = "";
function colourTable() {
  const range = +document.getElementById("pv-spec-range").value || 60, key = range + ":" + OVERVIEW.top;
  if (lut && lutKey === key) return lut;
  lut = new Uint32Array(256); lutKey = key;
  const top = OVERVIEW.top, floor = top - range;
  for (let v = 0; v < 256; v++) {
    const db = v / 2 - 127.5, t = Math.max(0, Math.min(1, (db - floor) / range)), [r, g, b] = inferno(t);
    lut[v] = (255 << 24) | (b << 16) | (g << 8) | r;   // little-endian RGBA
  }
  return lut;
}
function loudestLevel(sp) {   // dB just below the loudest 0.1% of cells: the top of the colour scale
  const hist = new Uint32Array(256); for (let i = 0; i < sp.data.length; i++) hist[sp.data[i]]++;
  let acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > sp.data.length * 0.001) return v / 2 - 127.5; }
  return 0;
}
function drawSpec(xr, yr) {
  const fl = gd._fullLayout; if (!fl || !fl.xaxis) return;
  const xa = fl.xaxis, ya = fl.yaxis;
  if (state.mode !== "spec") { specCv.style.display = "none"; specMsg.style.display = "none"; return; }
  xr = xr || xa.range; yr = yr || ya.range;
  Object.assign(specCv.style, { display: "block", left: xa._offset + "px", top: ya._offset + "px", width: xa._length + "px", height: ya._length + "px" });
  const ov = OVERVIEW.key === specKey ? OVERVIEW.spec : null;
  if (!ov) { specCv.getContext("2d").clearRect(0, 0, specCv.width, specCv.height); return; }
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.max(1, Math.round(xa._length * dpr)), H = Math.max(1, Math.round(ya._length * dpr));
  if (specCv.width !== W || specCv.height !== H) { specCv.width = W; specCv.height = H; }
  const ctx = specCv.getContext("2d"), img = ctx.createImageData(W, H), px = new Uint32Array(img.data.buffer), L = colourTable();
  const span = xr[1] - xr[0], useDetail = detail && span <= DETAIL_MAX_SPAN * 1.5 ? detail : null;
  const rowsFor = sp => {           // data row for each pixel row (top first), -1 outside the spectrum
    const r = new Int32Array(H);
    for (let y = 0; y < H; y++) {
      const c = yr[1] - (y + 0.5) / H * (yr[1] - yr[0]), f = D.sa_hz * Math.pow(2, c / 1200);
      const k = Math.round(1200 * Math.log2(f / sp.fmin) / sp.rowCents - 0.5);
      r[y] = k >= 0 && k < sp.rows ? k : -1;
    }
    return r;
  };
  const rOv = rowsFor(ov), rDet = useDetail ? rowsFor(useDetail) : null;
  for (let x = 0; x < W; x++) {
    const ta = xr[0] + x / W * span, tb = xr[0] + (x + 1) / W * span, tm = (ta + tb) / 2;
    let sp = ov, rows = rOv;
    if (useDetail && tm >= useDetail.t0 && tm <= useDetail.t0 + (useDetail.cols - 1) * useDetail.hop) { sp = useDetail; rows = rDet; }
    // the columns under this pixel; when there are several (zoomed out), their average level is shown
    let c0 = Math.round((ta - sp.t0) / sp.hop), c1 = Math.round((tb - sp.t0) / sp.hop);
    if (c1 < c0) c1 = c0;
    if (c1 < 0 || c0 >= sp.cols) { for (let y = 0; y < H; y++) px[y * W + x] = 0xff000000; continue; }
    c0 = Math.max(0, c0); c1 = Math.min(sp.cols - 1, c1);
    const step = Math.max(1, Math.floor((c1 - c0 + 1) / 6)), d = sp.data, R = sp.rows;
    for (let y = 0; y < H; y++) {
      const k = rows[y];
      if (k < 0) { px[y * W + x] = 0xff000000; continue; }
      let v = 0, n = 0;
      for (let c = c0; c <= c1; c += step) { v += d[c * R + k]; n++; }
      px[y * W + x] = L[(v / n) | 0];
    }
  }
  ctx.putImageData(img, 0, 0);
}
function specMessage(text) { specMsg.textContent = text; specMsg.style.display = text ? "block" : "none"; }
async function ensureOverview() {
  if (OVERVIEW.key === specKey || !D.spec) return;
  specMessage("Working out the spectrum…");
  const hop = Math.max(256, Math.ceil((tEnd - D.t0) * SR2 / 40000));   // at most ~40,000 columns, whatever the length
  try {
    const sp = await D.spec({ t0: D.t0, t1: tEnd, nfft: 4096, hop, rowCents: 20 });
    OVERVIEW = { key: specKey, spec: sp, top: loudestLevel(sp) };
    lut = null;
  } catch (e) { if (gen === GEN) specMessage("Spectrum failed: " + e.message); return; }
  if (gen !== GEN) return;
  specMessage(""); specDrawn = ""; requestDetail();
}
function requestDetail() {
  clearTimeout(detailTimer);
  if (state.mode !== "spec" || !D.spec || OVERVIEW.key !== specKey) return;
  detailTimer = setTimeout(async () => {
    const fl = gd._fullLayout; if (!fl || !fl.xaxis || gen !== GEN) return;
    const xr = fl.xaxis.range, span = xr[1] - xr[0];
    if (span > DETAIL_MAX_SPAN) return;
    const nfft = SPEC_DETAIL[document.getElementById("pv-spec-detail").value] || 8192;
    if (detail && detail.nfft === nfft && detail.t0 <= Math.max(D.t0, xr[0]) && detail.t0 + (detail.cols - 1) * detail.hop >= Math.min(tEnd, xr[1])
        && detail.span <= span * 2.5) return;                                // what is on screen is already sharp
    if (detailBusy) { requestDetail(); return; }
    const hop = Math.max(64, Math.min(nfft / 4, Math.round(span * SR2 / (2 * fl.xaxis._length))));   // ~2 columns per screen pixel
    const t0 = Math.max(D.t0, xr[0] - 0.25 * span), t1 = Math.min(tEnd, xr[1] + 0.25 * span);
    detailBusy = true;
    try {
      const sp = await D.spec({ t0, t1, nfft, hop, rowCents: 10 });
      if (gen === GEN) { detail = Object.assign(sp, { nfft, span }); specDrawn = ""; }
    } catch (e) { /* keep the overview */ }
    finally { detailBusy = false; }
  }, 250);
}
function specTick() {   // redraw when the visible range or size changed
  if (state.mode !== "spec") { if (specCv.style.display !== "none") drawSpec(); return; }
  const fl = gd._fullLayout; if (!fl || !fl.xaxis) return;
  const xr = dragRange ? dragRange.x : fl.xaxis.range, yr = dragRange ? dragRange.y : fl.yaxis.range;
  const key = [xr[0], xr[1], yr[0], yr[1], fl.xaxis._length, fl.yaxis._length, OVERVIEW.key, detail && detail.t0, lutKey].join();
  if (key === specDrawn) return;
  specDrawn = key; drawSpec(xr, yr);
  if (!dragRange) requestDetail();
}
// while panning or zooming, Plotly reports the moving range here (its layout is only updated at the end)
gd.on("plotly_relayouting", ev => {
  const fl = gd._fullLayout; if (!fl || !fl.xaxis) return;
  const x = [ev["xaxis.range[0]"] ?? fl.xaxis.range[0], ev["xaxis.range[1]"] ?? fl.xaxis.range[1]];
  const y = [ev["yaxis.range[0]"] ?? fl.yaxis.range[0], ev["yaxis.range[1]"] ?? fl.yaxis.range[1]];
  dragRange = { x, y };
});
gd.on("plotly_relayout", () => { dragRange = null; });
function setMode(m) {
  state.mode = m; saveOpts();
  const xr = gd._fullLayout.xaxis.range.slice(), yr = yRangeFor(m);
  syncing = true; curIdx = -2;
  Plotly.react(gd, traces(), withTicks(layoutFor(xr, yr), xr)).then(() => { syncing = false; specDrawn = ""; });
  if (m === "spec") ensureOverview(); else specMessage("");
}
document.getElementById("pv-mode").onchange = e => setMode(e.target.value);
document.getElementById("pv-spec-curve").onchange = e => { state.specCurve = e.target.checked; saveOpts(); if (state.mode === "spec") redrawGrid(); };
document.getElementById("pv-spec-range").onchange = () => { saveOpts(); specDrawn = ""; };
document.getElementById("pv-spec-detail").onchange = () => { saveOpts(); detail = null; specDrawn = ""; };
if (state.mode === "spec") ensureOverview();

function redrawGrid() {
  const xr = gd._fullLayout.xaxis.range.slice(), yr = gd._fullLayout.yaxis.range.slice();
  syncing = true;
  Plotly.react(gd, traces(), withTicks(layoutFor(xr, yr), xr)).then(() => { syncing = false; });
}
document.getElementById("pv-tuning").onchange = e => { state.tuning = e.target.value; redrawGrid(); };
document.getElementById("pv-script").onchange = e => { state.script = e.target.value; redrawGrid(); };
document.getElementById("pv-lines").onchange = e => { state.lines = e.target.value; saveOpts(); redrawGrid(); };
document.getElementById("pv-raxis").onchange = e => { state.raxis = e.target.value; saveOpts(); redrawGrid(); };
document.getElementById("pv-west-now").onchange = e => { state.westNow = e.target.checked; saveOpts(); };
document.getElementById("pv-opts-btn").onclick = () => {
  const box = document.getElementById("pv-opts");
  box.hidden = !box.hidden; document.getElementById("pv-opts-btn").classList.toggle("on", !box.hidden);
};
document.getElementById("pv-unc-on").onchange = e => { state.uncOn = e.target.checked; saveOpts(); Plotly.restyle(gd, { visible: state.uncOn && YU.length > 0 && curveShown() }, [3]); };
document.getElementById("pv-follow").onchange = e => { state.follow = e.target.checked; };

function setWindow(w, around) {
  state.win = w;
  document.querySelectorAll("#curve-view button[data-w]").forEach(b => b.classList.toggle("on", +b.dataset.w === w));
  const xr = w ? [Math.max(D.t0, around - 0.1 * w), 0] : [D.t0, tEnd];
  if (w) xr[1] = xr[0] + w;
  syncing = true;
  Plotly.relayout(gd, Object.assign({ "xaxis.range": xr }, timeTicks(xr))).then(() => { syncing = false; });
}
document.querySelectorAll("#curve-view button[data-w]").forEach(b => b.onclick = () => setWindow(+b.dataset.w, audio.currentTime || startAt));
document.querySelectorAll("#curve-view button[data-w]").forEach(b => b.classList.toggle("on", +b.dataset.w === state.win));

// click to seek (ignore drags)
// Tap or click the plot to jump there. The release is watched on the whole page: while panning, Plotly
// covers the page with its own layer, so a mouse release never reaches the plot. A tap = little movement, short press.
let down = null;
gd.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), touch: e.pointerType !== "mouse" }; }, true);
if (window.__pvTapUp) window.removeEventListener("pointerup", window.__pvTapUp, true);
window.__pvTapUp = e => {
  if (!down) return;
  const d = down; down = null;
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > (d.touch ? 12 : 6) || performance.now() - d.t > 400) return;
  const xa = gd._fullLayout.xaxis, ya = gd._fullLayout.yaxis, r = gd.getBoundingClientRect();
  const px = d.x - r.left - xa._offset, py = d.y - r.top - ya._offset;
  if (px < 0 || px > xa._length || py < 0 || py > ya._length) return;
  audio.currentTime = Math.max(0, xa.p2l(px));
};
window.addEventListener("pointerup", window.__pvTapUp, true);
if (!window.__pvKeys) { window.__pvKeys = true; document.addEventListener("keydown", e => {
  const audio = document.getElementById("pv-audio");
  if (e.code === "Space" && e.target.tagName !== "INPUT" && e.target.tagName !== "SELECT") {
    e.preventDefault(); audio.paused ? audio.play() : audio.pause();
  }
}); }

// note lane: controls, current-note highlight, and the up/down handle
const handle = document.getElementById("pv-lane-handle"), curNote = document.getElementById("pv-curnote");
function redrawLane() { curIdx = -2; syncing = true; Plotly.react(gd, traces(), gd.layout).then(() => { syncing = false; }); }
const detailGrp = document.getElementById("pv-detail-grp");
detailGrp.hidden = !state.notesOn;
document.getElementById("pv-notes-on").onchange = e => { state.notesOn = e.target.checked; detailGrp.hidden = !state.notesOn; saveOpts(); redrawLane(); };
document.getElementById("pv-detail").oninput = e => { state.detail = +e.target.value; computeNotes(); redrawLane(); };
const tuningSel = document.getElementById("pv-tuning"), scriptSel = document.getElementById("pv-script");
const oldTuning = tuningSel.onchange, oldScript = scriptSel.onchange;
tuningSel.onchange = e => { state.tuning = e.target.value; computeNotes(); oldTuning(e); };
scriptSel.onchange = e => { state.script = e.target.value; curIdx = -2; oldScript(e); };
function lastStarted(t) {
  let lo = 0, hi = R.notes.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (R.notes[m].t0 <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}
function updateLane(t) {
  const fl = gd._fullLayout; if (!fl || !fl.xaxis) return;
  const xa = fl.xaxis, ya = fl.yaxis, span = xa.range[1] - xa.range[0];
  const vis = span <= 150;                       // too crowded to read beyond ~2.5 min
  if (vis !== laneVisible && !syncing) { laneVisible = vis; redrawLane(); return; }
  handle.hidden = !state.notesOn;
  handle.style.left = (xa._offset + xa._length - 26) + "px";
  handle.style.top = (ya._offset + (1 - lanePos) * ya._length - 13) + "px";
  if (!state.notesOn || !laneVisible || syncing) { curNote.style.display = "none"; return; }
  const pps = xa._length / span;
  if (Math.abs(pps - laneSpanKey) / laneSpanKey > 0.02) { redrawLane(); return; }
  const i = lastStarted(t), cur = i >= 0 && t < R.notes[i].t1 + 0.05 ? i : -1;
  if (cur !== curIdx) { curIdx = cur; if (cur >= 0) curNote.textContent = noteName(R.notes[cur].k); }
  // The current note is an HTML label over the plot (not a Plotly trace): moving it costs nothing,
  // while a Plotly restyle redraws the whole plot and made the playhead stutter.
  if (cur < 0) { curNote.style.display = "none"; return; }
  const n = R.notes[cur], c = (n.t0 + n.t1) / 2, j = laneShown.x.indexOf(c), row = j >= 0 ? laneShown.row[j] : 0;
  const px = xa._offset + xa.l2p(c);
  if (px < xa._offset || px > xa._offset + xa._length) { curNote.style.display = "none"; return; }
  curNote.style.display = "block";
  curNote.style.left = px + "px";
  curNote.style.top = (ya._offset + (1 - (lanePos - row * ROW_GAP)) * ya._length) + "px";
}
// drag the handle: the note row moves up or down only, so it stays in time with the curve
(() => {
  let dragging = false, pending = false;
  handle.onpointerdown = e => { dragging = true; handle.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); };
  handle.onpointermove = e => {
    if (!dragging) return;
    const ya = gd._fullLayout.yaxis, r = gd.getBoundingClientRect();
    lanePos = Math.min(0.98, Math.max(0.02 + ROW_GAP, 1 - (e.clientY - r.top - ya._offset) / ya._length));
    if (pending) return; pending = true;
    requestAnimationFrame(() => { pending = false; curIdx = -2;
      Plotly.restyle(gd, { y: [laneY()] }, [2]); });
  };
  handle.onpointerup = () => { dragging = false; };
})();

// A-B loop and quick speed. A and B are kept in the ORIGINAL recording's time (window.__pvLoop), so the
// loop carries over when you switch between the original and a shifted/slowed version (D.tmap: offset, ratio).
const tm = D.tmap || { offset: 0, ratio: 1 };
const toLocal = t => (t - tm.offset) * tm.ratio, toOrig = t => t / tm.ratio + tm.offset;
const LP = window.__pvLoop || (window.__pvLoop = { a: null, b: null });
let looping = false;
const band = document.getElementById("pv-band"), markA = document.getElementById("pv-mA"), markB = document.getElementById("pv-mB"), loopBtn = document.getElementById("pv-loop"), loopInfo = document.getElementById("pv-loopinfo");
function loopAB() {   // [a, b] in this audio's time, or nulls
  const dur = Number.isFinite(audio.duration) ? audio.duration : Infinity;
  const a = LP.a == null ? null : Math.min(dur, Math.max(0, toLocal(LP.a)));
  const b = LP.b == null ? null : Math.min(dur, Math.max(0, toLocal(LP.b)));
  return [a, b];
}
function setLooping(on) { looping = on; loopBtn.classList.toggle("on", on); loopBtn.textContent = on ? "Loop ⏸" : "Loop ▶"; }
function refreshLoopUi() {
  const [a, b] = loopAB();
  loopBtn.disabled = a == null || b == null || b - a < 0.05;
  if (loopBtn.disabled && looping) setLooping(false);
  loopInfo.textContent = a == null && b == null ? "" : `A ${a == null ? "–" : fmtTime(a)} · B ${b == null ? "–" : fmtTime(b)}`
    + (a != null && b != null && b - a < 0.05 ? " · B must be after A" : "");
}
// A and B each go exactly where the line is; nothing else moves
document.getElementById("pv-a").onclick = () => { LP.a = toOrig(audio.currentTime); refreshLoopUi(); };
document.getElementById("pv-b").onclick = () => { LP.b = toOrig(audio.currentTime); refreshLoopUi(); };
document.getElementById("pv-clear").onclick = () => { LP.a = LP.b = null; setLooping(false); refreshLoopUi(); };
loopBtn.onclick = () => {
  const [a, b] = loopAB(); if (a == null || b == null || b - a < 0.05) return;
  if (looping) { setLooping(false); audio.pause(); return; }
  setLooping(true);
  if (audio.currentTime < a || audio.currentTime >= b) audio.currentTime = a;
  audio.play();
};
audio.onpause = () => { if (looping && !audio.seeking) setLooping(false); };
const speedSel = document.getElementById("pv-speed");
const applySpeed = () => { const r = +speedSel.value || 1;
  audio.preservesPitch = audio.mozPreservesPitch = audio.webkitPreservesPitch = true;   // slow down, keep the pitch
  audio.defaultPlaybackRate = r; audio.playbackRate = r; };
speedSel.onchange = applySpeed;
// Options: A-B loop buttons and the speed control can be switched off (speed then goes back to 100%)
const loopOn = document.getElementById("pv-loop-on"), speedOn = document.getElementById("pv-speed-on"),
      loopGrp = document.getElementById("pv-loop-grp"), speedGrp = document.getElementById("pv-speed-grp");
function applyBar() {
  loopGrp.hidden = loopInfo.hidden = !loopOn.checked;
  if (!loopOn.checked && looping) setLooping(false);
  speedGrp.hidden = !speedOn.checked;
  if (!speedOn.checked) speedSel.value = "1";
  applySpeed();
}
loopOn.onchange = speedOn.onchange = () => { saveOpts(); applyBar(); };
applyBar();
audio.onloadedmetadata = () => { applySpeed(); refreshLoopUi(); };
setLooping(false); refreshLoopUi();
function updateLoop(t, xa, ya) {
  if (!loopOn.checked) { band.style.display = markA.style.display = markB.style.display = "none"; return; }
  const [a, b] = loopAB();
  if (looping && t >= b) audio.currentTime = a;
  const L = xa._offset, Rr = xa._offset + xa._length, xp = v => v == null ? null : xa._offset + xa.l2p(v);
  const xA = xp(a), xB = xp(b);
  for (const [el, x] of [[markA, xA], [markB, xB]]) {     // the A and B tags, each a line with its letter
    if (x == null || x < L || x > Rr) { el.style.display = "none"; continue; }
    el.style.display = "block"; el.style.left = x + "px"; el.style.top = ya._offset + "px"; el.style.height = ya._length + "px";
  }
  const lo = xA == null ? null : Math.max(L, xA), hi = xB == null ? null : Math.min(Rr, xB);
  if (lo == null || hi == null || hi <= lo) { band.style.display = "none"; return; }
  band.style.display = "block"; band.style.left = lo + "px"; band.style.width = (hi - lo) + "px";
  band.style.top = ya._offset + "px"; band.style.height = ya._length + "px";
}

// playhead
let lastFollow = 0;
function tick() {
  const t = audio.currentTime, fl = gd._fullLayout;
  if (fl && fl.xaxis) {
    const xa = fl.xaxis, ya = fl.yaxis;
    const px = xa._offset + xa.l2p(t);
    const visible = px >= xa._offset && px <= xa._offset + xa._length;
    head.style.display = visible ? "block" : "none";
    head.style.left = (px - 1) + "px"; head.style.top = ya._offset + "px"; head.style.height = ya._length + "px";
    const xr = xa.range, w = xr[1] - xr[0];
    if (state.follow && !audio.paused && !syncing && (t > xr[1] - 0.05 * w || t < xr[0]) && performance.now() - lastFollow > 150) {
      lastFollow = performance.now();
      const nr = [t - 0.05 * w, t + 0.95 * w];
      syncing = true;
      Plotly.relayout(gd, Object.assign({ "xaxis.range": nr }, timeTicks(nr))).then(() => { syncing = false; });
    }
    const i = Math.round((t - D.t0) / D.hop);
    const c = (i >= 0 && i < N) ? Y[i] : null;
    document.getElementById("pv-now").textContent = fmtTime(t) + (c === null ? "" : "   " + nearest(c) + (state.westNow ? "  ·  " + western(hzOf(c), true) : ""));
    updateLane(t);
    updateLoop(t, xa, ya);
    specTick();
  }
  if (gen === GEN) requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

}
