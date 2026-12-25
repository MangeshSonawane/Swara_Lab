# Changelog

What was added, what broke, why, and how it was fixed, across all the tools in this repository. Newest first. Dates are in UTC.

**The tools**

| Tool | What it does | Latest version | Where the code is |
|---|---|---|---|
| Swara Lab, web page | Find Sa, change Sa and speed, pitch curve, spectrum | v20 | `feature/browser_tool` |
| Swara Lab, command line | `swaralab shift`, `sa`, `pitch` | 0.3.0 | `main` |
| Clean-up, command line | `swaralab clean`: hum, clicks and hiss | 0.5.0 | `feature/cleanup_auto` |
| Clean-up, web page | The same clean-up in the browser, live | v2 | `feature/cleanup_web` |
| Layalab, web page | Mark the sam, name the taal, get the matras | v7 | `feature/layalab` |

Development began on 8 December 2026. The early commits were combined into a few when this repository was made public on 25 December. The list at the end shows all the original ones.

---

## 25 December 2026

### Layalab v7

**Added**
- Gaps, for when an improvisation leaves the taal and comes back later. "Taal stops here" ends the count at that moment, and the next marked sam starts it again. The page then says, for example, "The taal doesn't fit here, 1:40 to 1:59. It resumes with the sam at 1:59."
- When two sams don't fit together, "The playing left the taal in between" makes the gap by itself. It begins where the tabla falls silent. If the tabla never does, the start is a guess, and pressing "Taal stops here instead" at the right moment corrects it.
- Gaps are shown grey on the strip, listed with the sections, and saved with the marks.

**Changed**
- "Taal ends here" in Options is gone, because "Taal stops here" does the same.

### Layalab v6

**Added**
- "Previous sam" and "Next sam" step through the marked sams, with a line such as "Sam 3 of 8, 1:08" between them.

**Fixed: only the last marked sam could be corrected**
- *What happened:* after scrolling back to an earlier sam, "1 matra earlier", "1 matra later" and "Remove sam" still changed the last sam marked, even when it was off the screen.
- *Why:* marking a sam selected it, and scrolling did not change that. The only way to select another was to tap on its flag, and if the finger moved more than 6 pixels, the tap counted as a scroll.
- *Fix:* the sam at the line is selected when you scroll to it, and one that has left the screen is let go. A tap on a flag may now wobble up to 12 pixels, and brings that sam to the line.

### Layalab v5

**Changed**
- The answer comes first. One line at the top gives the matras, the laya and where the cycle starts, with the taals that fit as buttons under it. Less likely counts are behind a "More" button. Once you choose a taal or mark sams, the line follows you.
- "1 matra earlier", "1 matra later" and "Remove sam" show only while a sam is selected. Tap elsewhere on the strip to let go of it.
- "Matras are half as fast" and "twice as fast" moved into Options.

### Layalab v4

**Added**
- A real progress bar while a recording opens, with separate messages for reading the file and unpacking the audio.

**Fixed: the page got stuck on "Opening the recording…" on a phone**
- *What happened:* a 16 MB M4A did not open after about a minute in one phone browser. The same file opened in Chrome on the same phone.
- *Why:* the page asked the browser to unpack the whole recording in one go. A small M4A can hold a long recording: 45 minutes in stereo takes close to 1 GB unpacked. That is the likely cause, but it could not be reproduced on a computer.
- *Fix:* M4A files are unpacked 30 seconds at a time, so far less memory is needed. If a step gives no answer for 20 seconds, the page stops and says which one.
- *Weak point:* MP3 and WAV are still opened in one go. The page only says so if that takes long.

### Layalab v3

**Changed**
- A stretch with a steady cycle now includes the freer playing at its start and end.

**Fixed: Rupak was listed second, and the tabla was found too late**
- *What happened:* on a 45-minute Bageshri (Rakesh Chaurasia and Zakir Hussain), the page suggested 14 matras ahead of 7, and started the cycle at 23:45. The taal is Rupak, and it can be heard from about 22:32.
- *Why:* two rounds of Rupak make 14, so both counts fit. The page had no rule for choosing between them. It also accepted only the parts where the cycle was very clear, so it skipped the free playing at the start.
- *Fix:* when 14 pulses would go by faster than 140 a minute, 7 is listed first. Fainter parts next to a clear stretch are now included. The start is found at 22:30.
- *Weak point:* the 140 rule rests on this one recording.

