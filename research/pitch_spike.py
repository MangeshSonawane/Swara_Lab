"""Spike: which pitch tracker follows the lead in a full Hindustani-style mix?

Builds synthetic performances with a *known* lead pitch (bansuri-like lead with meend,
andolan and rests, tanpura drone, tabla-like strokes), runs each candidate tracker and
reports standard melody-extraction metrics (cf. MIREX):

  VR   voicing recall: share of truly voiced frames the tracker calls voiced
  VFA  voicing false alarm: share of truly unvoiced frames called voiced
  RPA  raw pitch accuracy: share of voiced frames within 50 cents of the truth
  OCT  octave errors: share of voiced frames off by ~1200 cents
  MAE  median |cents error| on frames within 50 cents
  RT   seconds of compute per minute of audio

Run:  python research/pitch_spike.py [--seconds 60] [--trackers melodia,rmvpe,crepe,pyin]
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

from synth import make_mix  # noqa: E402
from swaralab import pitch  # noqa: E402

SR = 44100


def evaluate(t_ref, f_ref, t_est, f_est):
    f_est = np.interp(t_ref, t_est, np.nan_to_num(f_est, nan=0.0), left=0, right=0)
    # interpolation across a voiced/unvoiced boundary yields junk; treat any blend as unvoiced
    v_ref, v_est = f_ref > 0, f_est > 0
    both = v_ref & v_est
    err = np.full(len(f_ref), np.nan)
    err[both] = 1200 * np.log2(f_est[both] / f_ref[both])
    ok = np.abs(err) <= 50
    octave = np.abs(np.abs(err) - 1200) <= 50
    return {
        "VR": v_est[v_ref].mean(),
        "VFA": v_est[~v_ref].mean() if (~v_ref).any() else 0.0,
        "RPA": ok[v_ref].mean(),
        "OCT": octave[v_ref].mean(),
        "MAE": float(np.median(np.abs(err[ok]))) if ok.any() else np.nan,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seconds", type=float, default=60)
    ap.add_argument("--trackers", default=",".join(pitch.TRACKERS))
    ap.add_argument("--seeds", type=int, default=3)
    args = ap.parse_args()
    trackers = args.trackers.split(",")
    rows = []
    for cond, kw in [("lead only", dict(drone=0, perc=0)),
                     ("lead+tanpura", dict(perc=0)),
                     ("full mix", dict()),
                     ("full mix, loud tabla", dict(perc=1.0, drone=0.5))]:
        for seed in range(args.seeds):
            sa = 164.81 * 2 ** (np.random.default_rng(100 + seed).uniform(-300, 0) / 1200)  # C#3..E3
            y, tr_t, tr_f = make_mix(sa, args.seconds, seed, **kw)
            for name in trackers:
                t0 = time.perf_counter()
                tr = pitch.track(y, SR, method=name, clean=True)
                rt = (time.perf_counter() - t0) / (args.seconds / 60)
                m = evaluate(tr_t, tr_f, tr.times, tr.hz)
                m.update(cond=cond, tracker=name, seed=seed, RT=rt)
                rows.append(m)
                print(f"{cond:22s} seed {seed} {name:8s} " +
                      " ".join(f"{k} {m[k]:.3f}" for k in ("VR", "VFA", "RPA", "OCT")) +
                      f" MAE {m['MAE']:.1f}c RT {rt:.1f}s/min", flush=True)
    print("\n| Condition | Tracker | VR | VFA | RPA | Octave err | Median err (c) | s per audio min |")
    print("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for cond in dict.fromkeys(r["cond"] for r in rows):
        for name in trackers:
            rs = [r for r in rows if r["cond"] == cond and r["tracker"] == name]
            avg = {k: np.nanmean([r[k] for r in rs]) for k in ("VR", "VFA", "RPA", "OCT", "MAE", "RT")}
            print(f"| {cond} | {name} | {avg['VR']:.2f} | {avg['VFA']:.2f} | {avg['RPA']:.2f} | "
                  f"{avg['OCT']:.2f} | {avg['MAE']:.1f} | {avg['RT']:.1f} |")


if __name__ == "__main__":
    main()
