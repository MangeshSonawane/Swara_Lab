# Swara Lab — Project Log

A long-term record of goals, decisions, working methods, tasks and progress.
Newest log entries go at the top of the Log section. Decisions are never deleted:
when one changes, mark it **Superseded** and link the decision that replaced it.

---

## 1. Project overview

| Item | Value |
|---|---|
| Purpose | A suite of tools for an Indian classical music practice project, which will grow over time |
| Platforms | Windows (desktop) and Android |
| Distribution | Free, open source, no sale or licence fee |
| Name | **Swara Lab** (working name, D-011) |
| Repository | https://github.com/MangeshSonawane/Swara_Lab |
| Dev environment | WSL2 Ubuntu 24.04, Python venv, Jupyter |
| First feature | Convert a recording from one tonic (Sa) to another while keeping the tempo |

### First feature: tonic conversion — requirements

- **Source material (phase 1):** a single melodic lead (vocal, flute, violin or sitar). There may also be a background harmonium, tanpura, tabla, or a second flute shadowing the lead. No dense ensembles yet.
- **Tonic range:** C# to E only, so the largest shift is ±3 semitones (C#↔E). Shifts in cents must also be possible, to handle Sa values that sit between equal-tempered notes.
- **Main use case:** converting pieces to **D#** and **E** to match the user's flutes, for practice.
- **Quality bar:** meend, gamaka and andolan must survive without warbling. Voices must not sound chipmunk-like or boomy (formant preservation). Sa must land within a few cents of the target.

---

## 2. Working methodology

1. **Reuse before building.** Use an existing open-source package wherever one exists. Write our own code only for glue code, UI, and gaps nothing else covers.
2. **Open source first** (see D-001). A proprietary tool is acceptable only if it far outclasses every open alternative, or if no open alternative exists. Any such exception is recorded as a decision.
3. **Research before code.** Each new capability starts with a short Python spike. The spike compares candidate libraries on real clips and records the results in `/research`. The winner is then implemented in the `swaralab` library.
4. **Test at real-world size.** Tests include full-length recordings (15+ min, stereo, MP3), not just short clips.
5. **Measure, then listen.** Quality is judged two ways:
   - objectively: pitch tracking of the output, to check Sa accuracy in cents, plus a check that duration is unchanged;
   - by ear: a blind A/B listening test on a fixed clip set.
6. **One shared core.** All processing lives in the `swaralab` Python library (`src/swaralab`). The CLI, the notebooks and the future app all call it. UI code holds no DSP. C++ only via existing bindings, or where Python is too slow (D-009).
7. **Small, logged steps.** Every working session ends with a log entry: what was done, what was decided, and what comes next.
8. **Test audio.** Use only the user's own recordings or openly licensed clips. Never commit commercial recordings. Large audio files go through Git LFS.
9. **Push only with approval (from 2026-12-08).** Commits are made freely in the local clone, but pushed to GitHub only after the user's explicit go-ahead. This keeps remote history free of reverts while features are still being decided. The project log is still updated as work happens, and each entry says whether it has been pushed.
10. **Feature branches (from 2026-12-08).** Every new feature or fix is built on its own branch from `main`, named `feature/<short-name>` or `fix/<short-name>`. It is merged into `main` only after its tests pass, it has been checked on real-size input, **and the user confirms the merge**. Pushing the branch itself also needs the user's go-ahead (rule 9). Merges use `--no-ff`, so each feature stays visible as a unit in the history. Documentation-only log updates the user asks for may go straight to `main`.
11. **Licence hygiene.** Every dependency is listed in `docs/DEPENDENCIES.md` with its licence. A dependency must be compatible with the project licence before it is added.

---

## 3. Decisions register