### Layalab v2

**Added**
- Finds the laya and the number of matras in the cycle without any marks, and offers the taals that fit. The listener still marks the sam.
- A new section with a different cycle starts with no taal chosen, so the suggestions show.

**Fixed: fast Teentaal was followed at half speed**
- *What happened:* in the drut part of a Raag Durga (Nityanand Haldipur), the matras came out half as fast as they should.
- *Why:* the tracker guessed the starting laya from the strokes alone, and half speed fits those strokes too.
- *Fix:* it now starts from the laya found with the cycle.

**Fixed: the count drifted when starting from a late sam**
- *What happened:* starting from the last sam of the Raag Durga and counting backwards, the matras did not hold to the beginning.
- *Why:* the tracker was allowed to slow down too much within one section.
- *Fix:* the laya can no longer slow by more than 1.45 times within a section.

### Layalab v1

**Added**
- New page for marking taal and sam. Open a recording, mark a sam and name the taal, and the matras are filled in.
- Taal suggestions from two or more marked sams.
- Sections, for when the sam shifts or the laya or taal changes.
- Marks can be saved to a file.

**Fixed: the matras slipped during fast tabla**
- *What happened:* in the tabla improvisation of a Raag Durga in Matta taal (5:20 to 5:45), the count lost its place. This was in the test version of the tracker, before v1.
- *Why:* the fast strokes looked like a new, quicker laya, and the tracker jumped to it.
- *Fix:* the laya may now drift only slowly, so a burst of fast strokes no longer pulls the count away.
- *Weak point:* with only one sam marked, it still slips from about 11:02 in the closing improvisation. A few sams marked there correct it.

### Home page

**Added**
- One page linking all the tools: https://mangeshsonawane.github.io/music-suite/

---

## 21 December 2026

### Clean-up web page v2

**Changed**
- The sliders and the Auto summary are described in plain language.

### Clean-up web page v1

**Added**
- Choose any recording, let Auto pick the settings, move the sliders while it plays, and save the whole cleaned file as WAV. It replaces the preview page. https://mangeshsonawane.github.io/swaralab/cleanup/
- The same code does the live sound and the saved file, so what you save is what you heard.

---

## 20 December 2026

### Clean-up preview page

**Added**
- A page at the same address describing the clean-up tool, with no audio.

### Clean-up, command line 0.5.0

**Added**
- `--auto`, and an Auto button on the listening page. It suggests hum, click, hiss and noise floor settings, each with a short reason.
- A noise floor setting, `--floor`.

**Changed**
- The listening pages are smaller, because the removed parts are stored as FLAC.

**Fixed: hiss removal did almost nothing**
- *What happened:* even at 100%, hiss dropped by only 0.5 to 1.7 dB between phrases.
- *Why:* the tool judged the noise level from the whole recording and set it 2 to 11 dB too low, so most of the hiss passed as music.
- *Fix:* the noise is now learned from the quiet gaps between phrases. The gaps on the old recordings drop by 2 to 8 dB, and the music by 3 dB at most.

**Fixed: click repair changed clean audio**
- *What happened:* the first 0.1 seconds or so of every block was altered.
- *Why:* the click finder compares each moment with what came before it, and at the start of a block there was nothing before it.
- *Fix:* each block now gets a short mirrored lead-in and tail.

---

## 19 December 2026

### Swara Lab page v20

**Added**
- A YouTube player for listening only, off by default in Options.

### Swara Lab page v19

**Added**
- Record the computer's own sound (Chrome and Edge on a computer).

**Changed**
- The extra inputs in step 1 moved into Options.

### Swara Lab page v18

**Added**
- The recording can be played in step 1 straight away.

**Changed**
- Only one player sounds at a time.

### Swara Lab page v17

**Changed**
- Removed the workarounds for running inside another page. WAV files are saved directly, no longer inside a zip.

**Fixed: the microphone was blocked in the downloaded page on Android**
- *What happened:* opening the downloaded file in Chrome on a phone, recording did not work.
- *Why:* Android opens downloaded files through a `content://` address, and Chrome does not allow the microphone there.
- *Fix:* the page went online at a secure web address on the same day, starting with v16. From v17 the error message sends people there. https://mangeshsonawane.github.io/swaralab/

