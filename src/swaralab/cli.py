"""Command line.

  swaralab sa INPUT [--start T] [--end T] [--method auto|essentia|spectral]
  swaralab shift INPUT --to D#3 [--from C#3 | --from auto] [--start T] [--end T] [--trim] [-o OUTPUT]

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

    args = p.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
