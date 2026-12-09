"""Pitch curve of the lead melody: extraction and cleanup.

`track()` runs one of several trackers and returns a `PitchTrack` on a 10 ms grid, with
unvoiced frames as NaN. Trackers (chosen by research/pitch_spike.py, see PROJECT_LOG):

  rmvpe    RMVPE via rmvpe-onnx (MIT). Built for the lead voice inside a full mix.
  fcpe     FCPE via torchfcpe (MIT), weights bundled in the wheel. Fast, from the RVC family.
  melodia  Essentia PredominantPitchMelodia (AGPL). Classic predominant-melody method.
  crepe    torchcrepe (MIT). Accurate on clean, solo tracks.
  pyin     librosa pYIN (ISC). No ML; for clean, solo tracks.

The heavy libraries are imported lazily, so the rest of swaralab works without them.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

HOP_S = 0.01            # 10 ms frames: fine enough for andolan and fast gamaka
FMIN, FMAX = 60.0, 1500.0
TRACKERS = ("rmvpe", "fcpe", "melodia", "crepe", "pyin")

# Voicing thresholds on each tracker's own confidence scale (tuned in the spike).
DEFAULT_THRESHOLD = {"rmvpe": 0.03, "fcpe": 0.5, "melodia": 0.0, "crepe": 0.4, "pyin": 0.5}


@dataclass
class PitchTrack:
    times: np.ndarray        # seconds, frame centres
    hz: np.ndarray           # NaN where unvoiced
    confidence: np.ndarray   # tracker's own scale, 0..1
    method: str
    details: dict = field(default_factory=dict)

    @property
    def voiced(self) -> np.ndarray:
        return np.isfinite(self.hz)

    def slice(self, start: float | None = None, end: float | None = None) -> "PitchTrack":
        m = np.ones(len(self.times), bool)
        if start is not None:
            m &= self.times >= start
        if end is not None:
            m &= self.times < end
        return PitchTrack(self.times[m], self.hz[m], self.confidence[m], self.method, dict(self.details))


def _mono(audio: np.ndarray) -> np.ndarray:
    a = np.asarray(audio, dtype=np.float32)
    return a.mean(axis=1) if a.ndim > 1 else a


def _resample(x: np.ndarray, sr: int, target: int) -> np.ndarray:
    if sr == target:
        return x.astype(np.float32)
    from math import gcd
    from scipy.signal import resample_poly
    g = gcd(sr, target)
    return resample_poly(x, target // g, sr // g).astype(np.float32)


def _device(device: str | None) -> str:
    if device:
        return device
    try:
        import torch
        return "cuda" if torch.cuda.is_available() else "cpu"
    except ImportError:
        return "cpu"


# --- trackers: each returns (times, hz, confidence) with hz <= 0 or NaN for "no pitch" ---

def _rmvpe(x: np.ndarray, sr: int, device: str | None, chunk_s: float = 30.0, pad_s: float = 1.0):
    import logging
    logging.getLogger("rmvpe_onnx").setLevel(logging.WARNING)
    from rmvpe_onnx import RMVPE
    model = _rmvpe_model(device)
    y = _resample(x, sr, 16000)
    hop = 160
    n_frames = len(y) // hop + 1
    hz = np.zeros(n_frames)
    conf = np.zeros(n_frames)
    step, pad = int(chunk_s * 16000), int(pad_s * 16000)
    # Long files go through in overlapping chunks: bounded memory, no edge effects.
    for start in range(0, len(y), step):
        a, b = max(0, start - pad), min(len(y), start + step + pad)
        _, f, c, _ = model.predict(y[a:b], 16000)
        first = (start - a) // hop
        fa = start // hop
        fb = min(n_frames, (min(len(y), start + step)) // hop + (1 if start + step >= len(y) else 0))
        k = fb - fa
        hz[fa:fb] = f[first:first + k][:k]
        conf[fa:fb] = c[first:first + k][:k]
    return np.arange(n_frames) * hop / 16000, hz, conf


_RMVPE_CACHE: dict = {}


def _rmvpe_model(device):
    from rmvpe_onnx import RMVPE
    key = device or "auto"
    if key not in _RMVPE_CACHE:
        _RMVPE_CACHE[key] = RMVPE(device=device)
    return _RMVPE_CACHE[key]


# Essentia's default (0.2) drops a long held note (e.g. Pa right after a long Sa) even from a
# clean flute; 1.4 keeps it, with no extra false alarms in the synthetic tests (PROJECT_LOG).
MELODIA_VOICING_TOLERANCE = 1.4


def _melodia(x: np.ndarray, sr: int, device=None, voicing: float | None = None):
    import essentia
    essentia.log.infoActive = False
    import essentia.standard as es
    y = _resample(x, sr, 44100)
    y = es.EqualLoudness()(y)
    hop = 441
    f, c = es.PredominantPitchMelodia(frameSize=2048, hopSize=hop, minFrequency=FMIN,
                                      maxFrequency=FMAX, guessUnvoiced=False,
                                      voicingTolerance=MELODIA_VOICING_TOLERANCE if voicing is None else voicing)(y)
    return np.arange(len(f)) * hop / 44100, np.asarray(f, float), np.asarray(c, float)


def _crepe(x: np.ndarray, sr: int, device: str | None, model: str | None = None):
    import torch
    import torchcrepe
    dev = _device(device)
    model = model or ("full" if dev.startswith("cuda") else "tiny")
    y = torch.from_numpy(_resample(x, sr, 16000))[None]
    f, p = torchcrepe.predict(y, 16000, hop_length=160, fmin=FMIN, fmax=FMAX, model=model,
                              return_periodicity=True, batch_size=1024, device=dev,
                              decoder=torchcrepe.decode.viterbi)
    f, p = f[0].cpu().numpy(), p[0].cpu().numpy()
    return np.arange(len(f)) * 0.01, f.astype(float), p.astype(float)


_FCPE_CACHE: dict = {}


def _fcpe(x: np.ndarray, sr: int, device: str | None):
    import contextlib
    import io

    import torch
    dev = _device(device)
    if dev not in _FCPE_CACHE:
        from torchfcpe import spawn_bundled_infer_model
        with contextlib.redirect_stdout(io.StringIO()):
            _FCPE_CACHE[dev] = spawn_bundled_infer_model(device=dev)
    model = _FCPE_CACHE[dev]
    y = _resample(x, sr, 16000)
    n = len(y) // 160 + 1
    hz = np.zeros(n)
    conf = np.zeros(n)
    step, pad = 30 * 16000, 16000
    for start in range(0, len(y), step):
        a, b = max(0, start - pad), min(len(y), start + step + pad)
        seg = torch.from_numpy(y[a:b])[None, :, None].to(dev)
        frames = (b - a) // 160 + 1
        with torch.no_grad():
            f = model.infer(seg, 16000, decoder_mode="local_argmax", threshold=0.006,
                            f0_min=FMIN, f0_max=FMAX, interp_uv=False,
                            output_interp_target_length=frames)
        f = f.squeeze().cpu().numpy()
        first, fa = (start - a) // 160, start // 160
        k = min(n - fa, step // 160)
        hz[fa:fa + k] = f[first:first + k][:k]
    conf[:] = (hz > 0).astype(float)
    return np.arange(n) * 0.01, hz, conf


def _pyin(x: np.ndarray, sr: int, device=None):
    import librosa
    y = _resample(x, sr, 22050)
    hop = 221  # ~10 ms
    f, _, p = librosa.pyin(y, fmin=FMIN, fmax=FMAX, sr=22050, frame_length=2048, hop_length=hop)
    return np.arange(len(f)) * hop / 22050, np.nan_to_num(f, nan=0.0), np.nan_to_num(p)


_RUN = {"rmvpe": _rmvpe, "fcpe": _fcpe, "melodia": _melodia, "crepe": _crepe, "pyin": _pyin}


def available_tracker() -> str:
    """Default tracker: Melodia (best on real full performances so far, see PROJECT_LOG),
    then RMVPE, then pYIN."""
    import importlib.util
    for name, mod in (("melodia", "essentia"), ("rmvpe", "rmvpe_onnx"), ("pyin", "librosa")):
        if importlib.util.find_spec(mod) is not None:
            return name
    raise RuntimeError("no pitch tracker installed; pip install 'swaralab[pitch]'")


def track(audio: np.ndarray, sample_rate: int, *, method: str = "rmvpe", device: str | None = None,
          threshold: float | None = None, clean: bool = True, offset: float = 0.0,
          voicing: float | None = None) -> PitchTrack:
    """Pitch curve of the lead. `offset` (seconds) is added to the times, for excerpts.

    `voicing` (Melodia only): how readily a pitch contour counts as melody. Higher keeps
    more (fewer gaps, more accompaniment let through).
    """
    if method not in _RUN:
        raise ValueError(f"unknown pitch tracker {method!r}; choose from {', '.join(TRACKERS)}")
    x = _mono(audio)
    if method == "melodia":
        t, f, c = _melodia(x, sample_rate, device, voicing)
    else:
        t, f, c = _RUN[method](x, sample_rate, device)
    # resample onto a uniform 10 ms grid (trackers differ slightly in hop)
    grid = np.arange(0, len(x) / sample_rate, HOP_S)
    idx = np.clip(np.round(t / HOP_S).astype(int), 0, len(grid) - 1) if len(t) else np.array([], int)
    hz = np.full(len(grid), np.nan)
    conf = np.zeros(len(grid))
    ok = np.isfinite(f) & (f > 0)
    hz[idx[ok]] = f[ok]
    conf[idx] = c
    thr = DEFAULT_THRESHOLD[method] if threshold is None else threshold
    hz[conf <= thr] = np.nan if method != "melodia" else hz[conf <= thr]
    if method == "melodia":
        hz[~(conf > thr)] = np.nan
    hz[(hz < FMIN * 0.95) | (hz > FMAX * 1.05)] = np.nan
    tr = PitchTrack(grid + offset, hz, conf, method, {"threshold": thr})
    if clean:
        tr = cleanup(tr, x, sample_rate)
    return tr


# --- cleanup -------------------------------------------------------------------------------

def _runs(mask: np.ndarray):
    """(start, end) index pairs of True runs."""
    d = np.diff(np.concatenate([[0], mask.astype(int), [0]]))
    return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))


def _frame_db(x: np.ndarray, sr: int, n: int) -> np.ndarray:
    hop = int(sr * HOP_S)
    pad = np.pad(x, (hop, hop + n * hop))
    frames = pad[: (n + 2) * hop].reshape(-1, hop)
    rms = np.sqrt((frames.astype(np.float64) ** 2).mean(axis=1) + 1e-12)
    rms = np.maximum(np.maximum(rms[:-2], rms[1:-1]), rms[2:])  # 30 ms window centred on frame
    return 20 * np.log10(rms[:n])


def cleanup(tr: PitchTrack, audio: np.ndarray | None = None, sr: int | None = None, *,
            gate_db: float = 45.0, min_island_s: float = 0.05, fix_octaves: bool = True,
            median: int = 3, bridge_s: float = 0.0) -> PitchTrack:
    """Gate silence, fold octave slips, drop short blips, light median, optional bridging.

    Deliberately gentle: heavier smoothing would erase andolan and kan swaras.
    """
    hz = tr.hz.copy()
    if audio is not None and sr:
        db = _frame_db(_mono(audio), sr, len(hz))
        ref = np.percentile(db, 95)
        hz[db < ref - gate_db] = np.nan

    cents = 1200 * np.log2(hz / 100.0)
    if fix_octaves:
        # a short stretch one octave away from its surroundings is a tracker slip
        w = 25  # 250 ms context each side
        for a, b in _runs(np.isfinite(cents)):
            seg = cents[a:b]
            if len(seg) < 3:
                continue
            for i in range(len(seg)):
                lo, hi = max(0, i - w), min(len(seg), i + w + 1)
                ctx = np.median(seg[lo:hi])
                d = seg[i] - ctx
                if abs(abs(d) - 1200) < 250:
                    seg[i] -= 1200 * np.sign(d)
            cents[a:b] = seg

    if median > 1:
        from scipy.ndimage import median_filter
        for a, b in _runs(np.isfinite(cents)):
            if b - a >= median:
                cents[a:b] = median_filter(cents[a:b], size=median, mode="nearest")

    min_len = int(round(min_island_s / HOP_S))
    for a, b in _runs(np.isfinite(cents)):
        if b - a < min_len:
            cents[a:b] = np.nan

    if bridge_s > 0:
        max_gap = int(round(bridge_s / HOP_S))
        for a, b in _runs(~np.isfinite(cents)):
            if 0 < a and b < len(cents) and b - a <= max_gap:
                cents[a:b] = np.linspace(cents[a - 1], cents[b], b - a + 2)[1:-1]

    out = 100.0 * 2 ** (cents / 1200)
    return PitchTrack(tr.times, out, tr.confidence, tr.method, dict(tr.details, cleaned=True))
