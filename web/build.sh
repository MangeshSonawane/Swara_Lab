#!/bin/sh
# Builds dist/swaralab_v<N>.html: one self-contained file (no server needed).
# N is in web/VERSION: raise it by 1 for every build handed to the user.
set -e
cd "$(dirname "$0")"
npm install --no-audit --no-fund >/dev/null
mkdir -p build dist
base64 -w0 node_modules/rubberband-wasm/dist/rubberband.wasm > build/rb.b64
base64 -w0 node_modules/wasm-media-encoders/wasm/mp3.wasm > build/mp3.b64
npx esbuild src/worker.js --bundle --format=iife --loader:.b64=text --minify \
  --external:fs --external:path --external:crypto --outfile=build/worker.js --log-level=warning
npx esbuild src/app.js --bundle --format=iife --minify --outfile=build/app.js --log-level=warning
REL="$(cat VERSION)" BUILD="$(git describe --always --dirty 2>/dev/null || echo dev)" node -e "
const fs=require('fs'), r=f=>fs.readFileSync(f,'utf8');
const w=r('build/worker.js'), a=r('build/app.js'), p=r('node_modules/plotly.js-dist-min/plotly.min.js');
for (const [n,s] of [['worker',w],['app',a],['plotly',p]]) if (/<\/script/i.test(s)) throw new Error(n+' contains </script');
let h=r('src/index.html');
const v='v'+process.env.REL;
h=h.replaceAll('__REL__',v).replace('__VERSION__',v+' (build '+process.env.BUILD+')').replace('__WORKER__',()=>w).replace('__PLOTLY__',()=>p).replace('__APP__',()=>a);
const out='dist/swaralab_'+v+'.html'; fs.writeFileSync(out,h);
console.log(out, (h.length/1e6).toFixed(1)+' MB');"
