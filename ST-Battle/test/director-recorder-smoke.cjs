const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleDirectorRecorder);await page.click('#quick-battle');await page.evaluate(()=>window.battle.running=false);await page.keyboard.press('4');await page.keyboard.press('Escape');await page.waitForTimeout(350);
  await page.keyboard.press('9');await page.keyboard.press('Numpad8');await page.keyboard.press('0');await page.keyboard.press('8');
  await page.locator('#camera-personality-c').fill('85');await page.locator('#camera-shuttle-speed-b').fill('65');
  await page.waitForTimeout(1200);
  const downloadPromise=page.waitForEvent('download');await page.click('#director-record-export');const download=await downloadPromise;await download.saveAs('exports/director-recorder-validation.json');
  const data=JSON.parse(fs.readFileSync('exports/director-recorder-validation.json','utf8'));
  assert.equal(data.schema,'st-battle.director-session');assert(data.samples.length>=1);assert.equal(data.samples.at(-1).state.cameras.length,3);assert(data.events.some(e=>e.action==='zoom'));assert(data.events.some(e=>e.state.director.feed==='Camera C'));
  assert(data.samples.at(-1).state.cameras.every(c=>Number.isFinite(c.position.x)&&Number.isFinite(c.speedWorldUnitsPerSecond)));
  assert(data.samples.at(-1).state.ships.every(s=>Number.isFinite(s.position.x)));
  assert(data.styleProfile.rules.some(r=>r.kind==='speed-setting'&&r.camera==='Camera B'&&r.value===65));assert(data.styleProfile.rules.some(r=>r.kind==='personality-setting'&&r.value===.85));assert.equal(data.styleProfile.appliedToAutomaticDirector,false);
  const before=await page.evaluate(()=>window.battleDirectorRecorder.session.events.length);await page.click('#director-record-toggle');await page.keyboard.press('0');assert.equal(await page.evaluate(()=>window.battleDirectorRecorder.session.events.length),before);
  await page.screenshot({path:'exports/director-recorder-controls.png'});assert.deepEqual(errors,[]);console.log('Real browser capture, controls, download, telemetry and style proposals passed. Validation JSON contains scripted QA inputs, not user preferences.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
