"""Command line.

  swaralab sa INPUT [--start T] [--end T] [--method auto|essentia|spectral]
  swaralab shift INPUT --to D#3 [--from C#3 | --from auto] [--start T] [--end T] [--trim] [-o OUTPUT]
  swaralab pitch INPUT [--sa E3+12] [--swaras durga | "S R m P D"] [--start T] [--end T] [-o OUT.html]
  swaralab clean INPUT --audition [--start T] [--length S]      (try settings by ear on a clip)
  swaralab clean INPUT [--auto] [--hum 0..1] [--clicks 0..5] [--hiss 0..1] [--floor dB]
                                                                (clean the whole recording)

Times (T) are seconds or m:ss / h:mm:ss, e.g. 90, 1:30, 1:02:03.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np

from . import __version__
from .tonic import ENGINES, cents, convert, parse_pitch, shift_ratio


def _load(path: str):
    import soundfile as sf
    return sf.read(path, dtype="float32", always_2d=False)


def _time(text: str | None) -> float | None:
    if text is None:
        return None
    from .segments import parse_time
    return parse_time(text)


def _confidence_lines(est, analysis=None) -> tuple[list[str], bool]:
    """Return (lines, ok_to_convert)."""
    lines, ok = [], True
    agree = est.details.get("agree")
    mixed = analysis is not None and analysis.details.get("mixed")
    if mixed:
        from .sa import SaEstimate
        other = SaEstimate(hz=analysis.details["second_hz"], method="", coarse_hz=0)
        lines += [f"Confidence: LOW. This file seems to contain more than one Sa "
                  f"(mainly {est.note}, but also ~{other.note}). See the timeline.",
                  "  Analyse or convert each part separately with --start/--end."]
        ok = False
    if agree is False:
        a, b = est.details["candidates"]
        lines += ["Confidence: LOW. The two methods disagree:",
                  f"  essentia: {a.note} ({a.hz:.2f} Hz)   --from {a.spec}",
                  f"  spectral: {b.note} ({b.hz:.2f} Hz)   --from {b.spec}",
                  "  Often one of them has picked Pa (or Ma) instead of Sa. Check by ear."]
        ok = False
    elif ok:
        if analysis is not None:
            lines.append(f"Confidence: {'high' if agree else 'medium'}. "
                         f"{analysis.votes} of {analysis.steady_segments} steady segments agree"
                         + ("; Essentia agrees." if agree else
                            "; Essentia not installed, no cross-check." if agree is None else "."))
        elif agree is True:
            lines.append("Confidence: high (Essentia and spectral methods agree on the note).")
        elif agree is None and est.method == "auto":
            lines.append("Confidence: unchecked (Essentia not installed; spectral method only).")
    return lines, ok


def _report(est, analysis=None) -> bool:
    from .segments import fmt_time
    conf, ok = _confidence_lines(est, analysis)
    head = (f"Sa ≈ {est.note}   ({est.hz:.2f} Hz)   [use: --from {est.spec}]" if ok
            else f"Sa: UNCERTAIN (best guess {est.note})")
    print(head)
    for line in conf:
        print(line)
    if analysis is not None:
        a, b = analysis.window
        if (a, b) != (0.0, analysis.duration):
            print(f"Analysed {fmt_time(a)}–{fmt_time(b)} of {fmt_time(analysis.duration)}.")
        print("Timeline:")
        for s0, s1, d in analysis.timeline():
            print(f"  {fmt_time(s0):>7}–{fmt_time(s1):<7}  {d}")
        print(f"Music detected {fmt_time(analysis.music_start)}–{fmt_time(analysis.music_end)}"
              f" (what --trim keeps).")
    print("Note: the octave may be off by one. It doesn't affect `shift`, which works on the note.")
    return ok


def _sa(args: argparse.Namespace) -> None:
    audio, sr = _load(args.input)
    start, end = _time(args.start), _time(args.end)
    if args.method == "auto":
        from .segments import analyse
        an = analyse(audio, sr, start=start, end=end)
        _report(an.estimate, an)
    else:
        from .sa import estimate_sa
        a = int((start or 0) * sr)
        b = int(end * sr) if end is not None else None
        _report(estimate_sa(audio[a:b], sr, method=args.method))


def _fade(y: np.ndarray, sr: int, seconds: float = 0.3) -> np.ndarray:
    n = min(int(seconds * sr), len(y) // 2)
    if n <= 0:
        return y
    ramp = np.linspace(0, 1, n, dtype=np.float32)
    if y.ndim == 2:
        ramp = ramp[:, None]
    y = y.copy()
    y[:n] *= ramp
    y[-n:] *= ramp[::-1]
    return y


def _shift(args: argparse.Namespace) -> None:
    import soundfile as sf
    from .segments import fmt_time

    audio, sr = _load(args.input)
    start, end = _time(args.start), _time(args.end)
    analysis = None
    if args.source in (None, "auto") or args.trim:
        from .segments import analyse
        analysis = analyse(audio, sr, start=start, end=end)
    if args.source in (None, "auto"):
        if not _report(analysis.estimate, analysis):
            sys.exit("Not converting: Sa is uncertain. Re-run with --from (and/or --start/--end).")
        src = analysis.estimate.hz
    else:
        src = parse_pitch(args.source)

    if args.trim:
        t0 = start if start is not None else analysis.music_start
        t1 = end if end is not None else analysis.music_end
        audio = _fade(audio[int(t0 * sr):int(t1 * sr)], sr)
        print(f"Trimming to {fmt_time(t0)}–{fmt_time(t1)}.")

    dst = parse_pitch(args.target)
    ratio = shift_ratio(src, dst, nearest_octave=not args.exact_octave)
    out = args.output or Path(args.input).with_name(
        f"{Path(args.input).stem}_to_{args.target.replace('#', 's')}.wav")
    print(f"Sa {src:.2f} Hz -> {src * ratio:.2f} Hz  ({cents(ratio):+.1f} cents)")
    y = convert(audio, sr, ratio, engine=args.engine, preserve_formants=args.formants)
    sf.write(out, y, sr)
    print(f"Wrote {out}")


def _pitch(args: argparse.Namespace) -> None:
    from . import swar
    from .pitch import TRACKERS, available_tracker, track
    from .plot import build_html
    from .segments import analyse, fmt_time

    audio, sr = _load(args.input)
    duration = len(audio) / sr
    start, end = _time(args.start), _time(args.end)
    a = max(0.0, start or 0.0)
    b = min(duration, end if end is not None else duration)
    info: list[str] = []

    analysis = None
    if args.sa is None or not args.keep_talk:
        analysis = analyse(audio, sr, start=start, end=end)
    import re
    sa_given_octave = args.sa is not None and not re.fullmatch(
        r"\s*[A-Ga-g][#bB]?\s*([+-]\d+(\.\d+)?)?\s*", args.sa)  # a note without octave: place it
    if args.sa is not None:
        sa_hz = parse_pitch(args.sa)
    else:
        est = analysis.estimate
        _, ok = _confidence_lines(est, analysis)
        sa_hz = est.hz
        if not ok:
            print(f"Warning: Sa is uncertain (best guess {est.note}). The plot uses it anyway; "
                  f"check it, and pass --sa if it is wrong.")
            info.append("Sa uncertain: check it, or pass --sa")

    shaded: list[tuple[float, float, str]] = []
    if analysis is not None and not args.keep_talk:
        if analysis.music_start - a > 1.0:
            shaded.append((a, analysis.music_start, "no music (talk?)"))
        if b - analysis.music_end > 1.0:
            shaded.append((analysis.music_end, b, "no music (applause/talk?)"))

    method = args.tracker if args.tracker != "auto" else available_tracker()
    print(f"Tracking pitch with {method} ...", flush=True)
    x = audio[int(a * sr):int(b * sr)]
    tr = track(x, sr, method=method, device=args.device, offset=a, voicing=args.voicing)
    for s0, s1, _ in shaded:
        tr.hz[(tr.times >= s0) & (tr.times < s1)] = np.nan

    if sa_given_octave:
        pass
    elif args.sa_octave is not None:
        sa_hz = swar.fold_sa(sa_hz, args.sa_octave)
    else:
        sa_hz, octv = swar.place_sa(sa_hz, tr.hz)
        info.append(f"madhya Sa placed in octave {octv} to fit the melody (--sa-octave to change)")
    print(swar.sa_title(sa_hz))

    if args.swaras:
        swaras, source = swar.parse_swaras(args.swaras), "given"
    else:
        inf = swar.infer_swaras(swar.cents_above(tr.hz, sa_hz), args.tuning)
        swaras, source = inf["swaras"], "inferred"
    print("Swaras: " + " ".join(swar.ROMAN[i] for i in swaras) + f" ({source})")

    out = Path(args.output) if args.output else Path(args.input).with_name(Path(args.input).stem + "_pitch.html")
    title = args.title or Path(args.input).stem
    if args.csv:
        csv = out.with_suffix(".csv")
        c = swar.cents_above(tr.hz, sa_hz)
        with open(csv, "w", encoding="utf-8") as f:
            f.write("time_s,hz,cents_above_sa,swar,confidence\n")
            for t, h, ci, lab, cf in zip(tr.times, tr.hz, c, swar.nearest_labels(c, args.tuning), tr.confidence):
                f.write(f"{t:.2f},{'' if not np.isfinite(h) else f'{h:.2f}'},"
                        f"{'' if not np.isfinite(ci) else f'{ci:.1f}'},{lab},{cf:.3f}\n")
        print(f"Wrote {csv}")
    build_html(tr, sa_hz, args.input, out, title=title, tuning=args.tuning, script=args.script,
               swaras=swaras, swaras_source=source, shaded=shaded, embed_audio=args.embed_audio, info=info)
    voiced = float(np.isfinite(tr.hz).mean()) if len(tr.hz) else 0.0
    print(f"Analysed {fmt_time(a)}–{fmt_time(b)}; pitch found in {100 * voiced:.0f}% of frames.")
    print(f"Wrote {out}" + ("" if args.embed_audio else "  (keep it next to the audio file, or use --embed-audio)"))


def _clean(args) -> None:
    import time
    from pathlib import Path
    from . import clean
    from .segments import fmt_time
    given = {k: getattr(args, k) for k in ("hum", "clicks", "hiss", "floor") if getattr(args, k) is not None}
    st = clean.Settings(**given).validate()
    src = Path(args.input)
    t0 = time.time()
    x, sr = clean.load_audio(src)
    print(f"Read {src.name}: {fmt_time(len(x) / sr)}, {sr} Hz, {x.shape[1]} channel(s).")
    an = clean.analyse(x, sr)
    h = an.hum
    print(f"Hum: {h.mains_hz:.0f} Hz (measured {h.f0} Hz), harmonics {h.harmonics}" if h.harmonics else "Hum: none found")
    hint = clean.speed_hint(h)
    if hint:
        print("Speed: " + hint)
    auto = None
    if args.audition or args.auto:
        auto = clean.suggest(x, an)
        a_st, why = auto["settings"], auto["why"]
        print(f"Auto: hum {a_st['hum']}, clicks {a_st['clicks']}, hiss {a_st['hiss']}, floor {a_st['floor']:+.0f} dB. "
              + " ".join(why[k] for k in ("hum", "clicks", "hiss")))
        if args.auto:   # suggestions, except where a setting was given on the command line
            st = clean.Settings(**{**a_st, **given}).validate()
    if not clean.have_ffmpeg() and st.clicks:
        print("FFmpeg not found: click removal is skipped (install it with 'sudo apt install ffmpeg').")
        st.clicks = 0
    stem = src.with_name(src.stem)
    if args.audition:
        start = _time(args.start)
        if start is None:   # default: a third of the way in, past any announcement
            start = len(x) / sr / 3
        out = Path(args.output) if args.output else Path(f"{stem}_clean_audition.html")
        rep = clean.build_audition(x, an, start, args.length, src.name, out, title=args.title or src.stem,
                                   version=__version__, defaults=st, auto=auto)
        a, b = rep["clip"]
        print(f"Clip {fmt_time(a)}-{fmt_time(b)}. Click repairs per minute by level: {rep['click_events']}")
        print(f"Wrote {out}  (open it in a browser, try the sliders, then copy the command at the bottom)")
        return
    import soundfile as sf
    out = Path(args.output) if args.output else Path(f"{stem}_clean.flac")
    rem = out.with_name(out.stem.replace("_clean", "") + "_removed.flac")
    if out.resolve() == src.resolve():
        raise SystemExit("Refusing to overwrite the original.")
    print(f"Cleaning with hum {st.hum}, clicks {st.clicks}, hiss {st.hiss}, noise floor {st.floor:+.0f} dB ...")
    with sf.SoundFile(out, "w", sr, x.shape[1], subtype="PCM_24", format="FLAC") as fo, \
            (sf.SoundFile(rem, "w", sr, x.shape[1], subtype="PCM_24", format="FLAC")
             if not args.no_removed else _Null()) as fr:
        for s, y in clean.process_file(x, an, st, progress=lambda p: print(f"  {p * 100:3.0f} %", end="\r")):
            fo.write(np.clip(y, -1, 1))
            if not args.no_removed:
                fr.write(x[s:s + len(y)] - y)
    outputs = {"cleaned": out.name}
    if not args.no_removed:
        outputs["removed"] = rem.name
    js = out.with_suffix(".json")
    clean.write_json(js, clean.settings_record(st, an, src.name, __version__, outputs, auto))
    print(f"Wrote {out}" + ("" if args.no_removed else f", {rem.name}") + f" and {js.name}  ({time.time() - t0:.0f} s)")


class _Null:
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="swaralab", description="Swara Lab tools")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(required=True)
    time_help = "seconds or m:ss, e.g. 90 or 1:30"

    a = sub.add_parser("sa", help="estimate the tonic (Sa) of a recording")
    a.add_argument("input", help="audio file")
    a.add_argument("--start", help=f"analyse from this time ({time_help})")
    a.add_argument("--end", help=f"analyse up to this time ({time_help})")
    a.add_argument("--method", choices=("auto", "essentia", "spectral"), default="auto",
                   help="auto = segment voting + Essentia cross-check (default); "
                        "essentia/spectral = one method over the whole window")
    a.set_defaults(func=_sa)

    s = sub.add_parser("shift", help="change the tonic (Sa) of a recording")
    s.add_argument("input", help="audio file (wav, flac, ogg, mp3)")
    s.add_argument("--from", dest="source", default=None,
                   help="current Sa, e.g. C#3, 138.6, C#3+15. Omit (or 'auto') to detect it")
    s.add_argument("--to", dest="target", required=True, help="new Sa, e.g. D#3, E, 164.8")
    s.add_argument("--start", help=f"use audio from this time for Sa detection ({time_help})")
    s.add_argument("--end", help=f"use audio up to this time for Sa detection ({time_help})")
    s.add_argument("--trim", action="store_true",
                   help="cut the output to the music: --start/--end if given, otherwise "
                        "the detected start/end of the music (leading/trailing talk removed)")
    s.add_argument("-o", "--output", help="output wav (default: <input>_to_<target>.wav)")
    s.add_argument("--exact-octave", action="store_true",
                   help="don't fold the target to the octave nearest the source")
    s.add_argument("--engine", choices=ENGINES, default="rubberband", help="pitch-shift library")
    s.add_argument("--formants", action="store_true",
                   help="preserve formants (recommended for vocals; rubberband only)")
    s.set_defaults(func=_shift)

    from .pitch import TRACKERS
    c = sub.add_parser("pitch", help="draw the pitch curve on a swar axis (interactive HTML with audio)")
    c.add_argument("input", help="audio file (wav, flac, ogg, mp3)")
    c.add_argument("--sa", help="Sa, e.g. E3, C#3+12, 164.8. Omit to detect it")
    c.add_argument("--sa-octave", type=int, default=None,
                   help="octave of madhya Sa, e.g. 3 for E3. Default: the octave that puts most "
                        "of the melody in madhya saptak")
    c.add_argument("--swaras", help="raga swaras to emphasise: a raga name (e.g. durga) or "
                                    "'S R m P D'. Omit to infer them from the recording")
    c.add_argument("--tuning", choices=("just", "equal"), default="just", help="gridline positions")
    c.add_argument("--script", choices=("roman", "devanagari"), default="roman", help="swar names")
    c.add_argument("--tracker", choices=("auto",) + TRACKERS, default="auto", help="pitch tracker")
    c.add_argument("--voicing", type=float, default=None,
                   help="melodia only: how readily notes count as melody (default 1.4; "
                        "lower = fewer accompaniment notes but more gaps)")
    c.add_argument("--device", help="cpu or cuda (default: cuda if available)")
    c.add_argument("--start", help=f"from this time ({time_help})")
    c.add_argument("--end", help=f"up to this time ({time_help})")
    c.add_argument("--keep-talk", action="store_true",
                   help="don't hide the curve where no music is detected at the start/end")
    c.add_argument("--embed-audio", action="store_true", help="put the audio inside the HTML file")
    c.add_argument("--csv", action="store_true", help="also write the curve as CSV")
    c.add_argument("--title", help="page title (default: file name)")
    c.add_argument("-o", "--output", help="output HTML (default: <input>_pitch.html)")
    c.set_defaults(func=_pitch)

    from .clean import DEFAULTS, FLOOR_RANGE
    k = sub.add_parser("clean", help="remove hum, clicks and hiss from an old recording (nothing is trimmed)")
    k.add_argument("input", help="audio file (wav, flac, mp3; m4a etc. with FFmpeg)")
    k.add_argument("--audition", action="store_true",
                   help="write an HTML page to try the settings by ear on a clip, instead of cleaning")
    k.add_argument("--start", help=f"audition clip start ({time_help}; default: a third of the way in)")
    k.add_argument("--length", type=float, default=30.0, help="audition clip length in seconds (default 30)")
    k.add_argument("--auto", action="store_true",
                   help="use the suggested settings for this recording (any setting given below still wins)")
    k.add_argument("--hum", type=float, default=None, help=f"hum removal 0..1 (default {DEFAULTS['hum']})")
    k.add_argument("--clicks", type=int, default=None,
                   help=f"click removal level 0 (off) to 5 (most sensitive) (default {DEFAULTS['clicks']})")
    k.add_argument("--hiss", type=float, default=None, help=f"hiss reduction 0..1 (default {DEFAULTS['hiss']})")
    k.add_argument("--floor", type=float, default=None,
                   help=f"noise floor in dB, {FLOOR_RANGE[0]:+.0f}..{FLOOR_RANGE[1]:+.0f}: higher treats more as hiss (default 0)")
    k.add_argument("--no-removed", action="store_true", help="don't write the removed-part file")
    k.add_argument("--title", help="audition page title (default: file name)")
    k.add_argument("-o", "--output", help="output file (default: <input>_clean.flac or <input>_clean_audition.html)")
    k.set_defaults(func=_clean)

    args = p.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
