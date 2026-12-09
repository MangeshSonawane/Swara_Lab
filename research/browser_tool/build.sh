#!/bin/sh
# Builds swaralab-browser-test.html: one self-contained file (essentia.js + Rubber Band WASM inlined).
set -e
cd "$(dirname "$0")"
npm install --no-audit --no-fund
base64 -w0 node_modules/rubberband-wasm/dist/rubberband.wasm > rb.b64
npx esbuild worker.js --bundle --format=iife --loader:.b64=text --minify \
  --external:fs --external:path --external:crypto --outfile=worker.bundle.js
python3 -c "
p=open('page.html').read(); w=open('worker.bundle.js').read()
assert '</script' not in w.lower()
open('swaralab-browser-test.html','w').write(p.replace('__WORKER__', w))"
rm rb.b64 worker.bundle.js
echo "built swaralab-browser-test.html"
