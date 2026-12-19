# python3 -I test/sa_parity.py <repo>/src <mono44.f32>
import sys, json, time, numpy as np
sys.path.insert(0, sys.argv[1])
from swaralab.segments import analyse
x = np.fromfile(sys.argv[2], np.float32)
t = time.time(); an = analyse(x, 44100)
e = an.estimate
print(json.dumps({"secs": round(time.time() - t, 1), "hz": e.hz, "note": e.note, "agree": e.details.get("agree"),
  "cand": [c.hz for c in e.details.get("candidates", [])], "votes": an.votes, "steady": an.steady_segments,
  "mixed": an.details.get("mixed"), "second": an.details.get("second_hz"), "musicStart": an.music_start, "musicEnd": an.music_end,
  "timeline": an.timeline()}, indent=1, default=float))
