# python3 -I test/curve_parity.py <repo>/src <mono44.f32> <js_out.f32>
import sys, numpy as np
sys.path.insert(0, sys.argv[1])
from swaralab.pitch import track
x = np.fromfile(sys.argv[2], np.float32)
tr = track(x, 44100, method="melodia")
j = np.fromfile(sys.argv[3], np.float32).astype(float)
p = tr.hz
n = min(len(p), len(j)); p, j = p[:n], j[:n]
print("frames py", len(tr.hz), "js", len(j))
fp, fj = np.isfinite(p), np.isfinite(j)
print("voiced py %.4f js %.4f agree %.4f" % (fp.mean(), fj.mean(), (fp == fj).mean()))
b = fp & fj
d = np.abs(1200 * np.log2(p[b] / j[b]))
print("cents diff: median %.4f  p99 %.4f  max %.2f" % (np.median(d), np.percentile(d, 99), d.max()))
