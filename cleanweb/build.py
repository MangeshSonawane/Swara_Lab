"""Builds dist/index.html (one self-contained page) from src/page.html + src/dsp.js."""
from pathlib import Path
import subprocess
here = Path(__file__).parent
dsp = (here / "src/dsp.js").read_text(encoding="utf-8")
assert "</script" not in dsp.lower()
ver = "v" + (here / "VERSION").read_text().strip()
try:
    build = subprocess.run(["git", "describe", "--always", "--dirty"], cwd=here, capture_output=True, text=True).stdout.strip()
except OSError:
    build = ""
page = (here / "src/page.html").read_text(encoding="utf-8")
page = page.replace("__DSP__", dsp).replace("__VERSION__", f"{ver}" + (f" (build {build})" if build else ""))
(here / "dist").mkdir(exist_ok=True)
(here / "dist/index.html").write_text(page, encoding="utf-8")
print("dist/index.html", f"{len(page) / 1e3:.0f} kB", ver)
