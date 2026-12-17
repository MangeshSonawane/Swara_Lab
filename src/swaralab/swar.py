"""Swar scale: Hz <-> cents above Sa, sargam names, octave marks, swara inference.

Naming (Roman, the default): S r R g G m M P d D n N
  lower case = komal (r g d n) and shuddh Ma (m); upper case = shuddh, and tivra Ma (M).
Octaves (Bhatkhande style): taar = dot above, ati-taar = two dots above;
  mandra = dot below, ati-mandra = two dots below; madhya = no mark.
"""
from __future__ import annotations

import math

import numpy as np

ROMAN = ["S", "r", "R", "g", "G", "m", "M", "P", "d", "D", "n", "N"]
# Devanagari: komal with the low line (U+0952), tivra Ma with the vertical line above (U+0951)
DEVANAGARI = ["सा", "रे॒", "रे", "ग॒", "ग", "म", "म॑", "प", "ध॒", "ध", "नि॒", "नि"]

# Just-intonation ratios commonly used for Hindustani swaras (5-limit).
JUST_RATIOS = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 16 / 9, 15 / 8]
JUST_CENTS = [1200 * math.log2(r) for r in JUST_RATIOS]
EQUAL_CENTS = [100.0 * i for i in range(12)]

# Combining marks for octave dots
_ABOVE = {1: "̇", 2: "̈"}
_BELOW = {1: "̣", 2: "̤"}

RAGAS = {  # a small starter table; --swaras covers everything else
    "bhupali": "S R G P D",
    "durga": "S R m P D",
    "yaman": "S R G M P D N",
    "bhairav": "S r G m P d N",
    "bhairavi": "S r g m P d n",
    "kafi": "S R g m P D n",
    "khamaj": "S R G m P D n N",
    "bilawal": "S R G m P D N",
    "todi": "S r g M P d N",
    "malkauns": "S g m d n",
    "nat bhairav": "S R G m P d N",
}

_NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def grid(tuning: str = "just") -> list[float]:
    if tuning not in ("just", "equal"):
        raise ValueError("tuning must be 'just' or 'equal'")
    return JUST_CENTS if tuning == "just" else EQUAL_CENTS


def cents_above(hz, sa_hz: float):
    """Cents above Sa; NaN stays NaN."""
    return 1200.0 * np.log2(np.asarray(hz, dtype=float) / sa_hz)


def label(index: int, octave: int = 0, script: str = "roman") -> str:
    """Name of swara `index` (0..11) in octave `octave` (0 madhya, +1 taar, -1 mandra, ...)."""
    names = ROMAN if script == "roman" else DEVANAGARI
    name = names[index]
    if octave == 0:
        return name
    n = min(abs(octave), 2)
    mark = (_ABOVE if octave > 0 else _BELOW)[n]
    if script == "roman" or octave > 0:
        return name + mark
    return _devanagari_below(name, n)


NUKTA = "\u093c"   # Devanagari dot below, drawn under the consonant by every Devanagari font
TIVRA = "\u0951"


def _devanagari_below(name: str, n: int) -> str:
    """Mandra / ati-mandra mark for a Devanagari swara name.

    A Latin dot below (U+0323) appended after the tivra line breaks the cluster
    (fonts draw a dotted circle for mandra Ma). The Devanagari nukta goes straight after
    the consonant and shapes cleanly in every font tested, komal line and vowel signs included.
    Ati-mandra adds a Latin dot below at the end, except for tivra Ma, which takes a second nukta.
    """
    base = name[0] + NUKTA + name[1:]
    if n == 1:
        return base
    if TIVRA in name:
        return name[0] + NUKTA + NUKTA + name[1:]
    return base + _BELOW[1]


def nearest(cents: float, tuning: str = "just", script: str = "roman") -> tuple[str, float]:
    """(swara label, offset in cents) for a pitch given in cents above Sa."""
    g = np.array(list(grid(tuning)) + [1200.0])
    octave = math.floor(cents / 1200)
    within = cents - 1200 * octave
    i = int(np.argmin(np.abs(g - within)))
    off = float(within - g[i])
    if i == 12:
        i, octave = 0, octave + 1
    return label(i, octave, script), off


