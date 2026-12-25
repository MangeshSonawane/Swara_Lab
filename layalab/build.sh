#!/bin/sh
# Builds dist/index.html: one self-contained page with no server or libraries needed. Raise VERSION by 1 for every build handed over.
set -e
cd "$(dirname "$0")"; mkdir -p dist
node -e "
const fs=require('fs'),r=f=>fs.readFileSync(f,'utf8'),w=r('src/tracker.js').replace(/\nif \(typeof module[^\n]*/,'')+r('src/cycle.js').replace(/\nif \(typeof module[^\n]*/,'')+r('src/worker.js'),a=r('src/open.js')+r('src/app.js');
for(const s of[w,a])if(/<\/script/i.test(s))throw Error('script end tag inside code');
const h=r('src/index.html').replaceAll('__REL__','v'+r('VERSION').trim()).replace('__WORKER__',()=>w).replace('__APP__',()=>a);
fs.writeFileSync('dist/index.html',h);console.log('dist/index.html',(h.length/1e3).toFixed(0)+' KB')"
