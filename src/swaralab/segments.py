"""Segment-wise Sa analysis: voting, timeline, and music start/end for trimming.

The file is cut into overlapping segments (default 30 s, hop 15 s). Each segment gets
its own spectral Sa estimate and a 'steadiness' score (how sharply one harmonic series
stands out). Segments with a steady pitch vote for a note (octave ignored); the note
with most votes wins. The final Sa is refined using only the agreeing segments, and
Essentia (if installed) cross-checks it on the same audio.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from .sa import (ANALYSIS_SR, SaEstimate, _coarse_spectral, _harmonic_score, _has_essentia,
                 _refine, _to_mono_44k, pitch_class_distance_cents)

N_FFT = 32768
HOP = N_FFT // 2

# Steadiness threshold (harmonic-score peak above the local median), per 30 s segment.
# Calibrated on synthetic signals (2026-12-08): speech 0.6-3.6, silence 0.4-0.7,
# music without drone 12.8-16.6, music with drone 21-24. Set low in the gap because
# real recordings will be less clean than synthetic ones. Revisit with real recordings.
STEADY_MIN = 5.0


@dataclass
class Segment:
    start: float
    end: float
    hz: float | None       # refined Sa estimate for this segment (None if not steady)
    steadiness: float
    label: str = ""        # 'sa' (agrees with the winner), 'other', 'unsteady'


@dataclass
class SaAnalysis:
    estimate: SaEstimate
    segments: list[Segment]
    votes: int                       # segments agreeing with the winning note
    steady_segments: int             # segments with a steady pitch
    music_start: float               # seconds; where steady Sa first appears
    music_end: float                 # seconds; where it last appears
    duration: float
    window: tuple[float, float]      # analysed (start, end) in seconds
    details: dict = field(default_factory=dict)

    def timeline(self, min_span: float = 6.0) -> list[tuple[float, float, str]]:
        """(start, end, description) spans at ~1 s resolution.

        Each analysis frame is 'Sa present' if its smoothed Sa salience is at least half
        the typical level in the music; otherwise 'no steady Sa', or 'different pitch'
        if it lies in a segment that voted for another note. Spans shorter than
        `min_span` seconds are merged into their neighbours.
        """
        ft, on = self.details.get("frame_times"), self.details.get("frame_on")
        if ft is None or len(ft) == 0:
            return [(self.window[0], self.window[1], f"Sa {self.estimate.note}")]
        others = [s for s in self.segments if s.label == "other"]
        labels = []
        for t, o in zip(ft, on):
            if o:
                labels.append(f"Sa {self.estimate.note}")
                continue
            other = next((s for s in others if s.start <= t < s.end), None)
            labels.append(f"different Sa? (~{_note(other.hz).split()[0]})" if other
                          else "no steady Sa (speech, silence, applause?)")
        # frame boundaries halfway between frame centres
        edges = np.concatenate([[self.window[0]], (ft[1:] + ft[:-1]) / 2, [self.window[1]]])
        spans: list[list] = []
        for i, lab in enumerate(labels):
            if spans and spans[-1][2] == lab:
                spans[-1][1] = edges[i + 1]
            else:
                spans.append([edges[i], edges[i + 1], lab])
        # absorb short spans into the previous one (or the next, at the start)
        changed = True
        while changed and len(spans) > 1:
            changed = False
            for i, sp in enumerate(spans):
                if sp[1] - sp[0] < min_span:
                    j = i - 1 if i > 0 else i + 1
                    lo, hi = min(i, j), max(i, j)
                    keep = spans[j][2]
                    spans[lo:hi + 1] = [[spans[lo][0], spans[hi][1], keep]]
                    changed = True
                    break
            # merge equal neighbours
            merged = [spans[0]]
            for sp in spans[1:]:
                if sp[2] == merged[-1][2]:
                    merged[-1][1] = sp[1]
                else:
                    merged.append(sp)
            spans = merged
        return [(float(s[0]), float(s[1]), s[2]) for s in spans]


def _note(hz: float) -> str:
    return SaEstimate(hz=hz, method="", coarse_hz=hz).note


def _frames(x: np.ndarray):
    win = np.hanning(N_FFT).astype(np.float32)
    for s in range(0, max(len(x) - N_FFT, 0) + 1, HOP):
        seg = x[s:s + N_FFT]
        if len(seg) < N_FFT:
            return
        yield s, np.abs(np.fft.rfft(seg * win)) ** 2


def analyse(audio: np.ndarray, sample_rate: int, *, start: float | None = None,
            end: float | None = None, segment_seconds: float = 30.0,
            fmin: float = 100.0, fmax: float = 375.0, use_essentia: bool = True) -> SaAnalysis:
    """Segment-wise Sa analysis of audio[start:end] (seconds; None = whole file)."""
    x_full = _to_mono_44k(audio, sample_rate)
    sr = ANALYSIS_SR
    duration = len(x_full) / sr
    a = max(0.0, start or 0.0)
    b = min(duration, end if end is not None else duration)
    if b - a < 2:
        raise ValueError(f"analysis window too short ({b - a:.1f} s); need at least 2 s")
    x = x_full[int(a * sr):int(b * sr)]
    freqs = np.fft.rfftfreq(N_FFT, 1 / sr)

    # 1. Per-segment average spectra in a single streaming pass
    seg_len = min(segment_seconds, b - a)
    hop_s = seg_len / 2
    seg_starts = np.arange(0, max(b - a - seg_len, 0) + 1e-9, hop_s)
    if len(seg_starts) == 0 or seg_starts[-1] + seg_len < (b - a) - 1:
        seg_starts = np.append(seg_starts, max(0.0, (b - a) - seg_len))
    acc = np.zeros((len(seg_starts), len(freqs)))
    cnt = np.zeros(len(seg_starts))
    for s, p in _frames(x):
        t = (s + N_FFT / 2) / sr
        idx = np.where((seg_starts <= t) & (t < seg_starts + seg_len))[0]
        acc[idx] += p
        cnt[idx] += 1
    if cnt.sum() == 0:
        raise ValueError("recording too short for Sa estimation (need at least ~1 s)")

    # 2. Per-segment estimate + steadiness
    segments: list[Segment] = []
    for i, s0 in enumerate(seg_starts):
        if cnt[i] == 0:
            continue
        logspec = np.log(acc[i] / cnt[i] + 1e-12)
        coarse = _coarse_spectral(freqs, logspec, fmin, fmax)
        hz, sharp = _refine(freqs, logspec, coarse)
        steady = sharp >= STEADY_MIN
        segments.append(Segment(a + s0, a + s0 + seg_len, hz if steady else None, sharp,
                                "" if steady else "unsteady"))

    # 3. Vote: cluster steady segments by note (octave ignored, within 35 cents)
    steady = [s for s in segments if s.hz]
    if not steady:
        # nothing steady anywhere: fall back to the whole-window estimate
        from .sa import estimate_sa
        est = estimate_sa(x, sr)
        for s in segments:
            s.label = "unsteady"
        return SaAnalysis(est, segments, 0, 0, a, b, duration, (a, b),
                          {"fallback": True, "mixed": False})
    best, best_w = None, -1.0
    for cand in steady:
        w = sum(s.steadiness for s in steady if pitch_class_distance_cents(s.hz, cand.hz) < 35)
        if w > best_w:
            best, best_w = cand, w
    for s in steady:
        s.label = "sa" if pitch_class_distance_cents(s.hz, best.hz) < 35 else "other"
    agreeing = [s for s in segments if s.label == "sa"]

    # Is there a second substantial Sa (e.g. two pieces in one file)?
    others = [s for s in steady if s.label == "other"]
    second_hz, second_w = None, 0.0
    for cand in others:
        w = sum(s.steadiness for s in others if pitch_class_distance_cents(s.hz, cand.hz) < 35)
        if w > second_w:
            second_hz, second_w = cand.hz, w
    mixed = second_hz is not None and second_w >= 0.25 * sum(s.steadiness for s in steady)

    # 4. Final refinement on the agreeing segments only
    idx = [i for i, s in enumerate(segments) if s.label == "sa"]
    pooled = np.log(acc[idx].sum(axis=0) / cnt[idx].sum() + 1e-12)
    coarse = best.hz
    hz, sharp = _refine(freqs, pooled, coarse, span_cents=25)
    est = SaEstimate(hz=hz, method="segments", coarse_hz=coarse,
                     details={"peak_sharpness": sharp, "seconds_analysed": b - a})

    # 5. Essentia cross-check on the agreeing audio only
    agree = None
    if use_essentia and _has_essentia():
        import essentia.standard as es
        parts = [x[int((s.start - a) * sr):int((s.end - a) * sr)] for s in _merge(agreeing)]
        y = np.ascontiguousarray(np.concatenate(parts), dtype=np.float32)
        ess_coarse = float(es.TonicIndianArtMusic(minTonicFrequency=fmin, maxTonicFrequency=fmax)(y))
        ess_hz, _ = _refine(freqs, pooled, ess_coarse)
        ess = SaEstimate(hz=ess_hz, method="essentia", coarse_hz=ess_coarse)
        agree = pitch_class_distance_cents(ess.hz, est.hz) < 50
        est.details["candidates"] = [ess, SaEstimate(hz=est.hz, method="spectral", coarse_hz=coarse)]
    est.details["agree"] = agree

    # 6. Music boundaries: per-frame Sa salience (second pass), smoothed over ~3 s
    times, sal = [], []
    for s, p in _frames(x):
        times.append((s + N_FFT / 2) / sr + a)
        sal.append(_harmonic_score(freqs, np.log(p + 1e-12), np.array([hz]))[0])
    ft, sal = np.array(times), np.array(sal)
    k = max(1, int(round(3.0 / (HOP / sr))))
    sal_s = np.convolve(sal, np.ones(k) / k, mode="same")
    in_music = np.zeros(len(ft), bool)
    for s in agreeing:
        in_music |= (ft >= s.start) & (ft < s.end)
    ref = np.median(sal_s[in_music]) if in_music.any() else np.median(sal_s)
    frame_on = sal_s >= 0.5 * ref
    on = np.where(frame_on)[0]
    lead = 1.0  # seconds of margin: keep a little before/after rather than clip music
    music_start = max(a, float(ft[on[0]]) - HOP / sr - lead) if len(on) else a
    music_end = min(b, float(ft[on[-1]]) + HOP / sr + lead) if len(on) else b

    return SaAnalysis(est, segments, len(agreeing), len(steady), music_start, music_end,
                      duration, (a, b), {"frame_times": ft, "frame_on": frame_on,
                                         "mixed": mixed, "second_hz": second_hz})


def _merge(segs: list[Segment]) -> list[Segment]:
    out: list[Segment] = []
    for s in sorted(segs, key=lambda s: s.start):
        if out and s.start <= out[-1].end:
            out[-1] = Segment(out[-1].start, max(out[-1].end, s.end), out[-1].hz, out[-1].steadiness, out[-1].label)
        else:
            out.append(Segment(s.start, s.end, s.hz, s.steadiness, s.label))
    return out


def parse_time(text: str) -> float:
    """'90', '90.5', '1:30', '1:02:03' -> seconds."""
    parts = text.strip().split(":")
    if not 1 <= len(parts) <= 3:
        raise ValueError(f"can't read time {text!r}; use e.g. 90, 1:30 or 1:02:03")
    secs = 0.0
    for p in parts:
        secs = secs * 60 + float(p)
    return secs


def fmt_time(seconds: float) -> str:
    seconds = max(0, round(seconds))
    h, rem = divmod(seconds, 3600)
    m, s = divmod(rem, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"