def nearest_labels(cents: np.ndarray, tuning: str = "just", script: str = "roman") -> list[str]:
    """Hover text like 'P -14c' for every frame ('' where unvoiced)."""
    out = []
    for c in cents:
        if not np.isfinite(c):
            out.append("")
            continue
        name, off = nearest(float(c), tuning, script)
        out.append(f"{name} {off:+.0f}c")
    return out


def parse_swaras(text: str) -> list[int]:
    """'S R m P D' or 'SRmPD' or a raga name -> swara indices (0..11)."""
    t = text.strip()
    if t.lower() in RAGAS:
        t = RAGAS[t.lower()]
    tokens = t.split() if " " in t or "," in t else list(t)
    out = []
    for tok in tokens:
        tok = tok.strip(",'")
        if not tok:
            continue
        if tok not in ROMAN:
            raise ValueError(f"unknown swara {tok!r}; use {' '.join(ROMAN)} or a raga from: "
                             f"{', '.join(sorted(RAGAS))}")
        out.append(ROMAN.index(tok))
    if 0 not in out:
        out.insert(0, 0)
    return sorted(set(out))


def infer_swaras(cents: np.ndarray, tuning: str = "just", min_share: float = 0.035) -> dict:
    """Which of the 12 swaras the melody actually uses, from where it spends its time.

    Each voiced frame is assigned to the nearest swara (octave-folded). A swara counts as
    used when it holds at least `min_share` of the voiced time. Glides spread thinly over
    every position on the way, so they rarely cross the threshold; held notes do.
    Returns {'swaras': [indices], 'share': [12 floats]}.
    """
    c = np.asarray(cents, float)
    c = c[np.isfinite(c)]
    share = np.zeros(12)
    if len(c):
        g = np.array(list(grid(tuning)) + [1200.0])
        within = np.mod(c, 1200)
        idx = np.argmin(np.abs(within[:, None] - g[None, :]), axis=1) % 12
        # only count frames close to a swara (within 25 c): held notes, not glides
        dist = np.min(np.abs(within[:, None] - g[None, :]), axis=1)
        near = dist <= 25
        counts = np.bincount(idx[near], minlength=12).astype(float)
        share = counts / max(len(c), 1)
    used = [i for i in range(12) if share[i] >= min_share]
    if 0 not in used:
        used = [0] + used
    return {"swaras": used, "share": share.tolist()}


def note_name(hz: float) -> str:
    """'C#3+12' style: nearest equal-tempered note and cents offset."""
    midi = 69 + 12 * math.log2(hz / 440.0)
    n = round(midi)
    return f"{_NOTE_NAMES[n % 12]}{n // 12 - 1}{100 * (midi - n):+.0f}"


def sa_title(sa_hz: float) -> str:
    return f"Sa = {note_name(sa_hz)} ({sa_hz:.1f} Hz)"


def fold_sa(sa_hz: float, octave: int = 3) -> float:
    """Move Sa into the given scientific-pitch octave (C{octave} .. B{octave})."""
    c = 440.0 * 2 ** ((12 * (octave + 1) - 69) / 12)  # C of that octave
    lo = c * 2 ** (-0.5 / 12)  # half a semitone below C, so B-50c..C+50c don't flip
    while sa_hz < lo:
        sa_hz *= 2
    while sa_hz >= lo * 2:
        sa_hz /= 2
    return sa_hz


def place_sa(sa_hz: float, hz: np.ndarray) -> tuple[float, int]:
    """Choose the octave of Sa so that most of the melody lies in madhya saptak.

    Madhya is taken as [Sa - 200 c, 2 Sa - 200 c), so a melody that dips just below Sa
    (to Ni, say) still counts as madhya. Returns (Sa in Hz, scientific octave number).
    """
    f = np.asarray(hz, float)
    f = f[np.isfinite(f) & (f > 0)]
    best = (fold_sa(sa_hz, 3), 3, -1.0)
    if len(f) == 0:
        return best[0], best[1]
    lo_shift = 2 ** (-200 / 1200)
    for octave in range(1, 7):
        s = fold_sa(sa_hz, octave)
        share = float(((f >= s * lo_shift) & (f < 2 * s * lo_shift)).mean())
        if share > best[2] + 1e-9:
            best = (s, octave, share)
    return best[0], best[1]