| ID | Date | Decision | Status | Rationale |
|---|---|---|---|---|
| D-001 | 2026-12-08 | Project is open source and released free of charge. Proprietary tools only by recorded exception. | Accepted | User's stated goal |
| D-002 | 2026-12-08 | Project licence: **GPL-3.0-or-later**. If Essentia is linked into a shipped build, re-evaluate whether the licence must become AGPL-3.0. | Proposed | Lets us use GPL libraries such as Rubber Band, and probably Essentia, free of charge. Matches the free-release goal. GPL apps are allowed on Google Play and on Windows. |
| D-003 | 2026-12-08 | Pitch-shift engine candidates: **Signalsmith Stretch** (MIT) and **Rubber Band R3** (GPL). Benchmarks for comparison: SoundTouch (LGPL) and librosa. The winner is chosen by the research spike (T-004). | Accepted | Both main candidates are high quality and open source. With D-002, Rubber Band's licence is no longer a barrier. |
| D-004 | 2026-12-08 | Languages: **C++** for the DSP core, **Python** for research and prototyping. | Superseded by D-009 | User is fluent in both, and the main libraries are C++ with Python bindings |
| D-005 | 2026-12-08 | UI framework: **Flutter (Dart)** calling the C++ core via FFI. Fallback: Qt 6 (C++ only, LGPL/GPL), if Flutter↔C++ integration proves painful. | Superseded by D-009 (kept as the fallback) | Gives one UI codebase for Windows and Android, has a mature audio plugin ecosystem, and the user wants to learn a new language |
| D-009 | 2026-12-08 | **Python-first.** Python for research, the processing core and the app UI, using **Flet**, a Python UI framework that renders with Flutter and packages for Windows and Android. C++ is used only through existing compiled bindings (e.g. python-stretch), or written by us only where Python is too slow. The **go/no-go gate is T-014**: an Android smoke test. If it fails, fall back to D-005 (Flutter + C++ core); the Python research still carries over. | Proposed — awaiting user OK | Matches the user's strength. The Indian-art-music research ecosystem (CompMusic/MTG: compIAM, Essentia, mirdata) is Python. One language from research notebook to shipped app. Main risk: native (C/C++) packages on Android. |
| D-011 | 2026-12-08 | Working name **Swara Lab** (repo `Swara_Lab`, Python package `swaralab`). No conflicting app or project found; similar names exist (Swara AI, Pocket Swara). | Accepted | User's choice; can change later |
| D-012 | 2026-12-08 | **Phasing: library + CLI first, app second.** All features go into the `swaralab` Python library with a command-line front end. The Windows/Android app (Flet) is a thin UI over the same library, so no prototype work is thrown away. | Accepted | User wants a working prototype fast; a dedicated Android app isn't needed on day one |
| D-013 | 2026-12-08 | Default prototype engine: **Rubber Band R3 (finer)** via `pylibrb`, with formant preservation as an option. Signalsmith stays selectable for comparison. Final choice still comes from the research spike (T-005/T-006). | Accepted (provisional) | First accuracy test: Rubber Band landed within 0.0 cents of target, with length preserved. Signalsmith via python-stretch 0.3.1 was off by 5–12 cents on steady tones with the default preset, and the wrapper has no formant control. |
| D-014 | 2026-12-08 | **Sa detection = two methods + cross-check.** (a) Essentia TonicIndianArtMusic (optional, AGPL); (b) numpy-only harmonic-sum "spectral" method. Both are refined to ~1 cent on the long-term average spectrum. If they disagree on the note, `shift` refuses to guess and asks for `--from`. Octave is ignored (conversion folds octaves). | Accepted | Synthetic tests: Essentia once mistook low Pa for Sa; spectral was right. Spectral is untested on real recordings and could share blind spots with the synthetic signals I designed. A cross-check plus refusing to guess avoids silently converting to the wrong key. The spectral method also keeps an AGPL-free, Android-friendly path open. |
| D-015 | 2026-12-08 | **Sa detection by segment voting** (default for `sa` and auto `--from`). 30 s segments (hop 15 s); segments with a steady pitch (steadiness ≥ 5) vote for a note; the winner is refined on the agreeing segments only; Essentia cross-checks on the same audio. A second Sa holding ≥ 25 % of the steady weight is flagged "mixed", and `shift` refuses. Manual `--start/--end` restrict the analysis. Extends D-014. | Accepted | Handles announcements, applause and tuning anywhere in a file without a TensorFlow speech classifier. Gives a vote-based confidence and a timeline. Catches files with two pieces in different keys. Steadiness threshold calibrated on synthetic signals only: speech ≤ 3.6, music ≥ 12.8. |
| D-016 | 2026-12-08 | **`--trim` cuts only the start and end**, to where steady Sa first and last appears (±1 s margin, 0.3 s fades). Talk in the middle is reported, never cut. `--start/--end` override the automatic boundaries. | Accepted | Cutting inside a performance risks damaging the music. Erring on the side of keeping a second of talk rather than losing the first phrase. |
| D-017 | 2026-12-08 | **Pitch curve: Melodia is the default tracker** (Essentia PredominantPitchMelodia, 10 ms hop). RMVPE, CREPE, FCPE and pYIN stay selectable with `--tracker`. Stem separation is out of scope for now (single source). | Accepted (provisional) | Only tracker that held the flute line on a real full performance (Nat Bhairav, flute + santoor + tabla). RMVPE is untested: its model host is unreachable from the cloud sandbox; re-test on the user's GPU machine (T-031). |
| D-018 | 2026-12-08 | **Swar axis = cents above Sa**, gridlines at just-intonation positions by default (switch to equal tempered). Roman sargam by default (lower case = komal and shuddh Ma; dot above taar, two for ati-taar; dot below mandra, two for ati-mandra); Devanagari optional. Raga swaras inferred from where the melody holds notes (within 25 c, at least 3.5 % of voiced time), or given with `--swaras`/a raga name. | Accepted | User's choices (2026-12-08). Inference needs no raga identification. |
| D-019 | 2026-12-08 | **Madhya Sa octave is placed to fit the melody** (the octave that holds most of it, from Ni below Sa), unless `--sa` gives an octave or `--sa-octave` is set. | Proposed — awaiting user OK | The user said E3 for their E bansuri, but Sa detection ignores octave, and on Nat Bhairav a fixed octave 3 put the whole flute line in taar saptak. |
| D-010 | 2026-12-08 | Run heavy research tools (deep-learning pitch/tonic models, full Essentia, compIAM) on desktop only. The Android app ships only lightweight processing. | Proposed | These tools rely on TensorFlow/PyTorch/numba builds that are impractical on phones |
| D-006 | 2026-12-08 | Phase 1 takes the source Sa from the user (manual entry or tap-tune), with an automatic estimate shown as a hint. Full automatic tonic detection (e.g. Essentia TonicIndianArtMusic) comes in a later phase. | Accepted | Gets a working tool sooner. Detection licensing and accuracy can be evaluated separately. |
| D-007 | 2026-12-08 | Repo layout: a monorepo with `/core` (C++, CMake), `/app` (Flutter), `/research` (Python), `/docs`, and `.github/workflows` (CI builds for Windows and Android). | Accepted | Keeps everything versioned together |
| D-008 | 2026-12-08 | Formant preservation is a user-selectable option, on by default for vocals. The research spike checks whether it also helps violin, sitar and flute. | Accepted | Even within ±3 semitones, formant shift is audible on voice. Its effect on instruments is unknown. |

---

## 4. Task list

Status key: ☐ to do · ◐ in progress · ☑ done · ✕ dropped · 📌 pinned (do next / scheduled)

### Phase 0: Setup
- ☑ T-001 Preliminary analysis: libraries, frameworks, licensing
- ☑ T-002 Capture requirements and initial decisions (this log)
- ☑ T-003 Repo skeleton pushed to GitHub (main)
- ☑ T-015 Choose the project name (Swara Lab)

