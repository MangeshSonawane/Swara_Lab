// Drives the built page at phone size with real recordings. Usage: node test/page.js <recordings folder> <screenshot folder>
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert');
const [A, OUT] = process.argv.slice(2), url = 'file://' + path.resolve(__dirname, '../dist/index.html');
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true }), p = await c.newPage(), errs = [], nets = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() == 'error' && errs.push(m.text())); p.on('request', r => /^http/.test(r.url()) && nets.push(r.url()));
  await p.goto(url); await p.screenshot({ path: OUT + '/1-start.png' });
  const open = async f => { const t = Date.now(); await p.evaluate(() => { document.getElementById('file').value = ''; }); await p.setInputFiles('#file', path.join(A, f)); await p.waitForFunction(() => !document.getElementById('prog').hidden); await p.waitForFunction(() => document.getElementById('prog').hidden, null, { timeout: 120000 }); console.log(f, await p.textContent('#state'), Date.now() - t, 'ms'); };
  const idle = () => p.waitForFunction(() => !busy && !again, null, { timeout: 120000 }), at = async t => { await p.evaluate(t => seek(t), t); await p.click('#mark'); await idle(); }, fit = () => p.textContent('#fit');
  const beats = () => p.evaluate(() => D.beats), shot = n => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
  await open('yaman_violin_tanpura_tabla.mp3'); await p.evaluate(() => seek(80)); await p.waitForTimeout(100); console.log(await p.textContent('#say')); assert(/^16 matras, about 115 a minute, from 0:50$/.test(await p.textContent('#say'))); await p.evaluate(() => seek(0)); await at(51.49); assert(/^16 matras, 1\d\d a minute/.test(await p.textContent('#say')), await p.textContent('#say')); await at(59.75);
  console.log(await fit(), '|', await p.$$eval('#chips button', a => a.map(x => x.textContent))); await shot('2-guess'); await p.click('#chips button'); await idle(); assert(/fit: every gap/.test(await fit()), await fit());
  const v = await beats(); console.log('violin', v.length, v[0], v.at(-1)); assert(Math.abs(v.length - 248) < 3); await p.evaluate(() => seek(70)); await p.waitForTimeout(100); await shot('3-filled');
  await p.click('#play'); await p.waitForTimeout(1500); assert((await p.evaluate(() => now())) > 70.8); await p.click('#play');
  // wrong mark, moved back; then a new section with another taal
  await at(76.49 + .52); assert(/I count/.test(await fit()), await fit()); await shot('4-wrong'); await p.click('#prev'); await idle(); assert(/fit: every gap/.test(await fit()), await fit());
  await at(101.4 + .55 * 0 + 4 * .5217); const w = await fit(); console.log(w); await p.click('#sec'); await idle(); await p.selectOption('#taal', 'Keherwa'); await idle(); console.log(await p.$$eval('#seclist button', a => a.map(x => x.textContent))); await shot('5-sections');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')]); await d.saveAs(OUT + '/saved.json'); const s = JSON.parse(fs.readFileSync(OUT + '/saved.json')); console.log(d.suggestedFilename(), Object.keys(s).join(), s.sections);
  const before = await beats(); await open('yaman_violin_tanpura_tabla.mp3'); assert.deepStrictEqual(await beats(), before); assert.equal(await p.locator('#seclist button').count(), 2);
  await p.click('#optbtn'); await p.click('#clear'); await p.click('#clear'); await idle(); assert.equal((await beats()).length, 0); await p.setInputFiles('#open', OUT + '/saved.json'); await p.waitForFunction(() => D.beats.length); await idle(); assert.deepStrictEqual(await beats(), before);
  await p.click('#slow'); await idle(); console.log('half as fast:', await p.textContent('#say')); assert(/, 5\d a minute/.test(await p.textContent('#say'))); await shot('6-half');
  // an earlier sam can be reached and corrected, not only the last one
  await p.click('#fast'); await idle(); const third = await p.evaluate(() => M.sams.at(-1).t); while (await p.isEnabled('#samfwd')) await p.click('#samfwd'); assert(/^Sam 4 of 4/.test(await p.textContent('#samno'))); while (await p.isEnabled('#samback')) await p.click('#samback'); assert(/^Sam 1 of 4/.test(await p.textContent('#samno')));
  await p.click('#next'); await idle(); assert.equal(await p.evaluate(() => M.sams.indexOf(sel)), 0); assert(Math.abs(await p.evaluate(() => M.sams[0].t) - 51.95) < .15); await p.click('#prev'); await idle(); assert(Math.abs(await p.evaluate(() => M.sams.at(-1).t) - third) < .05);
  // a dataset file with 64 marks on the live recording
  await open('durga_bansuri_HPC.mp3'); await p.setInputFiles('#open', process.env.LAYALAB_MARKS ? process.env.LAYALAB_MARKS + '/durga-bansuri.json' : '/mnt/project-files/taal/marks/durga-bansuri.json'); const t = Date.now(); await p.waitForTimeout(100); await idle(); console.log('durga', Date.now() - t, 'ms', await fit()); await p.evaluate(() => seek(332)); await p.waitForTimeout(100); await shot('7-durga');
  // the taal is left at 5:20: no matras up to the next sam, the rest stays as it was, and removing the gap brings everything back
  const full = await beats(); await p.evaluate(() => { sel = null; seek(320); }); await p.waitForTimeout(100); await p.click('#stopt'); await idle(); await p.evaluate(() => seek(321.5)); await p.waitForTimeout(100); assert(/^The taal doesn't fit here, 5:20 to 5:23/.test(await p.textContent('#say')));
  const holed = await beats(); assert(!holed.some(t => t > 320.1 && t < 323)); assert(holed.every(t => full.some(u => Math.abs(u - t) < .05))); assert.equal(full.length - holed.length, 5); await p.click('#nogap'); await idle(); assert.deepStrictEqual(await beats(), full);
  // two taals: cycles are found without marks, and the second section gets its own
  await open('durga_bansuri_haldipur_bhopal.m4a'); await p.waitForTimeout(100); console.log(await p.$$eval('#hearlist button', a => a.map(x => x.textContent))); await shot('8-found-start');
  await p.click('#hearlist button >> nth=0'); await p.waitForTimeout(100); console.log(await p.textContent('#say'), await p.$$eval('#chips button', a => a.map(x => x.textContent))); await shot('8-found');
  await p.click('#chips button >> nth=0'); await idle(); await at(300); console.log(await p.textContent('#say')); assert(/^Jhaptaal, 10 matras, 6\d /.test(await p.textContent('#say')));
  await at(1050); if (await p.locator('#sec').isVisible()) await p.click('#sec'); await idle(); console.log(await p.textContent('#say')); assert(/16/.test(await p.textContent('#say'))); await p.selectOption('#taal', 'Teentaal'); await idle(); console.log(await p.$$eval('#seclist button', a => a.map(x => x.textContent))); await shot('9-two-taals');
  await open('yaman_D_tanpura_tabla.m4a'); await at(722.61); await p.selectOption('#taal', 'Teentaal'); await idle(); console.log((await beats()).length, await p.textContent('#say'));
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 412); console.log('errors', errs, 'requests', nets); await b.close(); assert(!errs.length && !nets.length);
})().catch(e => { console.error(e); process.exit(1); });
