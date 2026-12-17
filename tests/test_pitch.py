"""Pitch curve: swar axis, cleanup, tracking accuracy on synthetic mixes, CLI end to end."""
import importlib.util
import json
import re
import time

import numpy as np
import pytest
import soundfile as sf

from swaralab import swar
from swaralab.pitch import PitchTrack, cleanup, track
from synth import make_mix, speechlike

HAS_ESSENTIA = importlib.util.find_spec("essentia") is not None
HAS_PLOTLY = importlib.util.find_spec("plotly") is not None
SR = 44100


# --- swar axis ---------------------------------------------------------------------------------

def test_labels_and_octave_marks():
    assert swar.nearest(0) == ("S", 0)
    name, off = swar.nearest(702 - 14)
    assert name == "P" and round(off) == -14
    assert swar.nearest(1200 + 204)[0] == "Ṙ"            # taar Re: dot above
    assert swar.nearest(2400)[0] == "S̈"                  # ati-taar Sa: two dots above
    assert swar.nearest(-1200 + 1088)[0] == "Ṇ"          # mandra Ni: dot below
    assert swar.nearest(-2400 + 702)[0] == "P̤"           # ati-mandra Pa: two dots below
    assert swar.nearest(1195)[0] == "Ṡ"                  # just below taar Sa rounds up
    assert swar.nearest(316, script="devanagari")[0] == "ग॒"   # komal Ga
    # komal and shuddh Ma lower case, tivra Ma upper case
    assert [swar.nearest(c)[0] for c in (112, 316, 498, 590, 814, 996)] == ["r", "g", "m", "M", "d", "n"]


def test_devanagari_octave_marks():
    nk, dot_below = "\u093c", "\u0323"
    assert swar.label(11, -1, "devanagari") == "न" + nk + "ि"            # mandra Ni: nukta before the vowel sign
    assert swar.label(10, -1, "devanagari") == "न" + nk + "ि॒"           # mandra komal Ni keeps its komal line
    assert swar.label(6, -1, "devanagari") == "म" + nk + "॑"             # mandra tivra Ma: no broken cluster
    assert swar.label(0, -2, "devanagari") == "स" + nk + "ा" + dot_below  # ati-mandra Sa
    assert swar.label(6, -2, "devanagari") == "म" + nk + nk + "॑"        # ati-mandra tivra Ma
    assert swar.label(0, 1, "devanagari") == "सा\u0307"                  # taar unchanged: dot above at the end
    assert swar.label(0, 0, "devanagari") == "सा"


def test_just_and_equal_grids():
    assert round(swar.nearest(386)[1]) == 0                    # just G
    assert round(swar.nearest(386, tuning="equal")[1]) == -14  # 14 c flat of equal-tempered G


def test_parse_swaras():
    assert swar.parse_swaras("durga") == [0, 2, 5, 7, 9]
    assert swar.parse_swaras("S R m P D") == [0, 2, 5, 7, 9]
    assert swar.parse_swaras("RmPD") == [0, 2, 5, 7, 9]        # Sa always included
    with pytest.raises(ValueError):
        swar.parse_swaras("S X")


def test_sa_title_and_octave_fold():
    sa = 138.59 * 2 ** (12 / 1200)
    assert swar.sa_title(sa) == "Sa = C#3+12 (139.6 Hz)"
    assert abs(swar.fold_sa(sa * 2) - sa) < 1e-9
    assert abs(swar.fold_sa(sa / 2) - sa) < 1e-9
    assert swar.note_name(swar.fold_sa(130.0)).startswith("C3")   # B2+40c..C3 boundary stays C3


def test_place_sa_puts_melody_in_madhya():
    sa = 138.0  # C#3-7
    flute = sa * 2 * 2 ** (np.random.default_rng(1).uniform(-150, 1100, 1000) / 1200)  # C#4 region
    placed, octave = swar.place_sa(sa, flute)
    assert octave == 4 and abs(placed - 276.0) < 0.01
    low_voice = sa * 2 ** (np.random.default_rng(2).uniform(-200, 900, 1000) / 1200)
    assert swar.place_sa(sa * 4, low_voice)[1] == 3


def test_infer_swaras_ignores_glides():
    rng = np.random.default_rng(0)
    held = np.concatenate([np.full(300, c) + rng.normal(0, 5, 300) for c in (0, 204, 498, 702, 884)])
    glide = np.linspace(0, 1200, 400)  # one long meend over every position
    got = swar.infer_swaras(np.concatenate([held, glide, [np.nan] * 50]))
    assert got["swaras"] == [0, 2, 5, 7, 9]