### Phase 1: Working prototype (CLI on WSL2)  ← current
- ☑ T-020 `swaralab shift` command: Sa as a note, Hz or note±cents; octave folding; engine choice; formant option
- ☑ T-021 Automated tests: pitch accuracy within 5 cents, duration unchanged
- 📌 T-022 **PINNED, scheduled 2026-12-09:** user does a full listening test of `swaralab shift` on their own recordings. Check Sa against flute/tanpura, naturalness of meend/andolan, tabla/harmonium, and `--formants` on vocals. (WSL2 setup and first real file already working.)
- ☐ T-023 MP3/M4A input: confirm libsndfile MP3 support; add an ffmpeg fallback for M4A/AAC
- ☑ T-024 `swaralab sa`: estimate source Sa automatically; `--from` optional in `shift` (v0.1.0)
- ☑ T-026 Segment voting, timeline, `--start/--end`, `--trim` (v0.2.0) — pushed to `main` 2026-12-08
- ◐ T-025 Validate Sa detection on real recordings: user's files (with T-022) and, if obtainable, the CompMusic Indian Art Music Tonic dataset annotations. Results table in the log; 1 real recording so far.
- ☐ T-027 Essentia mistakes low Pa (or another note) for Sa on some longer synthetic pieces even with no speech: 2 of 5 in a 2026-12-08 test (2-5 min, with and without drone). The cross-check caught both (refusal, not a wrong key). Check whether this happens on real recordings before acting.
- ☐ T-028 Speech-only file (no music): every segment is unsteady, so `analyse` falls back to a whole-file estimate. With Essentia the methods disagree and `shift` refuses, but the timeline labels the speech "Sa …"; without Essentia, `shift` would convert using a meaningless Sa. Should report "no steady pitch" and refuse instead. Needs user OK (behaviour change).
- ☐ T-029 Segment voting can pick Pa as Sa (real recording: Nat Bhairav, flute + santoor), and the "two pieces / mixed Sa" warning then fires on Sa vs Pa of one piece. Possible fix, not built (user: keep it simple for now): when the top candidates are a 4th/5th apart, choose the one under which the melody's note histogram fits a plausible scale, and don't call Sa/Pa "mixed". Revisit if more real recordings show it.

- ☑ T-030 Pitch curve view (`swaralab pitch`): interactive HTML with synced audio, swar axis, single source (v0.3.0) — merged to `main` 2026-12-09 after user review
- ☐ T-031 Test RMVPE (`--tracker rmvpe`, needs `pip install rmvpe-onnx`) on the user's GPU machine against Melodia on real recordings.
- ☐ T-032 Per-stem curves (stem separation), later phase.
- 📌 T-035 **PINNED (future feature):** real-time or near-real-time pitch analysis (live pitch curve from the microphone).
- 📌 T-034 **PINNED (future feature):** bandish notation: lay the note readout out by taal cycle and matra (needs beat / taal tracking).
- ◐ T-033 Browser tool (one HTML page: upload MP3, Sa, shift, pitch curve; Android first). Feasibility done on branch feature/browser_tool (research/browser_tool/FEASIBILITY.md); approach decided (D-020, all JavaScript); phone tests passed; v1 in web/ tested by user (embedded test page + standalone file); awaiting merge OK.

### Phase 2: Research spike (Jupyter, runs alongside Phase 1)
- ☐ T-004 Test clip set: vocal, flute, violin, sitar; some with harmonium/tabla. 20–60 s each, source Sa known.
- ☐ T-005 Evaluation notebook: engines × shifts (−3…+3 semitones, ±cents) × formants on/off. Measures: Sa error in cents (pYIN), artefacts on meend/gamaka. Produces blind A/B listening pages.
- ☐ T-006 Listening test → final engine choice (closes D-003, confirms or replaces D-013)
- ☐ T-016 Investigate why Signalsmith is off by 5–12 cents: preset/config, or the python-stretch version. Re-test with the latest upstream library.

### Phase 3: Windows + Android app
- ☐ T-014 **Android smoke test (go/no-go for D-009):** a minimal Flet APK that imports numpy and the pitch engine, shifts a bundled clip and plays it. Neither pylibrb nor python-stretch has Android builds today, so a build recipe is likely needed.
- ☐ T-017 Interim Android route, if wanted before the app: run the CLI in Termux (untested; Rubber Band would need building there)
- ☐ T-011 Confirm the UI framework (D-009, or the D-005 fallback) and scaffold the app
- ☐ T-012 Flow: open file → set/confirm source Sa → choose target (presets D#, E) → preview → export
- ☐ T-013 CI builds: Windows exe + Android APK

### Before public release
- ☐ T-018 Resolve the pylibrb licence question (GPLv2-only vs GPL-3.0 project). See docs/DEPENDENCIES.md.

### Backlog (later)
- Real-time preview while adjusting
- Tanpura/shruti box generator at the chosen Sa
- Tempo change for practice (slow-down without pitch change)
- Automatic tonic detection as a first-class feature

---

## 5. Log

### 2026-12-17: v15: Sa finder hears the tanpura
- New tanpura (drone) detector in the Sa step: per frequency, the level that is there ALL the time (20th percentile over time); a drone leaves sharp peaks in it. User's test set: flute alone ≤ 11 dB and ≤ 2 peaks; tanpura ≥ 20 dB and 6 peaks (9 of 9 files right).
- Drone Sa: the f0 (55–200 Hz) whose harmonics explain most drone peaks = the lowest string; its pitch class was right in 6 of 6 drone files.
- Rule: with a drone, the steady segments that match the drone's Sa win (the spectral vote had picked the tanpura's Pa in 2 files). A strong Pa/Ma cluster is no longer reported as "more than one Sa". Without a drone, an Essentia pick a 4th/5th away is reported as medium confidence (Essentia picks Ma on solo flute).
- Results (pitch class): before 6 of 9 right, 3 of 9 confident; after 9 of 9 right and confident. Cost +0.5 s on a 16-min file.
- Note: JS Sa now differs from the Python CLI (sa.py) on drone files with a Pa-led vote; port later.

### 2026-12-17: v14: Spectrum view
- New **View** switch on the curve: Pitch curve or Spectrum (frequency vs time, loudness as colour, inferno colours). Same swar lines, swar names, Hz + Western axis and note line on top; the spectrum opens taller so the overtones above the melody show.
- Worked out in the page from the decoded audio (nothing stored; the page grew ~9 KB). Whole recording at modest detail (4096-point window at 22.05 kHz, ≤40,000 columns, 20-cent rows); when the view is 30 s or less the visible stretch is redone sharper (10-cent rows) with the window chosen in Options: Sharp pitch (372 ms), Balanced (186 ms), Sharp timing (93 ms).
- Options: Spectrum zoomed-in detail, Spectrum contrast (40/60/80 dB), Pitch curve on spectrum (cyan).
- Durga bansuri (11:52) in headless Chromium: whole-recording spectrum 4.5 s, zoomed redo under 0.5 s, heap ~390 MB after curve + spectrum.

