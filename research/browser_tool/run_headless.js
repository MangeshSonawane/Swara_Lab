const { chromium } = require('playwright');
(async()=>{
  const [throttle,len,engine]=[+process.argv[2]||1, process.argv[3]||'0', process.argv[4]||'r3'];
  const b=await chromium.launch(); const ctx=await b.newContext(); const p=await ctx.newPage();
  p.on('console',m=>{if(m.text().startsWith('[bench]'))console.log(m.text().slice(8));});
  p.on('pageerror',e=>console.log('PAGEERR',e.message));
  await p.goto('http://localhost:8765/swaralab-browser-test.html');
  if(throttle>1){const c=await ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate',{rate:throttle}); console.log('CPU throttle',throttle+'x');}
  await p.setInputFiles('#file','/tmp/audio/nat.mp3'); await p.selectOption('#len',len); await p.selectOption('#engine',engine);
  await p.click('#go');
  await p.waitForFunction(()=>window.benchResults&&(window.benchResults.done||window.benchResults.failed),null,{timeout:590000,polling:2000});
  await p.screenshot({path:`/tmp/bench/shot_${throttle}.png`});
  await b.close();
})();
