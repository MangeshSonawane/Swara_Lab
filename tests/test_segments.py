import numpy as np
import pytest

from swaralab.sa import pitch_class_distance_cents
from swaralab.segments import analyse, fmt_time, parse_time
from synth import applause, performance, speechlike

SR = 44100


def _cat(*parts):
    return np.concatenate(parts).astype(np.float32)


def test_parse_and_format_time():
    assert parse_time("90") == 90
    assert parse_time("1:30") == 90
    assert parse_time("1:02:03") == 3723
    assert fmt_time(90) == "1:30" and fmt_time(3723) == "1:02:03"


@pytest.mark.parametrize("talk_s, music_s", [(30, 150), (120, 120), (240, 90)])
def test_talk_before_music(talk_s, music_s):
    sa = 151.3
    x = _cat(speechlike(talk_s, SR, 1), performance(sa, SR, music_s, seed=2))
    an = analyse(x, SR)
    assert pitch_class_distance_cents(an.estimate.hz, sa) < 3
    assert not an.details["mixed"]
    assert an.estimate.details["agree"] in (True, None)
    # trim keeps a little margin but never cuts music
    assert talk_s - 3 <= an.music_start <= talk_s
    assert an.music_end >= talk_s + music_s - 0.5
    first = an.timeline()[0]
    assert first[2].startswith("no steady Sa") and abs(first[1] - talk_s) < 3


def test_talk_in_middle_is_reported_not_trimmed():
    sa = 150.0
    x = _cat(performance(sa, SR, 120, seed=4), speechlike(60, SR, 9), performance(sa, SR, 120, seed=5))
    an = analyse(x, SR)
    assert an.music_start < 1 and an.music_end > 299
    spans = an.timeline()
    mid = [s for s in spans if s[2].startswith("no steady Sa")]
    assert len(mid) == 1 and abs(mid[0][0] - 120) < 3 and abs(mid[0][1] - 180) < 3


def test_two_pieces_flagged_as_mixed():
    x = _cat(performance(146.83, SR, 180, seed=6), performance(164.81, SR, 180, seed=7))
    an = analyse(x, SR)
    assert an.details["mixed"]
    assert pitch_class_distance_cents(an.details["second_hz"], 164.81) < 35 or \
        pitch_class_distance_cents(an.details["second_hz"], 146.83) < 35


def test_manual_window_overrides():
    x = _cat(performance(146.83, SR, 120, seed=6), performance(164.81, SR, 120, seed=7))
    an = analyse(x, SR, start=125, end=240)  # only the E piece
    assert pitch_class_distance_cents(an.estimate.hz, 164.81) < 3
    assert not an.details["mixed"]
    assert an.window == (125, 240)


def test_cli_trim_end_to_end(tmp_path):
    import soundfile as sf
    from swaralab.cli import main
    sa = 155.56
    x = _cat(speechlike(40, SR, 3), performance(sa, SR, 60, seed=8), speechlike(20, SR, 4))
    src = tmp_path / "talky.wav"
    sf.write(src, x, SR)
    out = tmp_path / "out.wav"
    main(["shift", str(src), "--to", "E3", "--trim", "-o", str(out)])
    y, sr = sf.read(out)
    assert 59 <= len(y) / sr <= 64   # ~60 s of music plus small margins


def test_applause_before_and_after_music():
    sa = 158.0
    x = _cat(applause(60, SR, 1), performance(sa, SR, 150, seed=12), applause(25, SR, 2))
    an = analyse(x, SR)
    assert pitch_class_distance_cents(an.estimate.hz, sa) < 3
    assert an.estimate.details["agree"] in (True, None)
    assert not an.details["mixed"]
    assert 57 <= an.music_start <= 60
    assert 210 <= an.music_end <= 214
    spans = an.timeline()
    assert spans[0][2].startswith("no steady Sa") and spans[-1][2].startswith("no steady Sa")


@pytest.mark.slow
def test_full_length_concert_with_announcement_and_applause():
    """Real-size check (methodology: test on full-length recordings): 13:10 stereo,
    1:45 announcement, 11 min of music at E3 -7c, 25 s of applause."""
    sa = 164.81 * 2 ** (-7 / 1200)
    x = _cat(speechlike(105, SR, 7), performance(sa, SR, 11 * 60, seed=3, drone_level=0.5),
             0.6 * applause(25, SR, 7))
    an = analyse(np.stack([x, 0.9 * x], axis=1), SR)
    assert pitch_class_distance_cents(an.estimate.hz, sa) < 3
    assert an.estimate.details["agree"] in (True, None)
    assert not an.details["mixed"]
    assert 102 <= an.music_start <= 105
    assert 765 <= an.music_end <= 768