---

## 18 December 2026

### Swara Lab page v16

**Fixed: wrong Sa on solo voice**
- *What happened:* on a Yaman vocal without tanpura (Sa D), the page gave Pa.
- *Why:* a voice is never steady for long, so there were no steady parts to vote on. The page then fell back on a single method, and that method was wrong.
- *Fix:* the fallback now follows the same rule as the main vote.

**Fixed: a held Ga was reported as a second Sa**
- *What happened:* on the same singer with tanpura, the page warned of more than one Sa.
- *Why:* any other strong, steady note counted as a possible second Sa.
- *Fix:* when the tanpura agrees with the chosen Sa, another strong note is treated as a held swar.
- *Result:* Sa is right on 11 of 11 test recordings.

---

## 17 December 2026

### Swara Lab page v15

**Added**
- Hears whether there is a tanpura, and uses its lowest string to find Sa.

**Fixed: the tanpura's Pa was picked as Sa**
- *What happened:* on some recordings with a tanpura, the page gave Pa. A strong Pa or Ma was also reported as "more than one Sa".
- *Why:* the tanpura's Pa string is steady and loud, so it won the vote.
- *Fix:* when there is a tanpura, the parts that match its lowest string win. A strong Pa or Ma no longer sets off the warning.
- *Result:* right on 9 of 9 test recordings, up from 6 of 9.
- *Weak point:* the command line tool does not have this yet.

### Devanagari notation

**Fixed: mandra tivra Ma showed a dotted circle**
- *What happened:* mandra tivra Ma was drawn with a stray dotted circle.
- *Why:* the dot below was a Latin character placed after the tivra line, and Devanagari fonts cannot join the two.
- *Fix:* mandra notes now use the nukta, the dot that belongs to Devanagari, right after the consonant.
- *Status:* on `feature/devanagari-dots` and `feature/devanagari-dots-web`. It is not in the v20 page yet.

### Swara Lab page v14

**Added**
- Spectrum view: frequency against time, with loudness as colour, on the same swar lines as the pitch curve. It gets sharper when you zoom in.

### Source of v12 and v13 rebuilt

- *What happened:* the source code of v12 and v13 was lost. Only the finished v13 page was left.
- *Why:* the commits were never pushed, and the workspace they were in was gone.
- *Fix:* the source was rebuilt from the finished page. The original commits were found later and kept as a backup.
- *Lesson:* unpushed work is now backed up after every build.

---

## 16 December 2026

### Swara Lab page v13

**Changed**
- The right-hand axis shows Hz first, then the Western note.
- The pitch curve keeps its light colours in dark mode, where its controls had been fading.

### Swara Lab page v12

**Added**
- A grey line where the pitch is unsure, to fill gaps in the curve. In a test on a vocal it filled two gaps that had been about 16% covered.
- Western notes on the right-hand axis.
- An Options menu for the less-used settings.

### Swara Lab page v11

**Fixed: the line on the curve ran behind the sound on some MP3s**
- *What happened:* after jumping to a new place, the sound and the line were 1.2 seconds apart.
- *Why:* some MP3s use a varying bitrate. Browsers only jump to roughly the right place in them, but report the exact time that was asked for. The curve itself was right.
- *Fix:* for MP3 originals, the page plays a WAV made from the decoded sound. The gap is now about 0.03 seconds.

### Swara Lab page v10

**Fixed: the curve shook during playback**
- *What happened:* the plot kept jumping up and down slightly.
- *Why:* the live text above it changed width and wrapped on and off a second line.
- *Fix:* the text has its own line with a fixed height.

### Swara Lab page v9

**Added**
- A-B loop: mark A and B and repeat that part. It carries over between the original and the shifted versions.
- Quick speed from 50 to 100%, with the pitch kept.

---

## 10 December 2026

### Swara Lab page v8

**Fixed: clicking the curve did not move the playhead**
- *What happened:* mouse clicks did nothing, and many taps on a phone were ignored.
- *Why:* the plot's own drag layer took the mouse release. On a phone, a tap that moved more than 4 pixels counted as a drag.
- *Fix:* the page now watches for the release itself, and allows a finger 12 pixels of movement.

