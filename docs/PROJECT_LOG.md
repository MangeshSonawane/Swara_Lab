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

- ◐ T-035 Clean-up of old recordings (`swaralab clean`): hum, clicks, hiss, each with a strength slider; audition page (cleaned / original / removed). v0.4.0 on branch feature/cleanup. Awaiting the user's listening test on 4 recordings.
- 📌 T-036 **PINNED and shelved (user, 2026-12-09):** stem separation (part 4 of the restoration/archive plan). Start with single-artist recordings; return to it for duets and ensembles.
- ☐ T-037 Archive format (recording.json per recording, timed events shown as pop-ups, supervised entry). User starts archiving once the clean-up tool is reasonably ready, and keeps original + cleaned copy so cleaned copies can be redone with later versions.

### Backlog (later)
- Real-time preview while adjusting
- Tanpura/shruti box generator at the chosen Sa
- Tempo change for practice (slow-down without pitch change)
- Automatic tonic detection as a first-class feature

---

## 5. Log

### 2026-12-21: Clean-up web page v1 (branch feature/cleanup_web)
- User wants a page where any recording can be chosen, Auto picks settings, sliders change the sound live, and the whole file is cleaned and downloaded. Hosted at https://mangeshsonawane.github.io/swaralab/cleanup/ (built file only).
- cleanweb/: src/dsp.js (engine + Auto analysis, no dependencies), src/page.html, build.py -> dist/index.html (38 kB). Everything runs on the device; nothing is uploaded.
- Engine (same code live in an AudioWorklet and for Save, so the file is what was heard): hum = causal notches 0.5 Hz wide following a per-segment hum-frequency track; clicks = 2nd-difference detector against a robust local level (median of 64-sample block RMS over ~1000 samples), thresholds 20/13/9/6.5/4.5, repair by forward/backward Burg AR(24) interpolation, max 2.5 ms; hiss = STFT 4096/1024 gating like the Python tool (gain from the mid signal, stereo packed in one FFT). Latency N+H (107 ms at 48 kHz). All off = exact pass-through (null test 1e-16).
- Auto: hum detection on a 3 kHz decimated copy (0.18 Hz Welch spectra) gives the same harmonics as Python on all 9 test clips; noise from quiet gaps and hiss/floor rule as v0.5.0; clicks = highest level whose count stays <= 1.5 x level-1 count + 10/min (needs >= 10/min at level 1). Synthetic clicks: 29-30/30 found at level 1 on flute, sitar, Bade Ghulam Ali. Hiss result within ~1 dB per band of the Python tool.
- Speed (headless Chromium, cloud): 12-min MP3: Auto 7 s, Save 20 s (126 MB WAV). Save writes 16-bit WAV at the browser's sample rate (decodeAudioData resamples to it).
- Limits: page must be served over http(s) (the worklet does not load from file://); output WAV only (MP3 later); hum notches are causal (not zero-phase as in Python).

### 2026-12-20: Clean-up v0.5.0: Auto settings, hiss fix (branch feature/cleanup_auto, local)
- Ask: suggest settings automatically, then fine-tune by ear. Tested on 30 s clips of the four old recordings (taken from their audition pages) and five modern single-instrument clips as controls.
- Hiss fix: the old noise floor (10th percentile over the whole file) sat 2-11 dB under the noise heard between phrases, so hiss at 100 % removed only 0.5-1.7 dB. Noise is now learned from the quiet gaps (quietest 10 % of each minute, judged over 0.3 s; digital silence ignored), with the same low envelope across frequency so tanpura partials are not "noise". New "noise floor" setting (`--floor`, -6..+12 dB; page slider 0/4/8/12) moves the learned level. Auto settings on the old clips now take 2-8 dB off the gaps, music bands -0 to -3 dB; modern clips untouched.
- Auto (`--auto`, and an Auto button on the audition page with a one-line reason per step): hum on when found; clicks = highest adeclick level before the count of audible repairs (> -80 dBFS) jumps (> 2x + 10/min), off under 10/min, counted on six 20 s stretches; hiss strength from noise level vs music ((noise_dB + 38) / 22, capped 0.8), floor +4 dB when the noise is within 24 dB of the music. Flags given on the command line override Auto.
- Results: Ghosh hum on, hiss 0.8, floor +4; Dagar hiss 0.8, floor +4; Bade Ghulam Ali hiss 0.8, floor +4; Vilayat Khan hum on, hiss 0.8, floor +4; all clicks off (these clips have almost no audible clicks). Modern flute clips: all off; vocal hiss 0.2; Durga bansuri clicks 3, hiss 0.5. Click rule checked on synthetic clicks only (29-30 of 30 found, stops at the right level); needs a real clicky transfer.
- Fix: adeclick altered the first ~0.1 s of every block (no history): now gets a mirrored 0.25 s lead-in and tail.
- Audition page: removed-part tracks stored as 16-bit FLAC (page = CLI to -96 dB or better); pages 7-24 MB with the four floor tracks.
- Compared: noisereduce (MIT) takes 10-20 dB off the gaps but also 5-18 dB off the music bands on old recordings (too strong; kept as a benchmark only). RNNoise removes the instruments (speech model). FFmpeg afftdn/anlmdn did almost nothing. Settings file format_version 2 (floor, auto).

### 2026-12-09: Clean-up tool v0.4.0 (branch feature/cleanup)
- Plan for the restoration/archive suite. User decisions: archive format may evolve (version number, tolerant reader, "extra" section, upgrade steps); a sensitivity slider per clean-up step, tried by ear on a clip; metadata supervised, not automatic; tabla/taal entered by hand now, tabla tool later; stem separation pinned and shelved (T-036); single-artist recordings first.
- Test set from the user (4 MP3s, 48 kHz, 62-94 kbit/s, 19-56 min): Pannalal Ghosh Malkauns (band-limited to ~5 kHz, strong 50 Hz hum drifting 48.9-50.1 Hz), Sayeeduddin Dagar Ahir Bhairav 1986 (mono, broadband hiss to 14 kHz), Bade Ghulam Ali Khan 1956 live (mono, ~3-4 kHz bandwidth, heavy noise, SNR ~10 dB), Vilayat Khan Bhairavi (disc ticks, 60 Hz hum).
- `swaralab clean`: hum = zero-phase notches 0.5 Hz wide at mains harmonics that stand out in 3/4 of the file's pieces, re-centred per 60 s block (hum drifts with tape speed); clicks = FFmpeg adeclick, level 1-5 = threshold 8/5/3/2/1.5; hiss = spectral gating, noise floor = bias-corrected 10th percentile per bin with a low envelope across +-100 Hz (so tanpura partials are not "noise"), gain floor -20 dB. Hum and hiss are linear in strength, so the audition page mixes precomputed parts with Web Audio gains; page output equals the CLI to -127 dB. Whole files run in 60 s blocks with 3 s context (seams < -60 dB); 19-min file in 76 s on 4 vCPU.
- Hum frequency hints at playback speed: Ghosh 49.53 Hz (copy ~16 cents slow), Vilayat Khan 59.03 Hz (~28 cents slow). Only reported, nothing is changed.
- Limits found: adeclick misses the faint broadband ticks on the Vilayat Khan copy at the default level; on Dagar, level 4+ treats the music as clicks (6700/min). A steady tanpura partial within ~0.5 Hz of a hum harmonic would be notched too (narrow, but possible). Not yet heard by a person: the user's listening test decides defaults.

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
