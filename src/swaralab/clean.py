"""Clean-up of old recordings: hum, clicks and hiss. Nothing is trimmed.

Three independent steps, applied in this order, each with its own strength:

  hum    0..1   narrow zero-phase notches at the mains frequency (50 or 60 Hz, found
                automatically) and those of its harmonics that stand out. 1 = full removal.
  clicks 0..5   FFmpeg's adeclick (autoregressive click detection and interpolation).
                0 = off; 1..5 = more and more sensitive detection (5 also catches
                sharp plucks and tabla strokes: listen to "removed").
  hiss   0..1   spectral gating against a noise floor learned from the whole recording
                (a low percentile of each frequency band over time). 1 = full reduction
                down to a floor of -20 dB, never to silence.

The hum and hiss steps are linear in their strength: output = input - strength * removed.
This is what lets the audition page mix the steps in real time with sliders and still
match what `swaralab clean` writes for the whole file.

Every run can also write the "removed" signal (input minus output), so the user can hear
exactly what was taken away. If it contains music, the setting is too strong.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import asdict, dataclass, field

import numpy as np
import scipy.signal as ss

FORMAT_VERSION = 1

# clicks level -> adeclick threshold (lower = more sensitive)
CLICK_THRESHOLDS = {1: 8.0, 2: 5.0, 3: 3.0, 4: 2.0, 5: 1.5}

DEFAULTS = {"hum": 1.0, "clicks": 2, "hiss": 0.6}

_NFFT = 4096          # at 48 kHz: 85 ms window, 11.7 Hz bins
_HOP = 1024
_HISS_FLOOR = 0.1     # gain floor at full strength (-20 dB)
_HISS_OVERSUB = 1.5   # noise over-subtraction factor
_NOISE_PCTL = 10      # percentile of band power taken as the noise floor
_NOTCH_BW = 0.5      # Hz, -3 dB width of each hum notch (hum is steady; music a few Hz away is kept)


# ---------------------------------------------------------------------------- hum
@dataclass
class Hum:
    mains_hz: float | None = None           # 50 or 60 Hz nominal, None = no hum
    f0: float | None = None                 # measured fundamental, e.g. 49.97
    harmonics: list[int] = field(default_factory=list)       # which multiples are notched
    prominence_db: list[float] = field(default_factory=list)  # per notched harmonic


def _spectra(mono: np.ndarray, sr: int, pieces: int = 8, piece_seconds: float = 40.0):
    """Long-term power spectra (~0.18 Hz resolution) of up to `pieces` stretches spread
    over the file. Hum is steady, so it shows in every piece; a held musical note does not."""
    nper = 1 << int(np.ceil(np.log2(sr / 0.18)))
    n = len(mono)
    # short files: at least 4 pieces of >= 10 s where possible
    plen = int(min(piece_seconds, max(10.0, n / sr / 4)) * sr)
    if n < 2 * plen:
        starts, plen = [0], n
    else:
        starts = np.linspace(0, n - plen, min(pieces, n // plen)).astype(int)
    out = []
    for st in starts:
        seg = mono[st:st + plen]
        npr = min(nper, 1 << int(np.floor(np.log2(max(len(seg), 256)))))
        f, p = ss.welch(seg, sr, nperseg=npr, noverlap=npr // 2)
        out.append((f, 10 * np.log10(p + 1e-30)))
    return out


def _prominence(f, db, hz, half_width=0.6):
    """dB of the strongest bin within +-half_width Hz of hz over the median of the
    surrounding 3..10 Hz on each side."""
    df = f[1] - f[0]
    i = int(round(hz / df))
    w = max(1, int(round(half_width / df)))
    if i + int(10 / df) >= len(f) or i - int(10 / df) < 0:
        return -99.0, hz
    seg = db[i - w:i + w + 1]
    j = int(np.argmax(seg))
    lo = db[i - int(10 / df):i - int(3 / df)]
    hi = db[i + int(3 / df):i + int(10 / df)]
    c = i - w + j
    # parabolic interpolation of the peak (Hann window): frequency to ~0.01 Hz
    a_, b_, g_ = db[c - 1], db[c], db[c + 1]
    den = a_ - 2 * b_ + g_
    delta = 0.5 * (a_ - g_) / den if den < 0 else 0.0
    return float(seg[j] - np.median(np.r_[lo, hi])), float(f[c] + np.clip(delta, -0.5, 0.5) * df)


def detect_hum(mono: np.ndarray, sr: int, min_db: float = 6.0, max_hz: float = 1000.0) -> Hum:
    """Find mains hum: 50 or 60 Hz with harmonics (a recording that runs slightly fast or
    slow moves it, so +-1.5 Hz is searched, and it may drift during a long recording, so
    it is measured in each piece separately). A harmonic is notched if it stands `min_db`
    above its surroundings in three quarters of the pieces (hum is there all the time, a
    held note is not); above the 4th harmonic, 10 dB is needed. Hum is declared only if
    the fundamental and at least one other harmonic qualify."""
    specs = _spectra(mono, sr)
    best = Hum()
    for mains in (50.0, 60.0):
        f0s = []
        for f, db in specs:   # this piece's fundamental, from its strongest of harmonics 1..3
            pk = [_prominence(f, db, k * mains, half_width=1.5 * k) for k in (1, 2, 3)]
            k_ref = int(np.argmax([p[0] for p in pk])) + 1
            f0s.append(pk[k_ref - 1][1] / k_ref)
        hs, ps = [], []
        for k in range(1, int(max_hz // mains) + 1):
            prs = [_prominence(f, db, k * f0p, half_width=0.2 + 0.01 * k)[0]
                   for (f, db), f0p in zip(specs, f0s)]
            pr = float(np.percentile(prs, 25) if len(prs) >= 3 else min(prs))
            if pr >= (min_db if k <= 4 else 10.0):
                hs.append(k)
                ps.append(round(pr, 1))
        ok = len(hs) >= 2 and 1 in hs
        if ok and (best.mains_hz is None or sum(ps) > sum(best.prominence_db)):
            best = Hum(mains, round(float(np.median(f0s)), 3), hs, ps)
    return best


def refine_f0(x: np.ndarray, sr: int, hum: Hum) -> float:
    """The hum's fundamental in this stretch of audio (it drifts with tape or turntable
    speed): searched within +-0.6 Hz of the whole-file value, on the strongest harmonic."""
    if not hum.harmonics or len(x) < 8 * sr:
        return hum.f0
    mono = x.mean(axis=1) if x.ndim == 2 else x
    nper = 1 << int(np.ceil(np.log2(sr / 0.18)))
    f, p = ss.welch(mono, sr, nperseg=nper, noverlap=nper // 2)
    db = 10 * np.log10(p + 1e-30)
    k = hum.harmonics[int(np.argmax(hum.prominence_db))]
    prom, fk = _prominence(f, db, k * hum.f0, half_width=0.6 * k if k > 1 else 0.6)
    return fk / k if prom >= 3.0 else hum.f0


def remove_hum(x: np.ndarray, sr: int, hum: Hum) -> np.ndarray:
    """Return the hum component (same shape as x). Zero-phase notches _NOTCH_BW Hz wide,
    centred on the hum as measured in this block of audio."""
    if not hum.harmonics:
        return np.zeros_like(x)
    f0 = refine_f0(x, sr, hum)
    y = x.astype(np.float64)
    for k in hum.harmonics:
        fk = k * f0
        if fk >= sr / 2 - 10:
            continue
        b, a = ss.iirnotch(fk, Q=fk / _NOTCH_BW, fs=sr)
        y = ss.filtfilt(b, a, y, axis=0, padlen=min(len(y) - 1, 3 * sr))
    return (x - y).astype(np.float32)


# ------------------------------------------------------------------------- clicks
def have_ffmpeg() -> bool:
    return shutil.which("ffmpeg") is not None


def _ffmpeg_filter(x: np.ndarray, sr: int, af: str) -> np.ndarray:
    ch = x.shape[1]
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(sr), "-ac", str(ch), "-i", "-",
         "-af", af, "-f", "f32le", "-"],
        input=np.ascontiguousarray(x, dtype=np.float32).tobytes(), capture_output=True, check=True)
    y = np.frombuffer(p.stdout, np.float32).reshape(-1, ch)
    out = x.copy()
    out[:len(y)] = y[:len(x)]
    return out


def remove_clicks(x: np.ndarray, sr: int, level: int) -> np.ndarray:
    """Return the click component (input minus declicked input)."""
    if level <= 0:
        return np.zeros_like(x)
    if not have_ffmpeg():
        raise RuntimeError("click removal needs FFmpeg (e.g. 'sudo apt install ffmpeg')")
    t = CLICK_THRESHOLDS[int(min(level, 5))]
    return (x - _ffmpeg_filter(x, sr, f"adeclick=t={t}")).astype(np.float32)


def count_events(removed: np.ndarray, sr: int, eps: float = 1e-6) -> int:
    """Number of separate stretches where something was changed (for click reports)."""
    nz = np.abs(removed).max(axis=1) > eps
    if not nz.any():
        return 0
    # merge stretches closer than 2 ms
    idx = np.flatnonzero(nz)
    return int(1 + np.sum(np.diff(idx) > int(0.002 * sr)))


# --------------------------------------------------------------------------- hiss
def _stft(m: np.ndarray):
    return ss.stft(m, nperseg=_NFFT, noverlap=_NFFT - _HOP, window="hann", boundary="even",
                   padded=True, axis=0)[2]


def _istft(X: np.ndarray, n: int):
    y = ss.istft(X, nperseg=_NFFT, noverlap=_NFFT - _HOP, window="hann", boundary=True,
                 time_axis=-1, freq_axis=0)[1]
    return y[:n]


def noise_profile(mono: np.ndarray, sr: int, chunk_seconds: float = 60.0) -> np.ndarray:
    """Noise power per STFT bin: the 10th percentile of power over time, computed per
    chunk and combined by median, so long files need little memory."""
    n = len(mono)
    step = int(chunk_seconds * sr)
    profs = []
    for s in range(0, max(n, 1), step):
        seg = mono[s:s + step]
        if len(seg) < _NFFT * 4 and profs:
            break
        P = np.abs(_stft(seg)) ** 2
        profs.append(np.percentile(P, _NOISE_PCTL, axis=1))
    # the 10th percentile of a noise-only band is ~0.105 x its mean power (exponential
    # distribution of power in one bin): correct for that bias
    prof = np.median(np.array(profs), axis=0) / 0.1054
    # Hiss is a smooth, broadband floor; tanpura, a held Sa or hum are narrow peaks that
    # also sit in every frame. Take a low envelope across frequency (20th percentile within
    # +-100 Hz), so those peaks are NOT counted as noise and are left alone.
    from scipy.ndimage import percentile_filter, uniform_filter1d
    width = max(3, int(round(200.0 / (sr / _NFFT))) | 1)
    db = 10 * np.log10(prof + 1e-30)
    db = uniform_filter1d(percentile_filter(db, 20, size=width, mode="nearest"), width, mode="nearest")
    return 10 ** (db / 10)


def hiss_gain(mono: np.ndarray, noise: np.ndarray) -> np.ndarray:
    """Gain per STFT bin and frame (1 = keep, _HISS_FLOOR = maximum reduction)."""
    X = _stft(mono)
    P = np.abs(X) ** 2
    # smooth the power over 3 bins and 5 frames before comparing with the noise floor:
    # this avoids the "watery" musical-noise artefacts of bin-by-bin gating
    from scipy.ndimage import uniform_filter
    Ps = uniform_filter(P, size=(3, 5), mode="nearest")
    G = 1.0 - _HISS_OVERSUB * noise[:, None] / np.maximum(Ps, 1e-30)
    G = np.clip(G, _HISS_FLOOR, 1.0)
    # gentle time smoothing of the gain (release), so note tails are not chopped
    G = uniform_filter(G, size=(1, 3), mode="nearest")
    return G


def remove_hiss(x: np.ndarray, sr: int, noise: np.ndarray) -> np.ndarray:
    """Return the hiss component at full strength. The gain is computed on the mid
    (L+R)/2 signal and applied to every channel, so the stereo image is kept."""
    mono = x.mean(axis=1)
    G = hiss_gain(mono, noise)
    out = np.empty_like(x)
    for c in range(x.shape[1]):
        X = _stft(x[:, c].astype(np.float64))
        out[:, c] = _istft(X * (1.0 - G), len(x))
    return out.astype(np.float32)


# ------------------------------------------------------------------------ pipeline
@dataclass
class Settings:
    hum: float = DEFAULTS["hum"]
    clicks: int = DEFAULTS["clicks"]
    hiss: float = DEFAULTS["hiss"]

    def validate(self) -> "Settings":
        if not 0 <= self.hum <= 1 or not 0 <= self.hiss <= 1:
            raise ValueError("hum and hiss strengths must be between 0 and 1")
        if self.clicks not in range(6):
            raise ValueError("clicks must be 0 (off) to 5")
        return self


@dataclass
class Analysis:
    """What the clean-up learns from the whole recording (reused for every chunk/clip)."""
    sr: int
    hum: Hum
    noise: np.ndarray          # power per STFT bin

    def summary(self) -> dict:
        d = {"hum": asdict(self.hum)}
        f = np.arange(len(self.noise)) * self.sr / _NFFT
        db = 10 * np.log10(self.noise + 1e-30)
        bands = [(0, 500), (500, 2000), (2000, 5000), (5000, 10000), (10000, self.sr / 2)]
        d["noise_floor_db"] = {f"{int(a)}-{int(b)} Hz": round(float(db[(f >= a) & (f < b)].mean()), 1)
                               for a, b in bands if a < self.sr / 2}
        return d


def analyse(x: np.ndarray, sr: int) -> Analysis:
    mono = x.mean(axis=1) if x.ndim == 2 else x
    return Analysis(sr, detect_hum(mono, sr), noise_profile(mono, sr))


def components(x: np.ndarray, an: Analysis, clicks_levels=(1, 2, 3, 4, 5),
               hiss_after_clicks: int = DEFAULTS["clicks"]):
    """Removed components of a (short) stereo/mono clip, for the audition page:
    hum (full strength), clicks per level (after full hum removal), hiss (full strength,
    after full hum removal and the default click level)."""
    sr = an.sr
    r_hum = remove_hum(x, sr, an.hum)
    x1 = x - r_hum
    r_clicks = {lv: remove_clicks(x1, sr, lv) for lv in clicks_levels} if have_ffmpeg() else {}
    x2 = x1 - r_clicks.get(hiss_after_clicks, np.zeros_like(x1))
    r_hiss = remove_hiss(x2, sr, an.noise)
    return r_hum, r_clicks, r_hiss


def process(x: np.ndarray, an: Analysis, st: Settings) -> np.ndarray:
    """Clean one block. Returns the cleaned block (float32, same shape)."""
    sr = an.sr
    y = x
    if st.hum > 0:
        y = y - st.hum * remove_hum(y, sr, an.hum)
    if st.clicks > 0:
        y = y - remove_clicks(y, sr, st.clicks)
    if st.hiss > 0:
        y = y - st.hiss * remove_hiss(y, sr, an.noise)
    return y.astype(np.float32)


def process_file(x: np.ndarray, an: Analysis, st: Settings, block_seconds: float = 60.0,
                 pad_seconds: float = 3.0, progress=None):
    """Clean a whole recording in overlapping blocks (bounded memory, no seams: each block
    is processed with `pad_seconds` of context on both sides, which is then dropped).
    Yields (start_sample, cleaned_block)."""
    sr = an.sr
    n = len(x)
    blk, pad = int(block_seconds * sr), int(pad_seconds * sr)
    for s in range(0, n, blk):
        a, b = max(0, s - pad), min(n, s + blk + pad)
        y = process(x[a:b], an, st)
        e = min(n, s + blk)
        if progress:
            progress(e / n)
        yield s, y[s - a:s - a + (e - s)]


def settings_record(st: Settings, an: Analysis, source: str, version: str, outputs: dict) -> dict:
    return {
        "format": "swaralab-clean", "format_version": FORMAT_VERSION,
        "tool_version": version, "source": source,
        "settings": asdict(st),
        "click_threshold": CLICK_THRESHOLDS.get(st.clicks),
        "analysis": an.summary(),
        "outputs": outputs,
    }


def write_json(path, record: dict) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(record, f, indent=2, ensure_ascii=False)
        f.write("\n")


# --------------------------------------------------------------------------- input
def load_audio(path) -> tuple[np.ndarray, int]:
    """Read any audio file as float32 (n, channels). libsndfile first (wav, flac, ogg, mp3),
    FFmpeg for the rest (m4a, aac, ...)."""
    import soundfile as sf
    try:
        x, sr = sf.read(str(path), dtype="float32", always_2d=True)
        return x, sr
    except Exception:
        if not have_ffmpeg():
            raise
    info = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries",
                           "stream=sample_rate,channels", "-of", "csv=p=0", str(path)],
                          capture_output=True, text=True, check=True).stdout.strip().split(",")
    sr, ch = int(info[0]), int(info[1])
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).copy(), sr


def speed_hint(hum: Hum) -> str | None:
    """Mains hum is recorded at exactly 50 or 60 Hz, so a measured hum off that frequency
    suggests the recording now plays at the wrong speed (e.g. a disc or tape transfer)."""
    if not hum.f0:
        return None
    c = 1200 * np.log2(hum.f0 / hum.mains_hz)
    if abs(c) < 8:
        return None
    return (f"The hum is at {hum.f0:.2f} Hz instead of {hum.mains_hz:.0f} Hz: if it came from the "
            f"original recording, this copy plays {abs(c):.0f} cents too {'low' if c < 0 else 'high'} "
            f"({abs(hum.f0 / hum.mains_hz - 1) * 100:.1f} % too {'slow' if c < 0 else 'fast'}).")


# ------------------------------------------------------------------------ audition
def _flac_b64(sig: np.ndarray, sr: int) -> tuple[str, float]:
    """24-bit FLAC (base64) of a signal normalised to its peak; returns (b64, scale)."""
    import base64
    import io
    import soundfile as sf
    peak = float(np.abs(sig).max())
    scale = peak / 0.99 if peak > 0 else 1.0
    buf = io.BytesIO()
    sf.write(buf, (sig / scale).astype(np.float32), sr, format="FLAC", subtype="PCM_24")
    return base64.b64encode(buf.getvalue()).decode("ascii"), scale


def build_audition(x: np.ndarray, an: Analysis, start: float, length: float, input_name: str,
                   out_path, *, title: str = "", version: str = "", defaults: Settings | None = None) -> dict:
    """Write the audition page for a clip [start, start+length) and return a small report."""
    sr = an.sr
    n = len(x)
    a = int(max(0.0, min(start, n / sr - 1)) * sr)
    b = min(n, a + int(length * sr))
    pad = int(3 * sr)
    pa, pb = max(0, a - pad), min(n, b + pad)
    clip = x[pa:pb]
    if np.allclose(clip[:, 0], clip[:, -1]):
        clip = clip[:, :1]
    r_hum, r_clicks, r_hiss = components(clip, an)
    cut = slice(a - pa, a - pa + (b - a))
    tracks = {}
    for key, sig in [("orig", clip), ("hum", r_hum), ("hiss", r_hiss)] + \
                    [(f"clicks{lv}", r) for lv, r in r_clicks.items()]:
        s = sig[cut]
        if key != "orig" and not np.any(s):
            continue
        b64, scale = _flac_b64(s, sr)
        tracks[key] = {"flac": b64, "scale": scale}
    minutes = (b - a) / sr / 60
    st = defaults or Settings()
    data = {
        "title": title or input_name, "input": input_name, "version": version,
        "sr": sr, "channels": clip.shape[1], "duration": n / sr,
        "clip_start": a / sr, "clip_end": b / sr,
        "defaults": asdict(st),
        "hum": asdict(an.hum),
        "click_events": {lv: round(count_events(r[cut], sr) / minutes) for lv, r in r_clicks.items()},
        "info": [h for h in [speed_hint(an.hum)] if h] +
                ([] if r_clicks else ["FFmpeg not found: click removal unavailable."]),
        "tracks": tracks,
    }
    from pathlib import Path
    html = Path(__file__).with_name("clean_view.html").read_text(encoding="utf-8")
    html = html.replace("__TITLE__", (title or input_name).replace("<", "&lt;"))
    html = html.replace("__DATA__", json.dumps(data).replace("</", "<\\/"))
    Path(out_path).write_text(html, encoding="utf-8")
    return {"clip": (a / sr, b / sr), "click_events": data["click_events"], "info": data["info"]}
