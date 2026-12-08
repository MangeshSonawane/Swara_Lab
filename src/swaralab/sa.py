"""Estimate the tonic (Sa) of a recording.

Two stages:
1. Coarse estimate: Essentia's TonicIndianArtMusic (Salamon, Gulati & Serra, ISMIR 2012),
   if Essentia is installed. Otherwise a numpy-only harmonic-sum search ('spectral').
2. Refinement to ~1 cent: the steady tanpura strings and long-held Sa produce sharp
   peaks in the long-term average spectrum. We search +/-40 cents around the coarse
   estimate for the frequency whose harmonic series best matches those peaks.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import numpy as np

_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
ANALYSIS_SR = 44100


@dataclass
class SaEstimate:
    hz: float
    method: str
    coarse_hz: float
    details: dict = field(default_factory=dict)

    @property
    def note(self) -> str:
        """Nearest equal-tempered note plus a cents offset, e.g. 'E3 +12c'."""
        midi = 69 + 12 * math.log2(self.hz / 440.0)
        n = round(midi)
        c = 100 * (midi - n)
        return f"{_NAMES[n % 12]}{n // 12 - 1} {c:+.0f}c"

    @property
    def spec(self) -> str:
        """A string accepted by `--from`, e.g. 'E3+12'."""
        midi = 69 + 12 * math.log2(self.hz / 440.0)
        n = round(midi)
        return f"{_NAMES[n % 12]}{n // 12 - 1}{100 * (midi - n):+.1f}"


def _to_mono_44k(audio: np.ndarray, sr: int) -> np.ndarray:
    x = audio.mean(axis=1) if audio.ndim == 2 else audio
    x = np.ascontiguousarray(x, dtype=np.float32)
    if sr != ANALYSIS_SR:
        from scipy.signal import resample_poly
        g = math.gcd(int(sr), ANALYSIS_SR)
        x = resample_poly(x, ANALYSIS_SR // g, int(sr) // g).astype(np.float32)
    return x


def _avg_log_spectrum(x: np.ndarray, sr: int, n_fft: int = 32768) -> tuple[np.ndarray, np.ndarray]:
    """Long-term average power spectrum (log), computed in a streaming way."""
    hop = n_fft // 2
    win = np.hanning(n_fft).astype(np.float32)
    acc = np.zeros(n_fft // 2 + 1)
    frames = 0
    for s in range(0, max(len(x) - n_fft, 0) + 1, hop):
        seg = x[s:s + n_fft]
        if len(seg) < n_fft:
            break
        acc += np.abs(np.fft.rfft(seg * win)) ** 2
        frames += 1
    if frames == 0:
        raise ValueError("recording too short for Sa estimation (need at least ~1 s)")
    freqs = np.fft.rfftfreq(n_fft, 1 / sr)
    return freqs, np.log(acc / frames + 1e-12)


def _harmonic_score(freqs, logspec, f0s, n_harm: int = 16) -> np.ndarray:
    """For each candidate f0: mean log-power at its harmonics, relative to a local baseline."""
    # Whiten: subtract a smoothed envelope so loud low frequencies don't dominate
    from scipy.ndimage import median_filter
    df = freqs[1] - freqs[0]
    env = median_filter(logspec, size=max(3, int(40 / df)) | 1)
    w = logspec - env
    score = np.zeros(len(f0s))
    for k in range(1, n_harm + 1):
        score += np.interp(k * f0s, freqs, w) / k ** 0.5
    return score


def _refine(freqs, logspec, coarse_hz: float, span_cents: float = 40, step: float = 0.25) -> tuple[float, float]:
    cents = np.arange(-span_cents, span_cents + step, step)
    f0s = coarse_hz * 2 ** (cents / 1200)
    s = _harmonic_score(freqs, logspec, f0s)
    i = int(np.argmax(s))
    # sharpness: peak height above the median of the search window
    return float(f0s[i]), float(s[i] - np.median(s))


def _coarse_spectral(freqs, logspec, fmin: float, fmax: float) -> float:
    """Numpy-only coarse estimate: strongest harmonic series in [fmin, fmax].

    A drone (Sa, Sa, low Sa, low Pa) makes Sa the strongest harmonic series;
    Pa's series is weaker. Without a drone it falls back on the most-held note,
    which in most performances is Sa, but not always.
    """
    f0s = fmin * 2 ** (np.arange(0, 1200 * math.log2(fmax / fmin), 2) / 1200)
    s = _harmonic_score(freqs, logspec, f0s)
    # The octave can be off by one (a series at f/2 shares every harmonic of f).
    # That doesn't matter for tonic conversion, which works on the note, not the octave.
    return float(f0s[int(np.argmax(s))])


def pitch_class_distance_cents(a_hz: float, b_hz: float) -> float:
    """Distance between two pitches ignoring octave, in cents (0..600)."""
    c = 1200 * math.log2(a_hz / b_hz)
    return abs((c + 600) % 1200 - 600)


def _has_essentia() -> bool:
    try:
        import essentia
        essentia.log.infoActive = False  # silence startup chatter (MusicExtractorSVM ...)
        return True
    except ImportError:
        return False


def estimate_sa(audio: np.ndarray, sample_rate: int, *, method: str = "auto",
                fmin: float = 100.0, fmax: float = 375.0, refine: bool = True,
                max_seconds: float | None = 900) -> SaEstimate:
    """Estimate Sa (Hz).

    method:
      'auto'     - run 'essentia' and 'spectral' and cross-check them (falls back to
                   'spectral' alone if Essentia isn't installed). details['agree'] says
                   whether both chose the same note (octave ignored).
      'essentia' - Essentia TonicIndianArtMusic + refinement.
      'spectral' - numpy-only harmonic-sum search + refinement.
    """
    x = _to_mono_44k(audio, sample_rate)
    if max_seconds and len(x) > max_seconds * ANALYSIS_SR:
        x = x[: int(max_seconds * ANALYSIS_SR)]
    freqs, logspec = _avg_log_spectrum(x, ANALYSIS_SR)

    def one(m: str) -> SaEstimate:
        if m == "essentia":
            _has_essentia()
            import essentia.standard as es
            coarse = float(es.TonicIndianArtMusic(minTonicFrequency=fmin, maxTonicFrequency=fmax)(x))
        elif m == "spectral":
            coarse = _coarse_spectral(freqs, logspec, fmin, fmax)
        else:
            raise ValueError("method must be 'auto', 'essentia' or 'spectral'")
        hz, sharp = (coarse, float("nan"))
        if refine:
            hz, sharp = _refine(freqs, logspec, coarse)
        return SaEstimate(hz=hz, method=m, coarse_hz=coarse,
                          details={"refine_shift_cents": 1200 * math.log2(hz / coarse),
                                   "peak_sharpness": sharp,
                                   "seconds_analysed": len(x) / ANALYSIS_SR})

    if method != "auto":
        return one(method)
    if not _has_essentia():
        est = one("spectral")
        est.details.update(agree=None, candidates=[est])
        return est

    ess, spec = one("essentia"), one("spectral")
    agree = pitch_class_distance_cents(ess.hz, spec.hz) < 50
    # When they agree, report Essentia's octave (it is constrained to [fmin, fmax] and
    # trained for this music) with the cents value refined around it.
    return replace(ess, method="auto",
                   details={**ess.details, "agree": agree, "candidates": [ess, spec]})
