import numpy as np
import pytest

from swaralab.sa import estimate_sa, pitch_class_distance_cents
from synth import performance

SR = 44100

# Sa values spread over C#-50c .. E+50c, at odd cent offsets
CASES = [138.59 * 2 ** (c / 1200) for c in (-37, 12, 88, 141, 203, 260, 333)]


@pytest.mark.parametrize("method", ["spectral", "essentia"])
@pytest.mark.parametrize("sa", CASES)
def test_sa_with_drone(sa, method):
    if method == "essentia":
        pytest.importorskip("essentia")
    x = performance(sa, SR, 40, drone=True, seed=int(sa))
    est = estimate_sa(x, SR, method=method)
    assert pitch_class_distance_cents(est.hz, sa) < 3


@pytest.mark.parametrize("sa", CASES[::2])
def test_sa_without_drone_spectral(sa):
    x = performance(sa, SR, 40, drone=False, seed=int(sa))
    est = estimate_sa(x, SR, method="spectral")
    assert pitch_class_distance_cents(est.hz, sa) < 3


def test_auto_reports_agreement():
    pytest.importorskip("essentia")
    sa = CASES[3]
    est = estimate_sa(performance(sa, SR, 40, seed=3), SR)
    assert est.details["agree"] is True
    assert pitch_class_distance_cents(est.hz, sa) < 3


def test_stereo_and_48k_input():
    from scipy.signal import resample_poly
    sa = CASES[1]
    x = performance(sa, SR, 30, seed=9)
    x48 = resample_poly(x, 160, 147).astype(np.float32)
    est = estimate_sa(np.stack([x48, x48], axis=1), 48000, method="spectral")
    assert pitch_class_distance_cents(est.hz, sa) < 3


def test_note_formatting():
    from swaralab.sa import SaEstimate
    from swaralab.tonic import parse_pitch
    e = SaEstimate(hz=164.81 * 2 ** (12 / 1200), method="x", coarse_hz=0)
    assert e.note == "E3 +12c"
    assert parse_pitch(e.spec) == pytest.approx(e.hz, rel=1e-4)  # --from accepts it back
