# Swara Lab

Open-source tools for Indian classical music practice. *(Working name.)*

**First tool: tonic (Sa) conversion.** It shifts a recording from one Sa to another without changing its tempo. For example, it can move a C# vocal piece to D# or E to play along on the flute.

Status: early prototype (command line + Python library). See [`docs/PROJECT_LOG.md`](docs/PROJECT_LOG.md) for decisions, tasks and progress. What changed in each version, and which bugs were fixed, is in [`CHANGELOG.md`](CHANGELOG.md).

## Quick start (Linux / WSL2 Ubuntu)

```bash
git clone https://github.com/MangeshSonawane/Swara_Lab.git
cd Swara_Lab
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
pytest -q                      # should report all tests passed
```

Convert a recording:

```bash
swaralab shift raag_yaman.wav --from C#3 --to D#3
swaralab shift vocal.wav --from C#3 --to E --formants   # keep the voice's natural timbre
swaralab shift flute.flac --from 140.2 --to D#3+10 -o practice.wav
```

- **Sa formats:**
  - note names: `C#3`, `Db3`, `E`; octave 3 is the default;
  - Hz: `138.6`;
  - a note plus or minus cents: `C#3+15`.
- **Octave folding:** the shift always goes to the nearest octave of the target Sa. So `C#4 → E3` is +3 semitones, not −9.
- **Formants:** `--formants` preserves formants. Use it for vocals; it's optional for instruments.
- **Engines:** the default is Rubber Band (R3 "finer" engine). `--engine signalsmith` is available for comparison.

### Detecting Sa

```bash
swaralab sa concert.mp3
# Sa ≈ E3 -7c   (164.20 Hz)   [use: --from E3-6.5]
# Confidence: high. 49 of 49 steady segments agree; Essentia agrees.
# Timeline:
#      0:00–2:00     no steady Sa (speech, silence, applause?)
#      2:00–14:00    Sa E3 -7c
#     14:00–15:00    no steady Sa (speech, silence, applause?)
# Music detected 1:59–14:01 (what --trim keeps).

swaralab shift concert.mp3 --to D#3             # --from omitted: Sa is detected automatically
swaralab shift concert.mp3 --to D#3 --trim      # ...and cut the talk/applause at start and end
swaralab sa concert.mp3 --start 2:00 --end 6:00 # only analyse part of the file
```

How detection works:
- **Segment voting.** The file is analysed in overlapping 30 s segments. Segments with a steady pitch (tanpura or a held lead) vote for a note. Speech, silence and applause don't vote, so announcements don't throw the result off.
- **Refinement.** The winning note is refined to about 1 cent using only the agreeing segments.
- **Essentia cross-check.** If Essentia is installed, it is run on the same agreeing audio as a cross-check.
- **Refuses to guess.** If Essentia disagrees, or the file seems to contain two different Sa values (e.g. two pieces), `sa` says so and `shift` refuses to guess. Use `--from`, or `--start`/`--end` to pick one part.
- **What `--trim` does.** It cuts only at the start and end: from where steady Sa first appears to where it last appears, with about 1 s of margin and short fades. Talk in the middle is shown in the timeline but kept. With `--start`/`--end`, those exact times are used instead.
- **Without Essentia.** Essentia is optional (`pip install -e ".[tonic]"`, AGPL-3.0). Without it there is no cross-check.
- **Octave.** The reported octave can be off by one. Conversion is unaffected, because it works on the note.
- **Single-method mode.** `--method essentia` or `--method spectral` runs a single method over the whole window, for comparison.

### Pitch curve

```bash
pip install -e ".[pitch]"                       # Essentia + Plotly
swaralab pitch concert.mp3                      # writes concert_pitch.html next to the audio
swaralab pitch concert.mp3 --sa C#-7 --swaras "nat bhairav" --embed-audio
swaralab pitch concert.mp3 --start 2:00 --end 4:00 --tuning equal --script devanagari --csv
```

Open the HTML in a browser: press play and a cursor follows the curve; click to jump; drag to pan, scroll to zoom.

- **Y axis:** cents above Sa, labelled with sargam (dot above = taar, dot below = mandra); Hz on the right. Gridlines at just-intonation positions (switch to equal tempered in the page).
- **Sa:** detected as for `sa`, or `--sa`. A note without an octave (`C#-7`) is placed in the octave that puts most of the melody in madhya saptak; `--sa-octave 3` fixes it.
- **Raga swaras:** inferred from where the melody holds notes, or given with `--swaras` (a raga name or `"S R m P D"`).
- **Talk** before and after the music is shaded and the curve hidden there (`--keep-talk` to show it).
- **Trackers:** `--tracker melodia` (default), `rmvpe`, `crepe`, `fcpe`, `pyin`. The extras need `pip install -e ".[trackers]"`.
- The HTML refers to the audio file by a relative path; keep them together, or use `--embed-audio`.

## Repository layout

| Path | Contents |
|---|---|
| `src/swaralab/` | The Python library and the `swaralab` command |
| `tests/` | Automated tests, including pitch accuracy in cents |
| `research/` | Notebooks and experiments: engine comparisons, listening tests |
| `app/` | The Windows + Android app (Phase 3) |
| `docs/` | Project log, dependency/licence register |

## Credits

Made by Mangesh Sonawane, with Claude (Anthropic) as co-author.

Thanks to:

- **Farhan Amin**, for the vocal recordings used in testing.
- **Kartik Deopujari**, for the violin recordings used in testing.

## Licence

GPL-3.0-or-later (see `LICENSE`). Third-party components and their licences are listed in [`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md).