# --- cleanup -------------------------------------------------------------------------------------

def _track(hz):
    hz = np.asarray(hz, float)
    t = np.arange(len(hz)) * 0.01
    return PitchTrack(t, hz, np.ones(len(hz)), "test")


def test_cleanup_keeps_gaps_and_fixes_octave_slips():
    hz = np.full(300, 330.0)
    hz[100:140] = np.nan          # a breath: must stay a gap
    hz[200:204] = 660.0           # 40 ms octave slip: folded back
    hz[250:253] = 500.0           # isolated? no: inside a run, median handles single frames
    out = cleanup(_track(hz)).hz
    assert np.isnan(out[100:140]).all()
    assert np.allclose(out[200:204], 330.0, rtol=1e-3)


def test_cleanup_drops_short_islands_and_bridges_only_when_asked():
    hz = np.full(200, np.nan)
    hz[50:53] = 300.0             # 30 ms blip: dropped
    hz[100:150] = 300.0
    hz[120:124] = np.nan          # 40 ms gap
    out = cleanup(_track(hz)).hz
    assert np.isnan(out[50:53]).all()
    assert np.isnan(out[120:124]).all()
    bridged = cleanup(_track(hz), bridge_s=0.05).hz
    assert np.isfinite(bridged[120:124]).all()


# --- tracking accuracy on synthetic full mixes --------------------------------------------------

def _scores(tr, truth_t, truth):
    est = np.interp(truth_t, tr.times, np.nan_to_num(tr.hz, nan=0.0), left=0, right=0)
    v = truth > 0
    both = v & (est > 0)
    err = 1200 * np.log2(est[both] / truth[both])
    rpa = (np.abs(err) <= 50).sum() / v.sum()
    false_alarm = (est[~v] > 0).mean()
    return rpa, false_alarm, np.median(np.abs(err[np.abs(err) <= 50]))


@pytest.mark.skipif(not HAS_ESSENTIA, reason="essentia not installed")
@pytest.mark.parametrize("cond", [dict(), dict(perc=1.0, drone=0.5)])
def test_melodia_follows_lead_in_full_mix(cond):
    y, tt, truth = make_mix(150.0, 30, seed=3, **cond)
    tr = track(y, SR, method="melodia")
    rpa, fa, med = _scores(tr, tt, truth)
    assert rpa > 0.95
    assert fa < 0.10        # rests are gaps, not drone pitch
    assert med < 8          # cents


@pytest.mark.skipif(not HAS_ESSENTIA, reason="essentia not installed")
@pytest.mark.parametrize("drone", [0.0, 0.35])
def test_melodia_keeps_held_pa_after_held_sa(drone):
    """Regression: with Essentia's default voicing, a 6 s Pa after a 6 s Sa vanished."""
    from synth import tanpura
    sa = 164.8
    seq = [(1, 6), (1.5, 6), (1, 6), (1.5, 8), (2, 5), (1.5, 6)]
    f = np.concatenate([np.full(int(d * SR), r) for r, d in seq]) * sa * 2
    t = np.arange(len(f)) / SR
    f = f * 2 ** (8 * np.sin(2 * np.pi * 5 * t) / 1200)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.15 * np.sin(3 * ph)
    y = y / np.abs(y).max() + 0.03 * np.random.default_rng(0).standard_normal(len(f))
    if drone:
        y = y + drone * tanpura(sa, SR, len(f) / SR, np.random.default_rng(1))[: len(f)]
    tr = track(y.astype(np.float32), SR, method="melodia")
    edges = np.cumsum([0] + [d for _, d in seq])
    for (r, _), a, b in zip(seq, edges[:-1], edges[1:]):
        m = (tr.times >= a + 0.3) & (tr.times < b - 0.3)
        on = np.abs(1200 * np.log2(np.nan_to_num(tr.hz[m], nan=1.0) / (r * sa * 2))) < 50
        assert on.mean() > 0.7, f"note {r} at {a}-{b} s: only {on.mean():.0%} on pitch"


@pytest.mark.skipif(not HAS_ESSENTIA, reason="essentia not installed")
def test_offset_and_excerpt_times():
    y, tt, truth = make_mix(150.0, 10, seed=1)
    tr = track(y, SR, method="melodia", offset=100.0)
    assert abs(tr.times[0] - 100.0) < 1e-9
    assert abs(tr.times[-1] - (100.0 + 10 - 0.01)) < 0.02


