# Layalab

Taal and sam marking page: open a recording, mark a sam, name the taal, and the matras of the whole recording are filled in. One self-contained HTML file, no libraries, nothing uploaded. A separate tool in the same suite as Swara Lab.

- `src/tracker.js`: stroke detection and matra tracking. `src/worker.js` runs it off the page. `src/app.js`, `src/index.html`: the page.
- `src/cycle.js`: finds the laya and the number of matras in the cycle with no marks. The page shows these stretches, offers the taals with that count, and starts the tracker from that laya.
- `src/open.js`: opens M4A recordings in 30-second pieces, so a phone never holds the whole unpacked stereo file. MP3, WAV and the rest are still opened in one go by the browser.
- `./build.sh` writes `dist/index.html`. Raise `VERSION` by 1 for every build handed over.
- New versions go to the `test/` folder of the public `layalab` repo first, and to its main page after the go-ahead. Recordings never go there.

## How the matras are found

1. Strokes: rise in level over 40 channels, scaled to the loudness around each moment.
2. From the first sam, the most likely run of matras is followed forward and back. The laya may only drift slowly, so fast tabla passages do not pull the count to another speed.
3. A later sam that falls on a whole number of cycles changes nothing. One that does not makes the matras before it be counted again. If that would need an unlikely laya, the page asks instead.
4. Matras are kept only where there is tabla.

A new section (shifted sam, new laya or new taal) is tracked on its own from its first sam.

Where the playing leaves the taal, the section stops and the next one starts with the sam where the taal comes back (`sec.gap` in the marks, `gaps` in the saved file, in seconds). No matras are shown in between. When a later sam doesn't fit, the page can make the gap itself: from where the tabla falls silent if it does, otherwise from the last whole cycles before that sam. That start is a guess, for the listener to correct.

## Checks

    node test/marks.js <track>          # tracker against the marked sams, audio as 22050 Hz mono .f32 files in $LAYALAB_AUDIO
    node test/cycles.js <wav files>     # cycles found, 16-bit mono 22050 Hz wav
    node test/page.js <recordings> <screenshots>   # the built page at phone size, needs playwright

Results on 2026-12-25, with all marked sams given: every sam lands on matra 1 in all four recordings (Durga live, 64 marks; three Yaman takes). With only the first sam: the three Yaman takes hold to the end; Durga holds through the tabla improvisation at 5:20 to 5:45 and slips from about 11:02, in the closing improvisation, where the laya rises quickly. A few sams marked there correct it.

Durga by Haldipur (live, taals confirmed by ear, sams not marked yet): runs started from five places in the Jhaptaal part agree on 99 to 100% of the matras; in the drut Teentaal part, 86% or more.

Cycles found without marks (first reading): 16 for each Yaman take, 9 for Durga (Hariprasad) until 9:35, 10 and then 16 (marked not sure) for Durga (Haldipur). In Bageshri (Rakesh Chaurasia, Zakir Hussain; Rupak confirmed by ear from about 22:32) v2 found the cycle but put 14 ahead of 7. v3 lists 7 first when 14 pulses go by faster than 140 a minute, and finds the start at 22:30. That rule rests on this one recording. Runs started from five places there agree on 96 to 100% of the matras; its sams are not marked yet. The thresholds were set on these same recordings, so new ones may do worse. A cycle longer than about 25 s cannot be found.

Not tested: vilambit, taals other than Teentaal and Matta taal against marked sams, a real phone.
