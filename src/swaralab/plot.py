"""Interactive HTML view of a pitch curve on a swar axis, with synced audio playback.

One self-contained HTML file (plotly.js inlined). The audio is either referenced by a
relative path (default: keep the HTML next to the audio) or embedded (--embed-audio).
All drawing logic lives in the page's JavaScript, so the tuning (just / equal) and script
(Roman / Devanagari) can be switched in the page without recomputing anything.
"""
from __future__ import annotations

import base64
import json
import mimetypes
import os
from pathlib import Path

import numpy as np

from . import swar
from .pitch import PitchTrack

_TEMPLATE = Path(__file__).with_name("pitch_view.html")


def _plotly_js() -> str:
    from plotly.offline import get_plotlyjs
    return get_plotlyjs()


def build_html(track: PitchTrack, sa_hz: float, audio_path: str | os.PathLike, out_path: str | os.PathLike, *,
               title: str = "", tuning: str = "just", script: str = "roman",
               swaras: list[int] | None = None, swaras_source: str = "inferred",
               shaded: list[tuple[float, float, str]] | None = None,
               embed_audio: bool = False, info: list[str] | None = None) -> Path:
    out_path = Path(out_path)
    cents = swar.cents_above(track.hz, sa_hz)
    if swaras is None:
        swaras = swar.infer_swaras(cents, tuning)["swaras"]
    if embed_audio:
        mime = mimetypes.guess_type(str(audio_path))[0] or "audio/mpeg"
        src = f"data:{mime};base64," + base64.b64encode(Path(audio_path).read_bytes()).decode()
    else:
        src = os.path.relpath(Path(audio_path).resolve(), out_path.resolve().parent).replace(os.sep, "/")
    data = {
        "title": title,
        "t0": float(track.times[0]) if len(track.times) else 0.0,
        "hop": float(np.median(np.diff(track.times))) if len(track.times) > 1 else 0.01,
        "cents": [None if not np.isfinite(c) else round(float(c), 1) for c in cents],
        "sa_hz": sa_hz,
        "sa_title": swar.sa_title(sa_hz),
        "tuning": tuning,
        "script": script,
        "swaras": swaras,
        "swaras_source": swaras_source,
        "just": swar.JUST_CENTS,
        "equal": swar.EQUAL_CENTS,
        "roman": swar.ROMAN,
        "devanagari": swar.DEVANAGARI,
        "shaded": [list(s) for s in (shaded or [])],
        "method": track.method,
        "info": info or [],
    }
    html = _TEMPLATE.read_text(encoding="utf-8")
    html = (html.replace("/*PLOTLY*/", _plotly_js())
                .replace("/*DATA*/null", json.dumps(data, ensure_ascii=False, separators=(",", ":")))
                .replace("__AUDIO_SRC__", src)
                .replace("__TITLE__", _esc(title or "Pitch curve")))
    out_path.write_text(html, encoding="utf-8")
    return out_path


def _esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
