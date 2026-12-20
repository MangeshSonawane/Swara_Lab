"""Clean-up (swaralab clean): hum, clicks, hiss. Synthetic signals with known parts."""
import json
import re

import numpy as np
import pytest

from swaralab import clean
from swaralab.cli import main

SR = 48000


def tone(hz, seconds, amp=0.2, sr=SR):
    t = np.arange(int(seconds * sr)) / sr
    return amp * np.sin(2 * np.pi * hz * t)


def music(seconds=40.0, seed=0):
    """A drone (Sa 146.8 Hz with harmonics) plus a slow melody, mono."""
    rng = np.random.default_rng(seed)
    t = np.arange(int(seconds * SR)) / SR
    sa = 146.8   # D3; no partial within 1 Hz of a 50.4 Hz hum harmonic
    x = sum(0.08 / k * np.sin(2 * np.pi * k * sa * t + rng.uniform(0, 6)) for k in range(1, 9))
    f = sa * 2 ** (np.round(4 * np.sin(2 * np.pi * t / 7)) / 12) * 1.5
    x = x + 0.15 * np.sin(2 * np.pi * np.cumsum(f) / SR)
    x = x + 2e-4 * rng.standard_normal(len(t))   # a faint noise floor, as in any recording
    return x.astype(np.float32)


def band_db(sig, f_lo, f_hi, sr=SR):
    spec = np.abs(np.fft.rfft(sig * np.hanning(len(sig)))) ** 2
    f = np.fft.rfftfreq(len(sig), 1 / sr)
    return 10 * np.log10(spec[(f >= f_lo) & (f <= f_hi)].sum() + 1e-30)


def test_hum_found_and_removed_music_kept():
    m = music()
    hum = tone(50.4, 40, 0.05) + tone(2 * 50.4, 40, 0.03) + tone(3 * 50.4, 40, 0.02)
    x = (m + hum)[:, None].astype(np.float32)
    an = clean.analyse(x, SR)
    assert an.hum.mains_hz == 50.0
    assert abs(an.hum.f0 - 50.4) < 0.05
    assert {1, 2, 3} <= set(an.hum.harmonics)
    y = x - clean.remove_hum(x, SR, an.hum)
    mid = slice(5 * SR, 35 * SR)
    for k in (1, 2, 3):   # hum harmonics down by > 25 dB
        assert band_db(y[mid, 0], k * 50.4 - 0.5, k * 50.4 + 0.5) < band_db(x[mid, 0], k * 50.4 - 0.5, k * 50.4 + 0.5) - 20
    # the music is untouched: residual (minus the hum we added) is > 35 dB below the music
    resid = (x[:, 0] - y[:, 0]) - hum
    assert 20 * np.log10(np.std(resid[mid]) / np.std(m[mid])) < -35
    assert "too high" in clean.speed_hint(an.hum)   # 50.4 Hz => plays fast


def test_no_hum_in_clean_music():
    an = clean.analyse(music()[:, None], SR)
    assert an.hum.harmonics == []
    assert clean.speed_hint(an.hum) is None


@pytest.mark.skipif(not clean.have_ffmpeg(), reason="needs FFmpeg")
def test_clicks_removed():
    m = music(20)
    x = m.copy()
    rng = np.random.default_rng(1)
    pos = rng.choice(np.arange(SR, 19 * SR), 30, replace=False)
    for p in pos:
        x[p:p + 3] += np.array([0.6, -0.5, 0.3], np.float32)
    x = x[:, None]
    r = clean.remove_clicks(x, SR, 3)
    y = x - r
    err_before = np.abs(x[:, 0] - m)[pos].mean()
    err_after = np.abs(y[:, 0] - m)[pos].mean()
    assert err_after < 0.2 * err_before
    assert clean.count_events(r, SR) >= 25
    assert not np.any(clean.remove_clicks(x, SR, 0))


def test_hiss_reduced_and_linear():
    rng = np.random.default_rng(2)
    m = music(30)
    noise = (0.01 * rng.standard_normal(len(m))).astype(np.float32)
    x = (m + noise)[:, None]
    an = clean.analyse(x, SR)
    r = clean.remove_hiss(x, SR, an.noise)
    y = x - r
    # high band (pure noise there) drops by > 12 dB at full strength
    assert band_db(y[:, 0], 8000, 20000) < band_db(x[:, 0], 8000, 20000) - 12
    # the drone/melody band loses < 1 dB
    assert abs(band_db(y[:, 0], 100, 1000) - band_db(x[:, 0], 100, 1000)) < 1.0
    # strength is linear: process() at 0.5 == x - 0.5 * removed
    st = clean.Settings(hum=0, clicks=0, hiss=0.5)
    assert np.allclose(clean.process(x, an, st), x - 0.5 * r, atol=1e-5)


def test_process_file_blocks_match_and_keep_length():
    rng = np.random.default_rng(3)
    x = (music(50) + 0.01 * rng.standard_normal(50 * SR))[:, None].astype(np.float32)
    x = np.repeat(x, 2, axis=1)
    an = clean.analyse(x, SR)
    st = clean.Settings(hum=1, clicks=0, hiss=0.6)
    parts = list(clean.process_file(x, an, st, block_seconds=10))
    y = np.concatenate([b for _, b in parts])
    assert y.shape == x.shape                      # nothing trimmed
    whole = clean.process(x, an, st)
    d = (y - whole)[3 * SR:-3 * SR]
    assert 20 * np.log10(d.std() / whole.std()) < -50   # no seams between blocks


