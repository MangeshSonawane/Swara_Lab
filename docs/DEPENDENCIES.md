# Dependency & licence register

Every third-party component is listed here before it is added. The project licence is GPL-3.0-or-later.

| Component | Used for | Licence | Status / notes |
|---|---|---|---|
| numpy | Arrays | BSD-3-Clause | In use |
| soundfile (libsndfile) | Audio file read/write | BSD-3 / LGPL-2.1 | In use |
| pylibrb (Python binding of Rubber Band Library) | Pitch shifting, default engine | GPLv2 (licence file); Rubber Band itself is GPL-2.0-or-later | In use. **Verify before public release:** pylibrb's licence file is GPLv2 with no "or later" stated. GPLv2-only code can't be combined with GPL-3.0. Options: confirm "or later" with the author, use Rubber Band directly, or license the project GPL-2.0-or-later. |
| python-stretch (Signalsmith Stretch wrapper) | Alternative engine, for comparison | MIT | Optional. In tests it was off by 5–12 cents on pure tones with the default preset (see the log, 2026-12-08). |
| scipy | Resampling, filtering (Sa detection) | BSD-3-Clause | In use |
| essentia | Sa detection: TonicIndianArtMusic, used as a cross-check | AGPL-3.0 | **Optional** extra `[tonic]`. If it ships inside the app, the app must be AGPL-3.0. The numpy-only spectral method works without it. |
| plotly | Pitch curve HTML view (plotly.js inlined in the page) | MIT | Optional extra `[pitch]` |
| essentia (PredominantPitchMelodia) | Default pitch tracker for `swaralab pitch` | AGPL-3.0 | Optional extra `[pitch]`; same AGPL caveat as above |
| rmvpe-onnx | RMVPE pitch tracker (ONNX Runtime) | MIT (package); model from RVC project, MIT | Optional extra `[trackers]`; downloads ~350 MB model on first use |
| torchcrepe | CREPE pitch tracker | MIT | Optional extra `[trackers]`; pulls in PyTorch |
| torchfcpe | FCPE pitch tracker (weights bundled) | MIT | Optional extra `[trackers]`; pulls in PyTorch |
| FFmpeg (command-line program, called as a subprocess) | `clean`: click removal (`adeclick` filter); reading m4a/aac | LGPL-2.1+ (GPL if built with GPL parts) | Optional system program, not bundled. Without it, `clean` skips click removal |
| pytest, jupyterlab, librosa, matplotlib | Development only | MIT / BSD / ISC / PSF-based | Not shipped |

## Candidates for later phases

| Component | Purpose | Licence | Notes |
|---|---|---|---|
| Flet | Windows + Android app UI in Python | Apache-2.0 | Phase 3 |
| compIAM (MTG) | Indian-art-music analysis tools, datasets | AGPL-3.0 | Research use on desktop |