### 2026-12-17: v12 and v13 source recovered
- The v12 and v13 commits (grey "unsure pitch" line; Western note + Hz right axis; ⚙ Options menu; Hz shown first; light colour scheme on the curve card) were never pushed and were lost with an old work session. Only the built page swaralab_v13.html survived.
- Rebuilt the source from that page: the worker and page template now build byte-identical to v13; the app script builds to the same size and structure (only minifier-chosen short names differ).
- Lesson: keep a git bundle of unpushed work in the project files after each build.

### 2026-12-16: pitch tracker tests (behind the v12 grey line)
- Melodia's own rejected guesses (guessUnvoiced, confidence <= 0) add only ~2% of frames and none in the big gaps, so v12 adds a looser second pass (peakDistributionThreshold 1.5) for the grey line. Venkatesh Kumar vocal, first 2 min: gaps at 0:25 and 1:14 go from ~16% to 100% filled; the two passes agree within 50 c on 97.5% of shared frames. Curve time ~2x; step 4 "Unsure pitch (slower)" skips it.
- Neural trackers, same clip (cloud CPU): pitch found in audible frames: Melodia 87%, + loose pass 93%, FCPE 95% (1.4 s), CREPE tiny 91% (13 s), CREPE full 93% (146 s). RMVPE not tested (weights only on Hugging Face, blocked).
- FCPE in the browser: resampling, log-mel and decoder ported to JS, model via onnxruntime-web (wasm). Matches Python on 99% of frames; 8.4-min file in 47 s, ~170 MB memory; page would grow ~60-80 MB.
- Raag Durga bansuri (11:52, Sa ~E3): Melodia 80%, + loose pass 88%, FCPE 93%, CREPE tiny 71%. Melodia leaves 67 gaps of 0.5 s or more (54 s); the grey line fills 57%, FCPE 85%. FCPE agrees with Melodia on 79%; where not, it mostly sits on Sa, often an octave low (tanpura).
- Decisions (user): FCPE not added to the page; keep Melodia + grey line. Don't use Nat Bhairav (several instruments) for testing unless that's the use case. Test set to come from the user: Yaman flute D# and E, each with and without tanpura; Yaman vocal with and without tanpura; Bhairavi flute with and without tanpura; optional one with tabla (iTabla Pro through a speaker is fine).
- The original v12/v13 source commits (same behaviour as the recovered source, different names and formatting) are kept as a git bundle: browser-tool/v12-v13-original-source.bundle in the project files.

### 2026-12-16: v11: playhead in sync on MP3 originals
- User: on the Venkatesh Kumar MP3 the curve's line trails the audio by a few seconds. Cause: the file is variable-bitrate MP3 (frames 96-288 bytes, Xing header, 48 kHz, ~77 kbps). Browsers seek such files only approximately (Xing table) but report the requested time, so after a tap-to-jump or A-B loop the sound and the line disagree. The curve itself is right (it comes from the fully decoded audio).
- Measured by cross-correlating what the player outputs with the decoded audio: v10 on that file, sound 1.2 s off the line at 0:30; WAV, constant-bitrate MP3 and M4A ~0 (0.03-0.05 s = capture latency).
- Fix: when the original is an MP3, the curve player plays a 16-bit WAV made from the decoded audio (mono if over 20 min, to save memory: ~200 MB for 38 min). Versions A-E are our own constant-bitrate MP3s and seek exactly. v11 on the same file: ~0.03 s.

### 2026-12-16: v10: steady readout line
- User: the small text moving with playback ("0:39.31 D +1c") jumped between lines and made the plot jitter. It is the live readout: time under the line, nearest swar, cents off it. Its width changed with the text, so it wrapped on and off the button row. Now it has its own full-width line of fixed height. Checked: plot position constant over 8 s of playback (phone and desktop sizes).

### 2026-12-16: v9: A-B loop and quick speed on the pitch curve
- User picked the A-B loop (then Sargam + Western labels, later). Decisions: A and B are separate buttons that put a tag exactly at the line (no snapping, no swapping); a Reset A-B button; a dedicated Loop ▶/⏸ button, greyed until A and B are set (and B is after A); no pause between repeats; the simple loop (a small gap at the seam is fine); quick Speed 50-100% in the player, pitch kept; the loop carries over between the original and versions A-E.
- Built in the curve's player bar: A, B, Loop ▶/⏸, Reset A-B, Speed, and "A 1:40.00 · B 1:45.00". On the curve: orange A and B tags (line + letter) and a light band between them, drawn as HTML over the plot (no Plotly redraw). A/B stored in the original's time and mapped through each version's offset and speed. Pausing with the normal player stops the loop. A new recording forgets A/B.
- Tested (Chromium, phone-sized): loop stays within 1:40.00-1:45.01 over 12 s (2 wraps); B before A greys Loop and says so; Speed 50% plays at 0.50x with pitch kept; on an 80% version the loop maps to 2:05.00-2:11.25; no errors.

### 2026-12-10: v8: tap or click the curve to jump there
- User asked for a single click on the curve to move the playhead and player there, keeping drag/zoom. It was meant to work already but didn't: on a computer, Plotly's pan layer took the mouse release, so clicks did nothing; on a phone, taps that moved more than 4 px were ignored.
- Fix: the release is watched on the whole page; a tap = moved < 6 px (mouse) / 12 px (finger) and pressed < 0.4 s.
- Tested (Chromium): mouse click seeks; mouse drag pans without seeking; phone tap and a tap that wobbles 6 px seek; a 120 px finger drag doesn't.

### 2026-12-10: v7: smooth playhead with the note line on
- User: audio plays smoothly but the playhead on the curve skips in places. Cause: each time the current note changed, the page redrew the whole Plotly plot (restyle of the orange current-note label). Measured (Chromium, phone-sized, 12 s of playback, 30 s window): notes on, 24 frames over 50 ms, worst 91 ms; notes off, none. On a phone that is several times worse.
- Fix: the orange current-note label is now an HTML label over the plot, moved each frame like the playhead; no Plotly redraw during playback. After: 1 frame over 50 ms (56 ms, the Follow page turn).

### 2026-12-10: v6: clearer microphone error
- User saw "microphone is blocked here (the app doesn't allow it)" while in Chrome. The old message covered two causes. Now: if the page runs embedded in another page (permissions policy disallows the microphone, even in Chrome), it says so and points to the downloaded HTML file opened in Chrome; otherwise, if the browser blocked it, it gives Chrome's site setting and Android's app permission steps.
- Checked in Chromium: page in a cross-origin iframe without microphone permission -> the "embedded page" message; live recording with a microphone still works.