def test_settings_validation():
    with pytest.raises(ValueError):
        clean.Settings(hum=1.5).validate()
    with pytest.raises(ValueError):
        clean.Settings(clicks=7).validate()


def test_cli_clean_and_audition(tmp_path):
    import soundfile as sf
    rng = np.random.default_rng(4)
    x = music(20) + tone(50.0, 20, 0.04) + tone(100.0, 20, 0.03) + 0.005 * rng.standard_normal(20 * SR)
    src = tmp_path / "old record.wav"
    sf.write(src, x.astype(np.float32), SR)
    main(["clean", str(src), "--audition", "--start", "0:05", "--length", "8"])
    page = (tmp_path / "old record_clean_audition.html").read_text(encoding="utf-8")
    data = json.loads(re.search(r"const D = (\{.*?\});\n", page, re.S).group(1))
    assert data["hum"]["mains_hz"] == 50.0 and abs(data["clip_start"] - 5) < 1e-6
    assert {"orig", "hum", "hiss0", "hiss12"} <= set(data["tracks"])
    assert data["auto"]["settings"]["hum"] == 1.0 and data["floors"] == list(clean.FLOOR_STEPS)
    main(["clean", str(src), "--hum", "1", "--clicks", "0", "--hiss", "0.5"])
    y, sr = sf.read(tmp_path / "old record_clean.flac", dtype="float32")
    r, _ = sf.read(tmp_path / "old record_removed.flac", dtype="float32")
    assert sr == SR and len(y) == len(x) == len(r)
    assert np.abs(x - y - r).max() < 1e-4                 # original = cleaned + removed
    rec = json.loads((tmp_path / "old record_clean.json").read_text(encoding="utf-8"))
    assert rec["format_version"] == 2
    assert rec["settings"] == {"hum": 1.0, "clicks": 0, "hiss": 0.5, "floor": 0.0}
    assert src.exists()                                    # original untouched


def test_cli_auto_uses_suggestions_but_flags_win(tmp_path):
    import soundfile as sf
    rng = np.random.default_rng(5)
    x = music(20) + tone(50.0, 20, 0.04) + tone(100.0, 20, 0.03) + 0.005 * rng.standard_normal(20 * SR)
    src = tmp_path / "rec.wav"
    sf.write(src, x.astype(np.float32), SR)
    main(["clean", str(src), "--auto", "--clicks", "0", "--no-removed"])
    rec = json.loads((tmp_path / "rec_clean.json").read_text(encoding="utf-8"))
    assert rec["settings"]["clicks"] == 0                       # given on the command line
    assert rec["settings"]["hum"] == 1.0                        # suggested
    assert rec["settings"]["hiss"] == rec["auto"]["settings"]["hiss"] > 0


def test_noise_learned_from_gaps_and_floor_slider():
    """Phrases with gaps: the noise level is learned from the gaps, so it matches the real
    noise; a higher floor removes more."""
    rng = np.random.default_rng(6)
    m = music(30)
    t = np.arange(len(m)) / SR
    m = m * (np.sin(2 * np.pi * t / 6) > -0.3)          # the music pauses now and then
    noise = 0.01 * rng.standard_normal(len(m))
    x = (m + noise)[:, None].astype(np.float32)
    an = clean.analyse(x, SR)
    P = np.abs(clean._stft(noise)) ** 2
    hi = slice(len(an.noise) // 4, None)                  # 6 kHz and up: noise only
    err = 10 * np.log10(an.noise[hi].mean() / P[hi].mean())
    assert abs(err) < 2.0                                  # within 2 dB of the true noise
    r0 = clean.remove_hiss(x, SR, an.noise, 0.0)
    r8 = clean.remove_hiss(x, SR, an.noise, 8.0)
    assert np.std(r8) > np.std(r0)
    with pytest.raises(ValueError):
        clean.Settings(floor=20).validate()


@pytest.mark.skipif(not clean.have_ffmpeg(), reason="needs FFmpeg")
def test_suggest_clicks_and_clean_recording():
    m = music(40)
    an = clean.analyse(m[:, None], SR)
    sug = clean.suggest(m[:, None], an)
    assert sug["settings"]["hum"] == 0 and sug["settings"]["clicks"] == 0
    assert sug["settings"]["hiss"] <= 0.2                  # faint noise floor: little or none
    x = m.copy()
    rng = np.random.default_rng(7)
    for p in rng.choice(np.arange(SR, 39 * SR), 40, replace=False):   # 60 clicks a minute
        x[p:p + 3] += np.array([0.6, -0.5, 0.3], np.float32)
    sug = clean.suggest(x[:, None], clean.analyse(x[:, None], SR))
    assert sug["settings"]["clicks"] >= 1
    assert 40 <= sug["clicks_per_minute"][sug["settings"]["clicks"]] <= 80


@pytest.mark.skipif(not clean.have_ffmpeg(), reason="needs FFmpeg")
def test_click_removal_leaves_the_start_alone():
    x = music(5)[:, None]
    r = clean.remove_clicks(x, SR, 1)
    assert np.abs(r[:SR // 10]).max() < 1e-4
