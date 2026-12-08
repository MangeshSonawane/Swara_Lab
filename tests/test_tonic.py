import numpy as np
import pytest

from swaralab.tonic import cents, convert, parse_pitch, shift_ratio


def test_parse_pitch():
    assert parse_pitch("A4") == pytest.approx(440.0)
    assert parse_pitch("C#3") == pytest.approx(138.59, abs=0.01)
    assert parse_pitch("155.6") == pytest.approx(155.6)
    assert parse_pitch("D#3+100") == pytest.approx(parse_pitch("E3"), rel=1e-9)


def test_octave_folding():
    # C#3 -> E (default octave 3) is +3 semitones, and C#4 -> E3 still folds to +3
    assert cents(shift_ratio(parse_pitch("C#3"), parse_pitch("E"))) == pytest.approx(300)
    assert cents(shift_ratio(parse_pitch("C#4"), parse_pitch("E3"))) == pytest.approx(300)
    assert cents(shift_ratio(parse_pitch("E3"), parse_pitch("C#3"))) == pytest.approx(-300)


def _f0(x, sr):
    """Frequency of the strongest spectral peak, refined by parabolic interpolation."""
    w = np.hanning(len(x))
    X = np.abs(np.fft.rfft(x * w, n=8 * len(x)))
    k = int(np.argmax(X))
    a, b, c = np.log(X[k - 1:k + 2])
    k = k + 0.5 * (a - c) / (a - 2 * b + c)
    return k * sr / (8 * len(x))


def test_long_stereo_recording():
    """Regression: a 13-minute stereo file once exceeded Rubber Band's per-call limit."""
    sr, f, secs = 44100, 164.81, 15 * 60  # E3, 15 minutes
    t = np.arange(secs * sr) / sr
    mono = (0.3 * np.sin(2 * np.pi * f * t)).astype(np.float32)
    x = np.stack([mono, mono], axis=1)
    y = convert(x, sr, 2 ** (-1 / 12))  # E -> D#
    assert y.shape == x.shape
    for start in (60, 450, 840):  # beginning, middle, end
        seg = y[start * sr:(start + 2) * sr, 0]
        assert abs(1200 * np.log2(_f0(seg, sr) / (f * 2 ** (-1 / 12)))) < 5


@pytest.mark.parametrize("formants", [False, True])
@pytest.mark.parametrize("semitones", [-3, -1, 0.5, 2, 3])
def test_shift_lands_on_target(semitones, formants):
    sr, f = 44100, 138.59  # C#3
    t = np.arange(4 * sr) / sr
    tone = 0.3 * np.sin(2 * np.pi * f * t) + 0.1 * np.sin(2 * np.pi * 2 * f * t)
    y = convert(tone.astype(np.float32), sr, 2 ** (semitones / 12), preserve_formants=formants)
    assert len(y) == len(tone)  # duration unchanged
    mid = y[sr: 3 * sr]
    err_cents = 1200 * np.log2(_f0(mid, sr) / (f * 2 ** (semitones / 12)))
    assert abs(err_cents) < 5
