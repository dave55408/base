const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);await page.click('#quick-battle');await page.evaluate(()=>window.battle.running=false);await page.keyboard.press('4');
  for(const [key,index,label,id] of [['8',0,'8 / WIDE','cinema-take-a'],['9',1,'9 / CHASE','cinema-take-b'],['0',2,'0 / TARGET','cinema-take-c'],['-',6,'- / FLY-BY','cinema-take-d'],['=',1,'= / BRIDGE','cinema-bridge-pass']]){
    await page.keyboard.press(key);
    await page.waitForFunction(label=>document.getElementById('live-camera-name').textContent===label,label);
    assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.manual),index);
    assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#'+id).getAttribute('aria-keyshortcuts'),key);
  }
  await page.keyboard.press('9');const before=await page.evaluate(()=>window.battleScene.camera.zoom);
  await page.keyboard.press('Numpad8');const closer=await page.evaluate(()=>({zoom:window.battleScene.camera.zoom,factors:window.battleScene.cinemaZoomFactors.slice(),mode:window.battleScene.mode}));
  assert(closer.zoom>before*1.1);assert.equal(closer.mode,'cinematic');assert.equal(closer.factors[0],1);assert.equal(closer.factors[2],1);
  await page.keyboard.press('Numpad7');assert(Math.abs(await page.evaluate(()=>window.battleScene.cinemaZoomFactors[1])-1)<1e-8);
  await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',code:'Numpad8',location:3,bubbles:true,cancelable:true})));
  assert(await page.evaluate(()=>window.battleScene.cinemaZoomFactors[1]>1));
  await page.keyboard.press('0');assert.equal(await page.evaluate(()=>window.battleScene.cinemaZoomFactors[2]),1);
  await page.locator('#camera-personality-b').focus();await page.keyboard.press('8');assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.active),2,'typing in controls does not change the live camera');
  await page.screenshot({path:'exports/director-keyboard-controls.png'});assert.deepEqual(errors,[]);console.log('Director 8/9/0/-/= camera selection and numpad 7/8 per-camera zoom passed, including Num Lock off and focused-input guards.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
