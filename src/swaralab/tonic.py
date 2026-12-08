"""Tonic (Sa) conversion: shift a recording from one Sa to another, keeping tempo."""
from __future__ import annotations

import math
import re

import numpy as np

# Equal-tempered note names, with A4 = 440 Hz. Sa values in the
# C#3-E3 / C#4-E4 range are the main use case.
_NOTE_INDEX = {"C": 0, "C#": 1, "DB": 1, "D": 2, "D#": 3, "EB": 3, "E": 4,
               "F": 5, "F#": 6, "GB": 6, "G": 7, "G#": 8, "AB": 8, "A": 9,
               "A#": 10, "BB": 10, "B": 11}


def parse_pitch(text: str, default_octave: int = 3) -> float:
    """Return a frequency in Hz.

    Accepts: '146.8' or '146.8hz' (Hz); 'D#', 'D#3', 'Eb4' (note names);
    an optional cents offset such as 'D#3+20' or 'E-15'.
    """
    t = text.strip().upper().replace("HZ", "")
    try:
        return float(t)
    except ValueError:
        pass
    m = re.fullmatch(r"([A-G][#B]?)(-?\d)?([+-]\d+(?:\.\d+)?)?", t)
    if not m or m.group(1) not in _NOTE_INDEX:
        raise ValueError(f"Can't read pitch {text!r}; use e.g. 'D#3', 'E', '155.6' or 'C#3+20'")
    octave = int(m.group(2)) if m.group(2) else default_octave
    cents = float(m.group(3)) if m.group(3) else 0.0
    midi = 12 * (octave + 1) + _NOTE_INDEX[m.group(1)]
    return 440.0 * 2 ** ((midi - 69) / 12 + cents / 1200)


def shift_ratio(source_sa_hz: float, target_sa_hz: float, *, nearest_octave: bool = True) -> float:
    """Pitch ratio target/source. With nearest_octave, the target is folded to
    the octave closest to the source, so 'C#3 -> E' never becomes a 15-semitone jump."""
    r = target_sa_hz / source_sa_hz
    if nearest_octave:
        r = r / 2 ** round(math.log2(r))
    return r


def cents(ratio: float) -> float:
    return 1200 * math.log2(ratio)


ENGINES = ("rubberband", "signalsmith")


def convert(audio: np.ndarray, sample_rate: int, ratio: float, *,
            engine: str = "rubberband", preserve_formants: bool = False) -> np.ndarray:
    """Pitch-shift audio by `ratio`, keeping duration. audio: (frames,) or (frames, channels).

    engine: 'rubberband' (Rubber Band R3/Finer engine, GPL; default; formant option)
            'signalsmith' (Signalsmith Stretch via python-stretch, MIT; no formant option)
    """
    mono = audio.ndim == 1
    x = audio[:, None] if mono else audio
    x = np.ascontiguousarray(x.T, dtype=np.float32)  # (channels, frames)
    n = x.shape[1]

    if engine == "rubberband":
        from pylibrb import Option as O, RubberBandStretcher

        opts = O.PROCESS_OFFLINE | O.ENGINE_FINER | O.CHANNELS_TOGETHER
        if preserve_formants:
            opts |= O.FORMANT_PRESERVED
        st = RubberBandStretcher(int(sample_rate), x.shape[0], opts, 1.0, float(ratio))
        # Rubber Band takes at most get_process_size_limit() samples per call
        # (~12 s at 44.1 kHz), so feed long recordings in chunks.
        chunk = min(st.get_process_size_limit(), 1 << 16)
        st.set_max_process_size(chunk)
        starts = range(0, n, chunk)
        for i in starts:  # offline mode: study the whole file first
            st.study(np.ascontiguousarray(x[:, i:i + chunk]), final=i + chunk >= n)
        out = []
        for i in starts:
            st.process(np.ascontiguousarray(x[:, i:i + chunk]), final=i + chunk >= n)
            while (a := st.available()) > 0:
                out.append(st.retrieve(a))
        while (a := st.available()) > 0:
            out.append(st.retrieve(a))
        y = np.concatenate(out, axis=1) if out else np.zeros_like(x)
    elif engine == "signalsmith":
        if preserve_formants:
            raise ValueError("formant preservation needs engine='rubberband'")
        import python_stretch as ps

        st = ps.Signalsmith.Stretch()
        st.preset(x.shape[0], float(sample_rate))
        st.setTransposeFactor(float(ratio))
        y = st.process(x)
    else:
        raise ValueError(f"engine must be one of {ENGINES}")

    y = y[:, :n] if y.shape[1] >= n else np.pad(y, ((0, 0), (0, n - y.shape[1])))
    y = y.T
    return y[:, 0] if mono else y