### 2026-12-10: Version numbers for the browser tool
- User: start versioning the HTML file; the current one is v5, and every new one gets the next number.
- `web/VERSION` holds the number (5). The build writes `web/dist/swaralab_v5.html`, shows "v5" next to the title and in the tab title, and the footer adds the git build (e.g. "v5 (build d429d2c)"). Rule: raise web/VERSION by 1 for each build handed to the user (published page or shared file).

### 2026-12-10: Versions list: several shifts, each playable and selectable for the pitch curve
- User asked to run the pitch curve on the shifted/slowed outputs, and to keep several outputs. Decisions (user): up to 5 versions; keep the MP3 in the list, and Save WAV rebuilds a full-quality WAV from the original; list cleared on a new recording; letter + optional label; nothing kept after closing the page. Curve overlay / moorchana guide pinned for later.
- Step 3: "Label (optional)" row; each Make adds a version A, B, C… under "Made so far (n of 5)" with its own player, Save MP3, Save WAV (re-runs the shift with the same settings, WAV only; zipped inside the embedded test page) and 🗑. The Output (MP3/WAV) choice is gone. File names carry the letter and label (nat_B_practice-slow_speed80.wav).
- Step 4: "Audio" list (Original, A, B…), greyed until a version exists. A version's curve uses its own audio for playback, its Sa = source Sa × shift (no re-detection), From/To mapped onto its timeline (trim offset, speed).
- Worker keeps each version's decoded mono in its own slot (loaded on first curve, freed on delete or new recording).
- Test (Nat Bhairav, Chromium): A = C#3−7c → D#3, B = "practice slow", Sa kept, 80%. Curves: A Sa D#4+0, B Sa C#4−7 (same inferred swaras); Save MP3 A; Save WAV B rebuilt in 61 s (85 MB, 8:04); delete A removes it from both lists and hides its curve; new recording clears the list. No errors.