# --- CLI end to end -------------------------------------------------------------------------------

def _page_data(html: str) -> dict:
    m = re.search(r"const D = (\{.*?\});\n", html, re.S)
    return json.loads(m.group(1))


@pytest.mark.skipif(not (HAS_ESSENTIA and HAS_PLOTLY), reason="needs essentia and plotly")
def test_cli_pitch_html_with_talk_intro(tmp_path, capsys):
    from swaralab.cli import main
    sa = 164.81 * 2 ** (12 / 1200)  # E3+12
    y, _, _ = make_mix(sa, 60, seed=2)
    wav = tmp_path / "concert.wav"
    sf.write(wav, np.concatenate([speechlike(40, seed=2), y]), SR)
    main(["pitch", str(wav), "--tracker", "melodia", "--csv"])
    out = capsys.readouterr().out
    # the synthetic lead plays an octave above the detected Sa, so madhya Sa goes to E4
    assert "Sa = E4+12" in out
    assert "S R m P D (inferred)" in out
    html = (tmp_path / "concert_pitch.html").read_text(encoding="utf-8")
    assert 'src="concert.wav"' in html           # relative audio path
    d = _page_data(html)
    assert d["swaras"] == [0, 2, 5, 7, 9]
    assert d["shaded"] and d["shaded"][0][0] == 0 and 38 <= d["shaded"][0][1] <= 42
    cents = np.array([np.nan if c is None else c for c in d["cents"]])
    talk = cents[: int(35 / d["hop"])]
    assert np.isnan(talk).all()                  # no curve over the announcement
    music = cents[int(45 / d["hop"]):]
    assert np.isfinite(music).mean() > 0.7
    csv = (tmp_path / "concert_pitch.csv").read_text().splitlines()
    assert csv[0] == "time_s,hz,cents_above_sa,swar,confidence"


@pytest.mark.skipif(not (HAS_ESSENTIA and HAS_PLOTLY), reason="needs essentia and plotly")
def test_cli_pitch_given_sa_swaras_and_window(tmp_path, capsys):
    from swaralab.cli import main
    y, _, _ = make_mix(150.0, 40, seed=4)
    wav = tmp_path / "a.wav"
    sf.write(wav, y, SR)
    out_html = tmp_path / "view.html"
    main(["pitch", str(wav), "--sa", "D3-30", "--swaras", "bhupali", "--start", "0:10", "--end", "30",
          "--tracker", "melodia", "--embed-audio", "--script", "devanagari", "--tuning", "equal",
          "-o", str(out_html)])
    d = _page_data(out_html.read_text(encoding="utf-8"))
    assert d["swaras"] == [0, 2, 4, 7, 9] and d["swaras_source"] == "given"
    assert abs(d["t0"] - 10.0) < 1e-6 and abs(len(d["cents"]) * d["hop"] - 20.0) < 0.05
    assert d["tuning"] == "equal" and d["script"] == "devanagari"
    assert "data:audio/" in out_html.read_text(encoding="utf-8")


@pytest.mark.slow
@pytest.mark.skipif(not (HAS_ESSENTIA and HAS_PLOTLY), reason="needs essentia and plotly")
def test_cli_pitch_full_length(tmp_path, capsys):
    """Methodology rule 4: a 15-minute stereo file, end to end, in reasonable time."""
    from swaralab.cli import main
    y, _, _ = make_mix(160.0, 15 * 60, seed=5)
    wav = tmp_path / "long.wav"
    sf.write(wav, np.stack([y, y], axis=1), SR)
    t0 = time.perf_counter()
    main(["pitch", str(wav), "--tracker", "melodia"])
    elapsed = time.perf_counter() - t0
    d = _page_data((tmp_path / "long_pitch.html").read_text(encoding="utf-8"))
    assert abs(len(d["cents"]) * d["hop"] - 900) < 0.1
    cents = np.array([np.nan if c is None else c for c in d["cents"]])
    for a in (60, 450, 840):  # start, middle, end all tracked
        assert np.isfinite(cents[int(a / 0.01):int((a + 30) / 0.01)]).mean() > 0.6
    assert elapsed < 300


def test_parse_pitch_negative_cents_without_octave():
    """'C#-7' is C# minus 7 cents (default octave), not C# in octave -7."""
    from swaralab.tonic import parse_pitch
    assert abs(parse_pitch("C#-7") - parse_pitch("C#3-7")) < 1e-9
    assert abs(parse_pitch("C#3-7") - 138.03) < 0.01
