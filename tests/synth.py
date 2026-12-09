"""Synthetic Indian-classical test signals with a known Sa.

Not musically beautiful, but they have the features that matter for Sa detection:
a plucked tanpura-like drone (Pa/Sa/Sa/Sa-low cycle), a lead line in a raga that
spends most time near Sa and Pa, with meend (glides) and andolan (slow vibrato).
"""
from __future__ import annotations

import numpy as np

# Raag Durga (S R M P D) as just-intonation ratios over Sa
DURGA = {"S": 1.0, "R": 9 / 8, "M": 4 / 3, "P": 3 / 2, "D": 5 / 3, "S'": 2.0}


def _pluck(f: float, sr: int, dur: float, n_harm: int = 25, rng=None) -> np.ndarray:
    t = np.arange(int(dur * sr)) / sr
    y = np.zeros_like(t)
    for k in range(1, n_harm + 1):
        # tanpura 'jawari' gives strong upper harmonics with slow decay
        amp = (1 / k ** 0.7) * (1 + 0.3 * np.sin(k))
        y += amp * np.exp(-t * (0.6 + 0.08 * k)) * np.sin(2 * np.pi * k * f * t + (rng.uniform(0, 6.28) if rng is not None else 0))
    return y


def tanpura(sa_hz: float, sr: int, seconds: float, rng) -> np.ndarray:
    """Cycle: Pa (lower octave), Sa, Sa, Sa (lower octave), ~0.6 s apart."""
    out = np.zeros(int(seconds * sr) + 4 * sr)
    strings = [sa_hz * 3 / 4, sa_hz, sa_hz, sa_hz / 2]
    t, i = 0.0, 0
    while t < seconds:
        f = strings[i % 4] * 2 ** (rng.normal(0, 2) / 1200)  # strings tuned within ~2 cents
        p = _pluck(f, sr, 4.0, rng=rng)
        s = int(t * sr)
        out[s:s + len(p)] += p
        t += 0.6 + rng.uniform(-0.03, 0.03)
        i += 1
    out = out[: int(seconds * sr)]
    return out / np.max(np.abs(out))


def melody(sa_hz: float, sr: int, seconds: float, rng, octave: float = 2.0,
           phrase: list[str] | None = None) -> np.ndarray:
    """Flute-like lead: notes from Durga, glides between them, andolan on some notes."""
    phrase = phrase or ["S", "R", "M", "P", "D", "P", "M", "R", "S", "S", "P", "D", "S'", "D", "P", "S"]
    weights = {"S": 3, "P": 2}
    n = int(seconds * sr)
    f0 = np.empty(n)
    pos, i = 0, 0
    prev = DURGA[phrase[0]]
    while pos < n:
        note = phrase[i % len(phrase)]
        ratio = DURGA[note]
        dur = rng.uniform(0.4, 1.2) * weights.get(note, 1)
        m = min(int(dur * sr), n - pos)
        glide = min(int(0.12 * sr), m)
        seg = np.full(m, ratio)
        seg[:glide] = np.geomspace(prev, ratio, glide)  # meend
        if note in ("R", "D") and m > sr // 2:  # andolan
            tt = np.arange(m) / sr
            seg *= 2 ** (25 * np.sin(2 * np.pi * 1.5 * tt) / 1200)
        f0[pos:pos + m] = seg
        prev, pos, i = ratio, pos + m, i + 1
    f0 = sa_hz * octave * f0 * 2 ** (6 * np.sin(2 * np.pi * 5 * np.arange(n) / sr) / 1200)  # small vibrato
    phase = 2 * np.pi * np.cumsum(f0) / sr
    y = np.sin(phase) + 0.35 * np.sin(2 * phase) + 0.15 * np.sin(3 * phase)
    y += 0.02 * rng.standard_normal(n)  # breath noise
    return y / np.max(np.abs(y))


