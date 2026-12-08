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