### 2026-12-10: Speed change without pitch change (browser tool)
- User asked to slow down / speed up without changing pitch, alongside the Sa shift, and to hear the result on the page before downloading.
- Step 3 is now "Change Sa and speed": Speed (%) 25-400 (100 = original; Rubber Band time ratio = 100/speed), new Shift choice "Keep the Sa" (speed only; "Keep voice character" greys out). Summary shows the new length (e.g. 6:27 → 8:04 at 80%). Output names get _speed80 etc. Refuses a no-op (same Sa, 100%).
- The in-page player was already there (it shows after processing, above Save); added "Listen here first; save only if you like it."
- Worker: output length = round(n × time ratio), padded to exactly that length so the WAV header matches.
- Test (Nat Bhairav 6:27, R3, Chromium): speed 80% → 8:03.84 (exact), Sa unchanged (G#2 −4c before and after, auto Sa's known Pa pick); C#3−7c → D#3 at 120% → 5:22.56 (exact), Sa moved +204c (aim +207). ~60 s each.

### 2026-12-10: Sing your Sa (browser tool)
- User asked for a recording option next to upload, to sing Sa and detect it from the voice clip. Reason: in raags like Bageshree the strong ma can throw off Sa detection on the recording.
- Added Sa mode "Sing it (microphone)" in step 2: Record/Stop (raw samples via Web Audio, echo cancellation/noise suppression/auto gain off, stops at 30 s), or "Or a voice clip" (any audio file, e.g. from the phone's recorder app). Playback of the clip. Works without a recording loaded. The sung Sa then drives the shift and the pitch curve like a typed Sa.
- Detection (`sungSa` in web/src/pitch.js): Melodia track; steady frames (< 600 c/s, so vibrato passes); folded to one octave; the pitch class held longest wins; trimmed mean around it (Melodia is in 10-cent steps; averaging over vibrato gives the finer value). Warns if another note was held nearly as long.
- Test: synthetic sung Sa D#3 +5c (vibrato, plus Pa and upper Sa) through Chromium's fake microphone: D#3 +5c (156.04 Hz, true 156.01). Auto/manual Sa, shift and curve unchanged on Nat Bhairav.
- User: recording was hidden inside the Source Sa list. Added a visible "Or sing your Sa: 🎤 Sing Sa" button in step 2 (switches to sung mode and starts recording) and a line in the intro.
- User: recording is meant as a general live input, not only for Sa. Moved it: step 1 now has "Or record live: 🎤 Record" (up to 30 min, level meter, warns when too loud). The live recording becomes the recording for Sa, shift and curve, and can be saved as WAV. The separate Sing Sa row is gone; "Sing it (microphone)" stays as a Source Sa choice (to sing Sa for an uploaded recording). Tested with Chromium's fake mic: record → save WAV → Find Sa → curve, no errors.
- PINNED (user, future, out of scope now): real-time / near-real-time pitch analysis (T-035).
- Limit: the embedded test page has no microphone access (its sandbox offers dictation only), so there use "Or a voice clip"; Record works in the standalone file in Chrome (file:// counts as a secure page). Real-voice test pending (user).

### 2026-12-09: Note readout (swar text synced to playback): analysis
- User asked for a floating panel on the pitch curve that shows the notes as they play (bandish read-out, no ornaments). Analysis only.
- Spike `research/note_readout_spike.py`: notes = stretches where the curve stays within ±40-50 c of a raga swara and moves slower than 500-800 c/s, at least 100 ms; same-swara pieces bridged across <80 ms; phrases split at >350 ms gaps.
- Synthetic Durga (meend, andolan, rests; with/without tanpura and tabla): slow notes F 0.99, fast notes (0.2-0.45 s) F 0.97; never a wrong note, only misses.
- Real vocal (Venkatesh Kumar bhajan, 8:23): Sa uncertain (Essentia D#3 +5c vs spectral A#3 +2c, a 4th/5th apart). With D#: swaras S R m P D (Durga set). Held notes cover only 20-42 % of the sung time depending on thresholds (40-84 notes/min): vocal is mostly in motion, so the readout shows the held notes and skips quick passages. Figure: /mnt/project-files/browser-tool/note-readout-spike.png
- User: true Sa of the Venkatesh Kumar recording is D# (Essentia right; spectral picked Pa, as Durga dwells on Pa: another T-029 case). User wants a detail slider; plain phrase-by-phrase readout for now; taal layout pinned as T-034.
- Built: floating, draggable note panel on the curve (current note large; phrase line, current note highlighted, coming notes grey; previous phrase above), Notes on/off, Detail slider 1-5 (strictness of a held note; shows notes/min). Follows Roman/Devanagari and Just/Equal. Vocal test (Sa D#3 +5c): 40/min at detail 1, 66/min at detail 3.
- User feedback on the floating panel: not what they meant. Replaced by a **note lane**: each note's name is printed above the curve at its own time position, so it pans and zooms with the curve; the current note is highlighted orange. The lane is moved only up/down with a round handle (⇕) at its right edge, so it can't drift out of sync. Labels are thinned and staggered on two rows when the view is crowded; the lane hides when more than 150 s is visible (zoom in to read).
- Depends on a correct Sa: a Sa/Pa mix-up relabels every note. Taal/matra layout would need beat tracking (not attempted).

### 2026-12-09: Browser tool v1 (branch feature/browser_tool)
- User asked for the real tool after the phone tests: shifted file to download, interactive pitch curve with synced audio, shift by n semitones OR to a target Sa with cents, source Sa auto-detected or typed.
- `web/`: single-file page (`web/build.sh` -> `web/dist/swaralab.html`, ~8 MB, works offline). JS ports: `web/src/sa.js` (sa.py + segments.py), `web/src/pitch.js` (pitch cleanup + swar.py + parse_pitch/shift_ratio), `web/src/view.js` (pitch_view.html script). Worker: essentia.js, rubberband-wasm (R3), LAME MP3 (wasm-media-encoders, MIT).
- Parity on Nat Bhairav (same mono input): Sa analysis identical to the CLI (same Hz, votes, timeline, music start/end); cleaned curve identical (0.000 cents, same voicing).
- Shift streams the audio to the worker in 64k-sample pieces and encodes MP3 as it goes (no full float copy). Nat Bhairav C#3-7c -> D#3: measured +205.6 cents (aim +207), length kept. Heap 167 MB in Chrome.
- Output is MP3 because the embedded test page's download list has no WAV. Saving is blocked inside some versions of the Android host app (open the page in Chrome then).
- Published as an embedded test page for phone testing.
- User wants WAV and MP3. Added Output: MP3 / WAV / both (16-bit WAV built in the worker with CRC-32). Inside the embedded test page the WAV is saved as a stored .wav.zip (its save allowlist has zip, not wav); as a plain file or website it saves as .wav. Firefox should work (standard APIs) but is untested here.
- Options that don't apply are greyed out (user request). User tested the embedded test page and the standalone HTML file on PC: works. Plan: share the HTML file with a friend for feedback.

### 2026-12-09: Browser tool feasibility (branch feature/browser_tool, local)
- User asked for a browser version of the CLI (upload MP3, Sa, shift, curve; all options clickable; Android, iOS later). Feasibility only, no implementation.
- essentia.js 0.1.3 (AGPL) has TonicIndianArtMusic and PredominantPitchMelodia; rubberband-wasm 3.3.0 (GPL) has the R3 engine. Both give the CLI's results: Sa 138.01 Hz (C#3 -7c) on Nat Bhairav, Melodia curve bit-identical, R3 output within 62 dB SNR of pylibrb.
- Speed in Chrome (cloud 4 vCPU, 6:27 file): Sa 7.5 s, curve 13.7 s, R3 stereo shift 48 s (native: 2.3 / 5.1 / 33 s). Peak 435 MB. Phone speed not measurable here (Chrome throttling skips workers).
- Single-file test page can run embedded in another page, so the user can try it on the phone.
- Gotcha: essentia.js TonicIndianArtMusic throws a bare number (C++ exception) if magnitudeThreshold is out of range; pass all positional args with Essentia's defaults.
- Recommendation: all-JavaScript client (option A in FEASIBILITY.md); Pyodide (B) untested; Python server (C) as fallback.
- Phone test 1 (Android 10, 8 GB, in-app browser): 21-min M4A Raag Durga (Haldipur): Sa D#3 +3c in 29.7 s, curve 54.6 s, no crash, heap 254 MB. Phone ~1.2x slower than the cloud test machine. Shift not run yet.
- Phone test 2: 38-min M4A Raag Kedar (Pannalal Ghosh), full run incl. R3 shift: Sa E3 -37c in 81 s, curve 198 s, shift 570 s, no crash, but JS heap 2.8 GB. Test page v2 cuts shift memory (16-bit output from worker, progress lines).
- **Decided D-020 (user, 2026-12-09):** build the browser tool as all JavaScript in the browser (option A).

### 2026-12-09: Pitch curve merged (v0.3.0)
- User checked `swaralab pitch` on their recordings: works satisfactorily for now; will iterate as they get familiar with it. `feature/pitch-curve` merged into `main` (--no-ff) with the user's OK.

### 2026-12-08: Fix: held Pa missing from the pitch curve (feature/pitch-curve)
- User saw no curve while the flute held Pa on the Raag Durga recording; Sa was fine.
- Cause: Melodia's voicing filter (Essentia default `voicingTolerance` 0.2) throws away whole pitch contours judged too weak. Reproduced on a clean synthetic flute with no drone: a 6 s Pa right after a 6 s Sa was dropped completely. Not caused by our cleanup.
- Fix: `voicingTolerance` 1.4 by default (`--voicing` to change). Synthetic mixes: no change in false alarms (0.00) or accuracy. Raag Durga (11:52): pitch found in 78 % of frames (was 72 %); 22 s of held notes recovered, mostly Pa and Re (e.g. 3:29.8–3:34.5 Pa), almost all on raga swaras.
- Regression test added (held Pa after held Sa, with and without drone).

### 2026-12-08: Pitch curve view, first version (branch feature/pitch-curve, local)
- User asked for the pitch as a curve: time on x, swar relative to Sa on y, Sa labelled as note+cents and Hz. Analysis first (doc linked in T-032), then: single source only, no stem separation for now.
- Built `swaralab pitch`: tracker → cleanup (silence gate, octave-slip folding, 50 ms blip removal, 3-frame median; gaps stay gaps) → cents above Sa → one self-contained HTML page (Plotly) with the audio, a playhead that follows playback, click-to-seek, 10 s/30 s/1 min/all windows, Hz on the right axis, just/equal and Roman/Devanagari switches. Talk before/after the music (from segment voting) is shaded and the curve hidden there. `--csv` writes the curve.
- Tracker spike (`research/pitch_spike.py`, synthetic mixes with a known lead pitch; 30 s × 2 seeds):

| Condition | Tracker | Pitch accuracy (±50 c) | Voicing false alarm | Median error | s per audio min (CPU) |
| --- | --- | --- | --- | --- | --- |
| full mix | melodia | 1.00 | 0.00 | 2.6 c | 0.4 |
| full mix | pyin | 0.98 | 0.01 | 3.1 c | 2.4 |
| full mix | crepe (tiny) | 1.00 | 0.43 | 6.2 c | 4.4 |
| full mix | fcpe | 0.97 | 1.00 | 2.9 c | 0.7 |
| full mix, loud tabla | melodia | 1.00 | 0.00 | 2.7 c | 0.5 |
| full mix, loud tabla | pyin | 0.77 | 0.01 | 3.3 c | 2.4 |

  The synthetic mixes are easier than real ones (the lead dominates), so the real recording decided.
- Real recording, Nat Bhairav (Hariprasad Chaurasia, 6:27, flute with santoor and mohan veena, talk at the start), Sa C#3 −7c given by hand (auto Sa favoured Pa, see the other thread):
  - Melodia: 12 s, pitch in 64 % of frames, follows the flute line; inferred swaras S R G m P d N = Nat Bhairav exactly.
  - FCPE: 13 s, 89 % "voiced" but jumps constantly between the flute and low drone/santoor notes.
  - CREPE (tiny, CPU): 40 s, 37 %, on pitch but in fragments. pYIN: 7 %, unusable on a mix.
  - RMVPE: not tested; its model download (Hugging Face) is blocked from the cloud sandbox (T-031).
- Fixed a parsing bug on the way: `C#-7` was read as octave −7; it now means C# minus 7 cents (affects `shift --from` too).
- Tests: 59 pass (15 new, including a 15-minute stereo file end to end in about 2 minutes).
- User: this piece is a hard test (santoor and mohan veena as well as the flute); next check on the Raag Durga bansuri recording.
- **Next:** Durga check; decide D-019 (Sa octave); then push/merge on the user's OK.

### 2026-12-08: Real-recording test: Nat Bhairav (Chaurasia), Sa vs Pa confusion
- 6:27 MP3, flute + santoor, ~6 s of talk at the start (user). v0.2.0 `sa`: UNCERTAIN, main guess G#2 −4c, "also ~C#3 −8c", flagged as possibly two pieces. Essentia alone: C#3 −7c; spectral alone: G#2.
- Melody note histogram (pYIN): C# 24%, F# 21%, G# 15%, F 11%, D# 10%, A 5%, C 3%. On C#: S R G M P d N = Nat Bhairav. On G#: doesn't fit. So true Sa = C# −7c; the voting picked Pa.
- Outcome: refusal, not a wrong conversion. `--trim` kept 0:06–6:21, matching the ~6 s of talk. `--from C#3-7 --to D#3` gave +207 c.
- Logged as T-029 with a possible fix; user chose to log only and keep things simple for now.

### 2026-12-08: Extra tests for v0.2.0 (applause, full length)
- Added at the user's request, straight to `main` (one-off exception to rule 10, since they extend the already-merged v0.2.0 feature).
- `tests/synth.py: applause()` and `test_applause_before_and_after_music`: 60 s applause, 150 s music, 25 s applause. Sa correct, trim span within 3 s of the true edges.
- `test_full_length_concert_with_announcement_and_applause` (marked `slow`): 13:10 stereo, 1:45 talk, 11 min at E3 -7c, 25 s applause. Skip slow tests with `pytest -m "not slow"`.
- New findings logged as T-027 (Essentia picks wrong note on some clean synthetic pieces) and T-028 (speech-only file handling).
- User offered a real recording with an announcement for testing (goes into T-025).

### 2026-12-08: v0.2.0 pushed; branch workflow adopted; project upgrade
- The project workspace was upgraded. This log is the hand-over point.
- With the user's go-ahead, v0.2.0 (segment voting, timeline, `--start/--end`, `--trim`) pushed to `main`.
- New working rule 10: one branch per feature or fix, merged into `main` only after testing and user confirmation. The repo's default branch is `main` (the user said "master"; same role).
- **State at hand-over:**
  - `main` = v0.2.0, 42 tests passing.
  - Pinned for 2026-12-09: T-022 (full listening test) and T-025 (Sa detection on real recordings, including ones with announcements). The results table is in the "First real-recording check" entry below.

### 2026-12-08: Chatter/announcement handling (v0.2.0, local only)
- User raised recordings with talk/announcements at the start. User set a new rule: no pushes without go-ahead (methodology 9).
- Experiment first: a speech-like intro (30 s–4 min) before synthetic music.
  - Spectral method: always right.
  - Essentia: picked Ma/Pa twice. The cross-check caught both, so these were refusals, not silent errors.
- Built segment voting (D-015), a ~1 s-resolution timeline, `--start/--end`, and `--trim` (D-016).
- Steadiness calibration (per 30 s segment, synthetic): speech 0.6–3.6, silence 0.4–0.7, music without drone 12.8–16.6, with drone 21–24. Threshold 5.
- First version found the wrong Sa for a file holding two pieces (D then E), and trimming would have cut the second piece. Added "mixed Sa" detection: `shift` now refuses and suggests `--start/--end`.
- Real-size check: 15-min stereo MP3 (2 min talk, 12 min music at E3−6c, 30 s applause, 30 s talk) → E3 −7c in 7 s; timeline exact; `--trim` output 12:02.
- Tests: 42 pass (8 new for segments/trim).
- **Status:** pushed to `main` on 2026-12-08 with the user's go-ahead.

### 2026-12-08: First real-recording check of Sa detection
| Recording | Expected Sa | Detected (auto) | Methods agree | Notes |
|---|---|---|---|---|
| Raag Durga, bansuri, matta taal (HPC), MP3 ~13 min | E (user) | E3 −1.3c | yes | |
| Nat Bhairav, Hariprasad Chaurasia, flute + santoor, MP3 6:27, ~6 s talk at start | C# −7c (note histogram, see 2026-12-08 entry) | UNCERTAIN: main G#2 −4c (Pa), "also ~C#3" | no (Essentia C#3 −7c, spectral G#2) | v0.2.0, segment voting. Refused (safe). False "two pieces" flag. `--trim` start 0:06 correct. T-029 |
| Same, converted with `--from E3 --to D#3` | D#3 −1.3c | D#3 −1.2c | yes | gap −99.9c vs −100c intended: conversion and detection consistent |
- Silenced Essentia's startup INFO line.

### 2026-12-08: Sa detection (v0.1.0)
- Pinned T-022 (full listening test) for 2026-12-09 at the user's request.
- Built `swaralab sa` and made `--from` optional in `shift` (D-014).
- Synthetic test signals (`tests/synth.py`): tanpura-like drone (Pa/Sa/Sa/low Sa), a Durga-style lead with meend and andolan; with and without the drone; Sa anywhere in C#−50c … E+50c.
- Results over 24 random cases:
  - Essentia alone: right note 22/24 overall. Without refinement it is within 3 cents median, 9 cents max. The miss picked low Pa as Sa, at the 100 Hz boundary.
  - Refinement brings correct cases to within 1 cent (median 0.2 cents).
  - Spectral: right note 24/24, within 1 cent after refinement.
- Real-size check: 13-min stereo MP3 at E3+17c → detected E3 +17c in 4.4 s. Auto-shift to D#3 gave −117.0 cents, as intended.
- **Caveat:** all validation so far is synthetic. Real recordings (tabla, harmonium, recording noise, no tanpura) need T-025.

### 2026-12-08: Bug fix — long recordings
- User's first real run (13-min bansuri piece, Raag Durga, E3 → D#3, MP3) crashed: Rubber Band accepts at most 524,288 samples per call. The prototype had passed the whole file at once.
- Fixed by feeding audio to Rubber Band in 65,536-sample chunks (study pass, then process pass). Added a regression test with a 15-minute stereo file; it checks pitch at the start, middle and end. The file converts in about 50 s.
- Checked timing: onsets in the output are within about 15 ms of the input, with no drift. MP3 input via soundfile works.
- Confirmed by user: the fixed version converted the 13-min Raag Durga recording (E3 → D#3) successfully. This is the first real-world conversion.
- **Lesson (methodology):** tests must include full-length, real-world-sized inputs, not just short clips.

### 2026-12-08: Phase plan, first prototype, first engine finding
- Working name set to **Swara Lab**. Repo created by user: MangeshSonawane/Swara_Lab (private).
- User prefers a fast prototype. A CLI on WSL2 (and possibly an Android interpreter) is acceptable before a full app. Decided D-012: library + CLI first; the app wraps the same library later.
- Built `swaralab shift` and its tests. All 12 tests pass: Rubber Band R3, formants on and off, −3 to +3 semitones, each within 5 cents.
- **Finding:** Rubber Band R3 (pylibrb 0.1.2) hit target pitch exactly (0.0 cents) on steady tones. Signalsmith via python-stretch 0.3.1 was 5–12 cents sharp, depending on block size. That is audible against a tanpura. Rubber Band is the provisional default (D-013). Signalsmith gets re-tested in T-016 before ruling it out.
- **Open issue:** pylibrb ships a GPLv2 licence file without "or later" (T-018).
- User linked GitHub; initial commit pushed to `main`.
- **Next:** user sets up on WSL2 and tries their own recordings (T-022).

### 2026-12-08: Language rethink and naming
- User asked why C++/Flutter, and whether a Python-based project would work. User noted the Python MIR work by Prof. Xavier Serra's group (MTG, UPF).
- Reassessment: the C++/Flutter proposal was optimised for the shipped Android app, not for the research. Since then:
  - Flet can build Android apps with Python, and now publishes prebuilt Android wheels for numpy and similar packages;
  - MTG's compIAM collects Indian-art-music tools (tonic identification, pitch extraction, datasets) in Python.
  So Python-first is proposed (D-009), with the Android smoke test (T-014) as the gate.
- Licence note: compIAM and Essentia are AGPL-3.0. If either ships inside the app, the app licence becomes AGPL-3.0. That is acceptable for a free, open-source release, so D-002 stays open until we know what ships.
- Name shortlist: **Shadja** (recommended), Saptak, Naad Lab, Swarasthan. The name's availability (GitHub, app stores) is still to be checked.

### 2026-12-08: Requirements and initial decisions
- Received answers on licensing, languages, source material and repo setup.
- Recorded decisions D-001 to D-008.
- Key point: the user's goal of a free, open-source release means a GPL licence is acceptable. That makes Rubber Band R3 available alongside Signalsmith Stretch, so the engine choice can be made purely on quality.
- Key point: the tonic range is C#–E (max ±3 semitones). Every candidate engine performs best within this range, which raises the chance of excellent results.
- **Next:** user creates the private repo (T-003); confirm D-002 and D-005; then start the research spike.

### 2026-12-08: Preliminary analysis
- Surveyed pitch-shift libraries (Signalsmith Stretch, Rubber Band, SoundTouch, librosa), tonic detection (Essentia TonicIndianArtMusic, CompMusic datasets) and cross-platform frameworks (Flutter, Compose Multiplatform, Tauri, JUCE, Qt).
- Proposed a shared C++ core plus a cross-platform UI, with Python for research.

### 2026-12-18: Browser tool v16: Sa on vocals
- User's vocal Yaman takes (Sa D, with/without tanpura). v15 gave Pa (A3) on the no-tanpura take: a voice has no "steady" 30 s segment, so the fallback took Essentia's answer. Fix: the fallback uses the same rule as the vote (drone tuning picks; no drone and a 4th/5th split means spectral wins).
- With tanpura: a held Ga (F#4) was flagged as a second Sa. When the drone's tuning matches the chosen Sa, another strong cluster is now called a held swar, not a second Sa.
- Sa right on 11 of 11 test files. Curve on vocals: Melodia 96-97% coverage, FCPE 100%, agree 99%; tanpura removal not needed for voice (FCPE needs it for flute).