def speechlike(seconds: float, sr: int = 44100, seed: int = 0) -> np.ndarray:
    """Crude talking: syllables with wandering f0 (90-220 Hz), formant-shaped harmonics,
    pauses and background noise. Stands in for announcements/chatter."""
    rng = np.random.default_rng(seed)
    n = int(seconds * sr)
    y = np.zeros(n)
    pos = 0
    while pos < n:
        m = min(int(rng.uniform(0.12, 0.35) * sr), n - pos)
        f0 = rng.uniform(90, 220) * 2 ** (np.linspace(0, rng.uniform(-300, 300), m) / 1200)
        ph = 2 * np.pi * np.cumsum(f0) / sr
        f1, f2 = rng.uniform(300, 800), rng.uniform(900, 2300)
        s = np.zeros(m)
        for k in range(1, 30):
            fk = k * f0.mean()
            s += (np.exp(-((fk - f1) / 200) ** 2) + 0.6 * np.exp(-((fk - f2) / 300) ** 2) + 0.05) * np.sin(k * ph)
        y[pos:pos + m] = s * np.hanning(m)
        pos += m + int(rng.uniform(0.03, 0.4) * sr)
    y += 0.05 * rng.standard_normal(n) * np.repeat(rng.uniform(0, 1, n // sr + 1), sr)[:n]
    return (0.5 * y / np.max(np.abs(y))).astype(np.float32)


def performance(sa_hz: float, sr: int = 44100, seconds: float = 60.0, *, drone: bool = True,
                drone_level: float = 0.35, seed: int = 0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    y = melody(sa_hz, sr, seconds, rng)
    if drone:
        y = y + drone_level * tanpura(sa_hz, sr, seconds, rng)
    return (0.5 * y / np.max(np.abs(y))).astype(np.float32)


def applause(seconds: float, sr: int = 44100, seed: int = 0) -> np.ndarray:
    """Clapping: random short noise bursts (~30 claps/s), no pitch."""
    rng = np.random.default_rng(seed)
    n = int(seconds * sr)
    clicks = (rng.random(n) < 30 / sr).astype(float)
    env = np.convolve(clicks, np.exp(-np.arange(int(0.03 * sr)) / (0.005 * sr)))[:n]
    y = env * rng.standard_normal(n)
    return (0.5 * y / (np.max(np.abs(y)) + 1e-9)).astype(np.float32)


# --- pitch-curve test signals: lead with a known f0, plus tabla-like strokes -----------------
_SR = 44100


def lead_with_truth(sa_hz: float, seconds: float, rng, octave: float = 2.0):
    """Bansuri-like lead (as tests/synth.melody) plus rests; returns audio and true f0 (0 = rest)."""
    phrase = ["S", "R", "M", "P", "D", "P", "M", "R", "S", "-", "S", "P", "D", "S'", "D", "P", "S", "-"]
    n = int(seconds * _SR)
    f0 = np.zeros(n)
    pos, i, prev = 0, 0, 1.0
    while pos < n:
        note = phrase[i % len(phrase)]
        if note == "-":  # breath / rest
            m = min(int(rng.uniform(0.3, 0.9) * _SR), n - pos)
            pos, i = pos + m, i + 1
            continue
        ratio = DURGA[note]
        dur = rng.uniform(0.4, 1.2) * {"S": 3, "P": 2}.get(note, 1)
        m = min(int(dur * _SR), n - pos)
        glide = min(int(0.12 * _SR), m)
        seg = np.full(m, ratio)
        if prev:
            seg[:glide] = np.geomspace(prev, ratio, glide)  # meend
        if note in ("R", "D") and m > _SR // 2:  # andolan
            seg *= 2 ** (25 * np.sin(2 * np.pi * 1.5 * np.arange(m) / _SR) / 1200)
        f0[pos:pos + m] = seg
        prev, pos, i = ratio, pos + m, i + 1
    t = np.arange(n) / _SR
    f0 = sa_hz * octave * f0 * 2 ** (6 * np.sin(2 * np.pi * 5 * t) / 1200)
    phase = 2 * np.pi * np.cumsum(f0) / _SR
    env = (f0 > 0).astype(float)
    k = int(0.02 * _SR)  # 20 ms attack/release so rests are clean
    env = np.convolve(env, np.ones(k) / k, mode="same")
    y = env * (np.sin(phase) + 0.45 * np.sin(2 * phase) + 0.2 * np.sin(3 * phase))
    y += 0.03 * env * rng.standard_normal(n)  # breath noise
    return y / np.max(np.abs(y)), f0


def tabla(sa_hz: float, seconds: float, rng, bpm: float = 80.0) -> np.ndarray:
    """Crude tabla: tuned dayan strokes at Sa (pitched, short), bayan 'ge' with a pitch bend."""
    n = int(seconds * _SR)
    y = np.zeros(n + _SR)
    beat = 60.0 / bpm / 2
    t = 0.0
    while t < seconds:
        i = int(t * _SR)
        tt = np.arange(int(0.4 * _SR)) / _SR
        if rng.random() < 0.6:  # dayan: Sa (the drum is tuned to Sa) + inharmonic partials
            s = sum(a * np.sin(2 * np.pi * sa_hz * 2 * r * tt) for a, r in ((1, 1), (0.6, 2), (0.4, 3), (0.3, 2.8)))
            s = s * np.exp(-tt * 12)
        else:  # bayan: low, bending down
            f = 90 * 2 ** (np.linspace(0, -0.3, len(tt)))
            s = np.sin(2 * np.pi * np.cumsum(f) / _SR) * np.exp(-tt * 6)
        s += 0.3 * rng.standard_normal(len(tt)) * np.exp(-tt * 60)  # stroke noise
        y[i:i + len(s)] += s * rng.uniform(0.6, 1.0)
        t += beat * rng.choice([1, 1, 0.5, 2])
    return y[:n] / np.max(np.abs(y))


def make_mix(sa_hz: float, seconds: float, seed: int, *, drone=0.35, perc=0.5):
    rng = np.random.default_rng(seed)
    lead, f0 = lead_with_truth(sa_hz, seconds, rng)
    y = lead.copy()
    if drone:
        y += drone * tanpura(sa_hz, _SR, seconds, rng)[: len(y)]
    if perc:
        y += perc * tabla(sa_hz, seconds, rng)
    y = (0.5 * y / np.max(np.abs(y))).astype(np.float32)
    truth_t = np.arange(0, seconds, 0.01)
    truth = f0[np.minimum((truth_t * _SR).astype(int), len(f0) - 1)]
    return y, truth_t, truth