### Swara Lab page v7

**Fixed: the playhead skipped**
- *What happened:* the sound was smooth, but the line moved in jerks.
- *Why:* the whole plot was redrawn each time the current note changed.
- *Fix:* the note label now sits on top of the plot, so nothing is redrawn. Slow frames in a 12-second test fell from 24 to 1.

### Swara Lab page v6

**Fixed: a misleading microphone message**
- *What happened:* the page blamed the app even when it was open in Chrome.
- *Why:* one message covered two different causes.
- *Fix:* it now says whether the page around it or the browser is blocking the microphone, and what to do.

### Swara Lab page v5

The first numbered version. Everything before it had no number.

**Added**
- Change the speed without changing the pitch, from 25 to 400%.
- Keep up to five versions (A to E), each with its own label, player and save buttons. Any of them can be opened in the pitch curve.
- Record live in step 1, up to 30 minutes, and save it as WAV.
- Sing your Sa into the microphone, or use a voice clip. This helps in raags like Bageshri, where a strong Ma can mislead the detection.

---

## 9 December 2026

### Clean-up, command line 0.4.0

**Added**
- `swaralab clean` removes hum, clicks and hiss, each with its own strength.
- A listening page that compares the cleaned, original and removed sound.

### Swara Lab page, first version

**Added**
- One page that runs on a phone or computer and uploads nothing. It finds Sa, shifts to a chosen Sa or by semitones, saves MP3 or WAV, and draws a pitch curve that follows the sound.
- Names of the held notes above the curve, with a slider for detail. They began as a floating panel, which was replaced the same day.

**Decided**
- The page is written entirely in JavaScript. Tests came first: a 38-minute recording ran from start to finish on an Android phone, and Sa and the pitch curve matched the command line tool.

---

## 8 December 2026

### Swara Lab, command line 0.3.0

Merged into `main` on 9 December.

**Added**
- `swaralab pitch` draws the pitch curve on a swar axis, with the audio in step, in Roman or Devanagari sargam.

**Fixed: held notes were missing from the curve**
- *What happened:* there was no line while the flute held Pa.
- *Why:* the pitch tracker (Melodia) has a filter that drops melody lines it finds weak. Its default was too strict, and dropped whole held notes.
- *Fix:* the filter was relaxed. On the Raag Durga recording, pitch is found 78% of the time, up from 72%, with no extra false notes in the tests.

**Fixed: `C#-7` was misread**
- *What happened:* it was taken as C# in octave -7.
- *Why:* the minus sign was read as part of the octave.
- *Fix:* it now means C# minus 7 cents.

### Swara Lab, command line 0.2.0

**Added**
- Sa is found by letting many 30-second parts of the recording vote, so talk and applause do not count.
- A timeline of where the music is, `--start` and `--end` to pick a part, and `--trim` to cut talk and applause at both ends.

**Fixed: a file with two pieces gave a wrong Sa**
- *What happened:* with a piece in D followed by one in E, the first build of this version gave a wrong Sa, and trimming would have cut the second piece.
- *Why:* it assumed one Sa for the whole file.
- *Fix:* it now notices more than one Sa, and `shift` asks you to pick a part.

### Swara Lab, command line 0.1.0

**Added**
- `swaralab sa` finds Sa. `swaralab shift` uses it when no Sa is given, and refuses to guess when its two methods disagree.

### First prototype

**Added**
- `swaralab shift` moves a recording from one Sa to another without changing its tempo.

**Fixed: long recordings crashed**
- *What happened:* the first real recording, a 13-minute Raag Durga, crashed the program.
- *Why:* Rubber Band, which does the shifting, takes at most 524,288 samples at a time, and it was given the whole file at once.
- *Fix:* the sound is fed in small pieces. The same recording was then converted from E to D#, the first real conversion.
- *Lesson:* tests now include full-length recordings.

---

## Known problems, not fixed yet

- The command line tool can pick Pa as Sa on some recordings, such as a Nat Bhairav with flute and santoor. It says it is unsure and refuses to shift.
- A file with only speech can still get a Sa.
- Layalab cannot find a cycle longer than about 25 seconds, so slow vilambit is out of reach for now.
- Click repair has not been tried on a recording with many real clicks.

