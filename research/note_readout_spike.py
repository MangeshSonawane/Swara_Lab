"""Spike: turn the pitch curve into a note sequence (swar readout), ornaments ignored.

Synthetic test: Durga phrases with meend, andolan, rests, plus tanpura and tabla; we know every
note's start, end and swar. Score: a detected note matches a true note if the swar (with octave)
is the same and the onsets are within 150 ms. Run: python3 research/note_readout_spike.py
"""
from __future__ import annotations
import sys, math
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tests")]
from swaralab import swar
from swaralab.pitch import track
import synth

SR = 44100
NAME = {1.0: 0, 9 / 8: 2, 4 / 3: 5, 3 / 2: 7, 5 / 3: 9, 2.0: 12}


def lead_events(sa_hz, seconds, rng, octave=2.0, fast=False):
    """As synth.lead_with_truth, but also returns the note events (start, end, semitone index)."""
    phrase = ["S", "R", "M", "P", "D", "P", "M", "R", "S", "-", "S", "P", "D", "S'", "D", "P", "S", "-",
              "R", "M", "P", "M", "R", "S", "-"]
    n = int(seconds * SR); f0 = np.zeros(n); pos, i, prev = 0, 0, 1.0; events = []
    while pos < n:
        note = phrase[i % len(phrase)]
        if note == "-":
            m = min(int(rng.uniform(0.3, 0.9) * SR), n - pos); pos, i = pos + m, i + 1; prev = 0; continue
        ratio = synth.DURGA[note]
        dur = (rng.uniform(0.18, 0.45) if fast else rng.uniform(0.4, 1.2)) * {"S": 2, "P": 1.5}.get(note, 1)
        m = min(int(dur * SR), n - pos); glide = min(int(0.10 * SR), m // 2)
        seg = np.full(m, ratio)
        if prev:
            seg[:glide] = np.geomspace(prev, ratio, glide)
        if note in ("R", "D") and m > SR // 2:
            seg *= 2 ** (25 * np.sin(2 * np.pi * 1.5 * np.arange(m) / SR) / 1200)
        f0[pos:pos + m] = seg
        events.append((pos / SR, (pos + m) / SR, NAME[ratio]))
        prev, pos, i = ratio, pos + m, i + 1
    t = np.arange(n) / SR
    f0 = sa_hz * octave * f0 * 2 ** (6 * np.sin(2 * np.pi * 5 * t) / 1200)
    phase = 2 * np.pi * np.cumsum(f0) / SR
    env = np.convolve((f0 > 0).astype(float), np.ones(int(0.02 * SR)) / int(0.02 * SR), mode="same")
    y = env * (np.sin(phase) + 0.45 * np.sin(2 * phase) + 0.2 * np.sin(3 * phase)) + 0.03 * env * rng.standard_normal(n)
    return y / np.max(np.abs(y)), events


def segment(times, hz, sa, swaras, tuning="just", tol=40.0, max_slope=500.0, min_dur=0.10, bridge=0.08):
    """Stable stretches near a raga swara -> notes [(start, end, index_from_madhya_sa)]."""
    g = swar.grid(tuning)
    c = 1200 * np.log2(hz / sa)
    slope = np.full(len(c), np.inf)
    slope[1:-1] = np.abs(c[2:] - c[:-2]) / (times[2:] - times[:-2])
    lab = np.full(len(c), -999)
    for i, ci in enumerate(c):
        if not np.isfinite(ci) or slope[i] > max_slope:
            continue
        o = math.floor(ci / 1200); best, bd = None, tol
        for oo in (o - 1, o, o + 1):
            for s in swaras:
                d = abs(ci - (oo * 1200 + g[s]))
                if d <= bd:
                    best, bd = oo * 12 + s, d
        if best is not None:
            lab[i] = best
    notes = []
    i = 0
    while i < len(lab):
        if lab[i] == -999:
            i += 1; continue
        j = i
        while j + 1 < len(lab) and lab[j + 1] == lab[i]:
            j += 1
        notes.append([times[i], times[j] + 0.01, int(lab[i])])
        i = j + 1
    merged = []   # bridge short breaks inside one held note (still voiced in between)
    for nt in notes:
        if merged and merged[-1][2] == nt[2] and nt[0] - merged[-1][1] <= bridge:
            a, b = int(round((merged[-1][1] - times[0]) / 0.01)), int(round((nt[0] - times[0]) / 0.01))
            if np.all(np.isfinite(c[a:b])):
                merged[-1][1] = nt[1]; continue
        merged.append(nt)
    return [tuple(n) for n in merged if n[1] - n[0] >= min_dur]


def score(det, truth, tol=0.15):
    used, hits = set(), 0
    for (a, b, k) in det:
        for j, (ta, tb, tk) in enumerate(truth):
            if j not in used and tk == k and abs(ta - a) <= tol + 0.10:  # +100 ms: the glide into the note
                used.add(j); hits += 1; break
    p = hits / max(len(det), 1); r = hits / max(len(truth), 1)
    return p, r, (2 * p * r / (p + r) if p + r else 0)


def label(k, script="roman"):
    o, s = divmod(k, 12)
    return swar.label(s, o, script)


def readout(notes, gap=0.35):
    lines, cur, last = [], [], None
    for a, b, k in notes:
        if last is not None and a - last > gap:
            lines.append(" ".join(cur)); cur = []
        cur.append(label(k)); last = b
    lines.append(" ".join(cur))
    return lines


if __name__ == "__main__":
    sa = 164.81
    durga = [0, 2, 5, 7, 9]
    print("condition            P     R     F   (notes true/found)")
    for fast in (False, True):
        for drone, perc in ((0, 0), (0.35, 0), (0.35, 0.5)):
            F = []
            for seed in (1, 2):
                rng = np.random.default_rng(seed)
                lead, ev = lead_events(sa, 40, rng, fast=fast)
                y = lead.copy()
                if drone: y += drone * synth.tanpura(sa, SR, 40, rng)[: len(y)]
                if perc: y += perc * synth.tabla(sa, 40, rng)
                y = (0.5 * y / np.max(np.abs(y))).astype(np.float32)
                tr = track(y, SR, method="melodia")
                truth = [(a, b, k + 12) for a, b, k in ev]   # lead is an octave above Sa (octave=2.0)
                det = segment(tr.times, tr.hz, sa, durga)
                F.append(score(det, truth) + (len(truth), len(det)))
            m = np.mean([f[:3] for f in F], axis=0)
            name = f"{'fast' if fast else 'slow'} drone={drone} tabla={perc}"
            print(f"{name:20s} {m[0]:.2f}  {m[1]:.2f}  {m[2]:.2f}   ({F[0][3]}/{F[0][4]})")
    # show a readout for one case
    rng = np.random.default_rng(1)
    lead, ev = lead_events(sa, 20, rng)
    y = (0.5 * (lead + 0.35 * synth.tanpura(sa, SR, 20, rng)[: len(lead)]) ).astype(np.float32)
    tr = track(y, SR, method="melodia")
    det = segment(tr.times, tr.hz, sa, durga)
    print("\ntrue :", " ".join(label(k + 12) for _, _, k in ev))
    print("found:", " ".join(label(k) for _, _, k in det))
