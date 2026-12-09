# Browser tool: feasibility test (2026-12-09)

Goal (user): one HTML page. Upload an MP3, find Sa, pitch-shift, see the pitch curve; every CLI option becomes a control.
Must open on Android phones; iOS later.

## Verdict

Feasible fully in the browser, with no server. The two heavy pieces of the CLI already exist as WebAssembly builds
of the same C++ code, and they give the same answers as the Python CLI:

- **Essentia** (Sa detection `TonicIndianArtMusic`, pitch curve `PredominantPitchMelodia`): `essentia.js` 0.1.3.
- **Rubber Band R3** (pitch shift): `rubberband-wasm` 3.3.0 (Rubber Band 3.3, includes the R3 "finer" engine).

Open risks: speed and memory on a real phone with a full-length (10-15 min) file. Needs one run on the user's phone.

## Measurements

Cloud test machine: 4 vCPU Xeon 2.3 GHz. Audio: Nat Bhairav (Chaurasia), MP3, 6:27, stereo.

| Step (whole file) | Python CLI (native) | Browser (Chrome, WASM, in a Web Worker) | Same result as CLI? |
|---|---|---|---|
| MP3 decode | - | 1.3 s (browser's own decoder) | - |
| Sa, Essentia TonicIndianArtMusic | 2.3 s | 7.5 s | yes: 138.01 Hz = C#3 -7c in both |
| Pitch curve, EqualLoudness + Melodia (CLI settings, voicingTolerance 1.4) | 5.1 s | 13.7 s (+2.6 s EqualLoudness in Node) | yes: bit-identical (38,709 frames, 100 % voicing agreement, 0.000 cents difference) |
| Pitch shift, Rubber Band R3, stereo, -1 semitone | 32.9 s | 48.4 s | yes: outputs match at 62 dB SNR (same algorithm, float rounding only) |
| Pitch shift, Rubber Band R2 (faster engine) | - | 22 s (Node) | not compared |
| Peak JS memory, whole test | - | 435 MB | - |

- The page also runs embedded in another page (WASM and a blob Web Worker both allowed there), so it can be opened on a phone
  without any hosting.
- Chrome's CPU throttling does not slow Web Workers, so phone speed could not be simulated here.
  Estimate for a 13-min file on a mid-range Android phone (1.5-3x slower per core than this machine):
  Sa + curve 45 s - 2 min, R3 shift 3-5 min. A flagship phone should be close to the numbers above x2.
- `essentia.js` on npm is a 2021 build without WASM SIMD; Melodia is ~2.7x slower than native. Rebuilding Essentia with
  `-O3 -msimd128` could recover part of that (later, only if speed is a problem).

### Phone test 1 (user, 2026-12-09)

Android 10 phone, 8 cores, 8 GB, inside an Android app (WebView, Chrome 158). File: Raag Durga (Nityanand Haldipur),
M4A, 20.3 MB, 20:54 stereo 48 kHz. Pitch shift not run.

| Step | Phone | s per audio minute: phone / cloud Chrome |
|---|---|---|
| Decode M4A | 4.9 s | - |
| Mono 44.1 kHz resample | 1.0 s | - |
| Sa (Tonic) | 29.7 s, 155.84 Hz = D#3 +3c | 1.42 / 1.16 |
| Melodia curve | 54.6 s (86 % frames voiced) | 2.61 / 2.12 |
| JS heap | 254 MB | - |

The phone is only ~1.2x slower than the cloud machine. A 21-min file gets Sa + curve in ~1.5 min; R3 shift
projected ~3 min. No crash on a 21-min file. M4A decodes fine.

### Phone test 2 (user, 2026-12-09): full run including shift

Same phone. File: Raag Kedar (Pannalal Ghosh), M4A, 36.6 MB, **38:14**, stereo 48 kHz.

| Step | Phone | s per audio minute |
|---|---|---|
| Decode | 14.7 s | - |
| Sa (Tonic) | 81.3 s, 161.34 Hz = E3 -37c | 2.1 |
| Melodia curve | 198 s | 5.2 |
| R3 shift, stereo, whole file | 570 s (9.5 min) | 14.9 (cloud Chrome: 10.5) |
| JS heap at end | 2,790 MB | - |

Works end to end on a 38-min file with no crash. Memory is the issue: 2.8 GB with the first test page (float output,
copied WAV). Page v2 writes 16-bit output straight from the worker (cloud, 19-min file: 624 MB peak, shift 203 s).
Real tool must also stream: shift in chunks to a file or MP3 encoder, not hold whole buffers.

## What the browser version has to re-implement

| CLI piece | Browser |
|---|---|
| Essentia Tonic + Melodia | essentia.js (same code) |
| Rubber Band R3, formants option | rubberband-wasm (same code) |
| MP3/WAV/FLAC/OGG reading | `decodeAudioData` (built into the browser; M4A/AAC also works on Android Chrome) |
| `sa.py` spectral method + refinement, `segments.py` voting/timeline/trim, `swar.py` labels, JI/ET grid, octave folding, curve cleanup | **port ~600 lines of numpy to JS**, or run the Python itself via Pyodide (option B) |
| `pitch_view.html` (Plotly, synced audio) | reuse almost as is |
| RMVPE / CREPE / FCPE trackers, `--device` | not in the browser (models of 20-350 MB; onnxruntime-web possible later, too heavy for phones) |
| `-o`, `--csv`, `--embed-audio` | download buttons (WAV; MP3 export would need an encoder such as lamejs) |

## Architecture options

| | A. All JavaScript (recommended) | B. Pyodide (Python in the browser) | C. Python server serving the page |
|---|---|---|---|
| How | essentia.js + rubberband-wasm + JS port of our logic | swaralab's own Python runs in the browser (numpy/scipy via Pyodide); Essentia and Rubber Band through JS | FastAPI on the PC (phone on same Wi-Fi) or a hosted server |
| One codebase with CLI? | no: JS port, kept in step by golden-output tests from the CLI | mostly yes | yes, exactly |
| First load on phone | ~3 MB, works offline after | ~25-30 MB download (numpy+scipy), 5-15 s start-up, more memory | page only; audio uploaded (6-30 MB) |
| Speed | as measured | same heavy parts + Python overhead | native; GPU trackers (RMVPE) possible |
| Needs | static file / artifact / any static host | same, CDN for Pyodide | PC running, or paid hosting |
| Tested here | yes | no (Pyodide CDN blocked from this container) | not needed (it is the CLI) |

A keeps the phone self-contained and private and is the only option measured end to end.
B is worth a short spike if keeping one codebase matters more than load time.

## Mobile notes

- **Android Chrome:** WASM, Web Workers, `decodeAudioData` MP3 all supported. Main risk is memory: a 13-min stereo file is
  ~300 MB once decoded, and the test peaked at 435 MB for 6.5 min. Plan: mono 44.1 kHz copy for analysis only,
  shift in chunks, release buffers early, 16-bit output.
- **iOS Safari:** same code; not a different backend. Differences: tighter per-tab memory (long files can crash the tab,
  e.g. WebKit bug 227636 on `decodeAudioData`), downloads go through the share sheet, audio needs a tap to start.
  Test once Android works.

## Licensing

- essentia.js: AGPL-3.0. rubberband-wasm / Rubber Band: GPL-2.0-or-later. Project: GPL-3.0-or-later.
- Combined page = AGPL-3.0 (already accepted for Essentia in the CLI). If hosted publicly, the page must link its source
  (our repo, plus the upstream essentia.js and rubberband-wasm sources for the WASM binaries). The repo was private at that time,
  so public hosting would mean opening the repo (or publishing the page's source) first.
- Signalsmith Stretch has an MIT JS build (`signalsmith-stretch` 1.3.2) as a fallback engine; T-016 (5-12 cents sharp via
  python-stretch) would need re-testing on the JS build.

## Files here

- `page.html`, `worker.js`, `build.sh`: the single-file test page (`./build.sh` writes `swaralab-browser-test.html`).
- `node_essentia.js`, `node_rubberband.js`: Node timing runs on raw float32 audio (`ffmpeg -ac 1 -ar 44100 -f f32le`).
- `compare_with_python.py`: compares the browser outputs with the Python CLI. `run_headless.js`: drives the page in Chromium.