---

## All the original commits

From the original repository, which is kept as a private archive. The ids refer to that archive. Merges and log-only commits are included.

| Date (UTC) | Id | Commit |
|---|---|---|
| 08 Dec, 17:31 | `3cb9759` | Initial skeleton and tonic-shift prototype (swaralab shift) |
| 08 Dec, 17:31 | `84da89a` | Log: repo pushed, next step T-022 |
| 08 Dec, 18:07 | `003b536` | Fix crash on long recordings: feed Rubber Band in chunks |
| 08 Dec, 18:07 | `1775158` | Log: align methodology with Python-first decision (D-009/D-012) |
| 08 Dec, 18:13 | `a5e85b9` | Log: first real-world conversion confirmed |
| 08 Dec, 18:25 | `9009339` | Add Sa detection: 'swaralab sa' and auto --from in 'shift' (v0.1.0) |
| 08 Dec, 18:34 | `6818df8` | Silence Essentia INFO output; log first real-recording Sa check |
| 08 Dec, 18:55 | `012ea2b` | Segment voting for Sa, timeline, --start/--end, --trim (v0.2.0) |
| 08 Dec, 19:03 | `d974440` | Log: v0.2.0 pushed, feature-branch workflow (rule 10), hand-over state |
| 08 Dec, 19:23 | `4c4b51b` | Tests: applause before/after music; full-length concert (slow); log T-027, T-028 |
| 08 Dec, 19:39 | `b0f7470` | Log: Nat Bhairav real-recording test, Sa/Pa confusion (T-029) |
| 08 Dec, 19:49 | `3f798a0` | Pitch curve view: 'swaralab pitch' with swar axis and synced audio (v0.3.0) |
| 08 Dec, 19:56 | `9d5a9cb` | Log: renumber pitch-curve tasks to T-030..T-032 (T-029 taken on main) |
| 08 Dec, 19:56 | `2b29989` | Merge origin/main into feature/pitch-curve |
| 08 Dec, 20:18 | `5eb38f7` | Fix held notes (e.g. Pa) vanishing from the pitch curve |
| 09 Dec, 03:55 | `bdf845e` | Merge feature/pitch-curve: 'swaralab pitch' (v0.3.0) |
| 09 Dec, 04:13 | `57d5397` | Browser tool feasibility test: essentia.js + Rubber Band WASM PoC (T-033) |
| 09 Dec, 04:15 | `fe3128c` | Log: D-020 browser tool is all JavaScript |
| 09 Dec, 05:49 | `72a6f1f` | Browser test page: one option per row on phones |
| 09 Dec, 05:57 | `a333c44` | Log phone test 1: 21-min M4A, Sa + curve in 85 s on Android |
| 09 Dec, 08:22 | `7989377` | Browser test page: progress lines in the log, 16-bit shift output (less memory) |
| 09 Dec, 08:49 | `3586b6b` | Log phone test 2: 38-min file end to end on Android, 2.8 GB heap |
| 09 Dec, 09:07 | `d60cd53` | Browser tool: JS port of Sa analysis and pitch-curve cleanup (exact parity with CLI on Nat Bhairav) |
| 09 Dec, 09:15 | `4abbdb3` | Browser tool v1: Sa, shift to target or by semitones (MP3), interactive pitch curve |
| 09 Dec, 09:21 | `740df3d` | Browser tool: WAV output (MP3, WAV or both); WAV zipped inside the embedded test page |
| 09 Dec, 09:25 | `e83ec64` | Browser tool: grey out options that don't apply instead of hiding them |
| 09 Dec, 10:03 | `92bea1f` | Log: browser tool v1 tested by user |
| 09 Dec, 10:10 | `8dea697` | Spike: note readout from the pitch curve (analysis only) |
| 09 Dec, 10:22 | `e2159f9` | Browser tool: floating note readout on the pitch curve, with detail slider; pin T-034 bandish notation |
| 09 Dec, 11:19 | `3552688` | Browser tool: note lane above the pitch curve (time-aligned, vertical drag only) replaces the floating panel |
| 09 Dec, 15:08 | `ef21d6c` | Clean-up tool: 'swaralab clean' removes hum, clicks and hiss; audition page with sliders (v0.4.0) |
| 10 Dec, 04:50 | `4e32c38` | Browser tool: sing your Sa (microphone or voice clip) as a source Sa mode |
| 10 Dec, 05:08 | `e0d2cbd` | Browser tool: visible Sing Sa button and intro line for recording |
| 10 Dec, 05:43 | `82a6369` | Browser tool: live recording as an input in step 1 (save as WAV); pin T-035 real-time pitch |
| 10 Dec, 12:36 | `e6dcc0e` | Browser tool: change speed without changing pitch (Speed %, Keep the Sa) |
| 10 Dec, 13:10 | `d429d2c` | Browser tool: versions list (A-E, label, play, save, delete), pitch curve of any version, WAV rebuilt on save |
| 10 Dec, 13:26 | `4deab60` | Browser tool: version numbers (v5), file named swaralab_v5.html |
| 10 Dec, 13:49 | `52a90ad` | Browser tool v6: say why the microphone failed (embedded page or blocked by the browser) |
| 10 Dec, 14:15 | `2704796` | Browser tool v7: current-note label as an HTML overlay (no Plotly redraw per note), smooth playhead |
| 10 Dec, 18:48 | `5f327b8` | Browser tool v8: tap or click the pitch curve to jump there (works with mouse; tolerant finger taps) |
| 16 Dec, 11:31 | `dd0bb70` | Browser tool v9: A-B loop (A, B, Loop, Reset) and quick speed on the pitch curve; loop carries over between versions |
| 16 Dec, 11:44 | `bd42cf4` | Browser tool v10: live readout on its own fixed line (no plot jitter) |
| 16 Dec, 11:56 | `783fbd7` | Browser tool v11: curve player plays MP3 originals from a WAV so seeking is exact (VBR MP3 seek drift) |
| 17 Dec, 04:38 | `810d035` | Browser tool v12+v13 recovered: unsure-pitch grey line, Western note axis, Options menu |
| 17 Dec, 04:46 | `b3e2885` | Browser tool v14: Spectrum view, switchable with the pitch curve |
| 17 Dec, 08:17 | `0459108` | Browser tool v15: tanpura-aware Sa (drone detector + drone Sa) |
| 17 Dec, 08:18 | `d2bb512` | Log pitch tracker tests (grey line, FCPE, CREPE, Durga bansuri) and test-set plan |
| 17 Dec, 08:19 | `45a2ac8` | Merge remote-tracking branch 'origin/feature/browser_tool' into feature/browser_tool |
| 17 Dec, 09:02 | `7f214f6` | Devanagari mandra marks: nukta after the consonant instead of a trailing Latin dot |
| 17 Dec, 09:02 | `33e7532` | Browser page: Devanagari mandra marks use the nukta (same fix as swar.py) |
| 18 Dec, 06:47 | `299cf95` | Browser tool v16: Sa on vocals (no-steady fallback uses drone/4th-5th rule; held swar with drone is not a second Sa) |
| 19 Dec, 05:47 | `39c9a1e` | Browser tool v17: no host-specific code or wording in the page |
| 19 Dec, 05:54 | `59c6464` | Browser tool v18: play the uploaded or recorded audio in step 1 right away; one player at a time |
| 19 Dec, 13:57 | `663af32` | Browser tool v19: record computer audio (desktop Chrome/Edge); step 1 extra inputs moved to Options |
| 19 Dec, 13:58 | `116af71` | Browser tool v20: YouTube player for listening only (step 1 Options) |
| 20 Dec, 08:35 | `ba7c14c` | Clean-up v0.5.0: Auto settings, noise learned from quiet gaps, noise floor setting |
| 21 Dec, 07:40 | `cf195fb` | Clean-up web page v1: choose any recording, Auto settings, live sliders, save the cleaned file |
| 21 Dec, 08:18 | `a260890` | Clean-up page v2: plain-language slider descriptions and Auto summary |
| 25 Dec, 18:26 | `301e594` | Layalab v1: taal and sam marking page with matra tracking in the browser |
| 25 Dec, 18:40 | `6b544d3` | Layalab v2: laya and matra count found without marks |
| 25 Dec, 19:02 | `fafcfac` | Layalab v3: Rupak listed first when it fits; stretches include their freer ends |
