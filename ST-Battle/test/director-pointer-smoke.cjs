const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);await page.click('#quick-battle');await page.evaluate(()=>window.battle.running=false);await page.keyboard.press('4');await page.keyboard.press('Escape');await page.waitForTimeout(350);
  await page.evaluate(()=>{const s=window.battleScene;Object.assign(s.sim.player,{x:6000,y:0,z:0,heading:0,pitch:0,bank:0});Object.assign(s.sim.enemy,{x:7600,y:0,z:-1000,heading:180,pitch:0,bank:0});s.cinemaTracking=null;s.cinemaFixedPosition=new s.T.Vector3(6600,250,2400);s.update(0,true);});
  await page.locator('#show-camera-shuttles').check();await page.keyboard.press('9');assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.active),0);await page.keyboard.press('-');
  const box=await page.locator('#viewport>canvas').boundingBox();await page.mouse.move(box.x+box.width*.6,box.y+box.height*.5);
  const before=await page.evaluate(()=>window.battleScene.camera.zoom);await page.mouse.wheel(0,-100);await page.waitForFunction(value=>window.battleScene.camera.zoom>value*1.1,before);
  assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.manual),1);assert(await page.locator('#show-camera-shuttles').isChecked());
  await page.keyboard.press('0');assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.active),4);
  const selection=await page.evaluate(()=>{const s=window.battleScene,ray=new s.T.Vector3(.2,0,0).unproject(s.camera).sub(s.camera.position).normalize();return {point:s.camera.position.clone().addScaledVector(ray,1000).toArray(),zoom:s.camera.zoom};});
  await page.mouse.move(box.x+box.width*.45,box.y+box.height*.35);await page.mouse.down();await page.mouse.move(box.x+box.width*.75,box.y+box.height*.65,{steps:10});
  assert.equal(await page.locator('.director-marquee').evaluate(el=>getComputedStyle(el).display),'block');await page.mouse.up();
  const framed=await page.evaluate(point=>{const s=window.battleScene,p=new s.T.Vector3(...point).project(s.camera);return {point:p.toArray(),zoom:s.camera.zoom,active:s.cinemaDirector.active,manual:s.cinemaDirector.manualOverride};},selection.point);
  assert.equal(framed.active,4);assert(framed.manual);assert(Math.abs(framed.point[0])<.002&&Math.abs(framed.point[1])<.002,'the selected area is centered');assert(framed.zoom>selection.zoom*3.2);
  await page.mouse.move(box.x+box.width*.6,box.y+box.height*.5);await page.mouse.wheel(0,-100);
  await page.waitForFunction(value=>window.battleScene.camera.zoom>value,framed.zoom);
  const centered=await page.evaluate(point=>new window.battleScene.T.Vector3(...point).project(window.battleScene.camera).toArray(),selection.point);assert(Math.abs(centered[0])<.002&&Math.abs(centered[1])<.002,'wheel zoom retains the selected center');
  await page.mouse.down({button:'right'});await page.mouse.move(box.x+box.width*.6+90,box.y+box.height*.5+50,{steps:10});await page.mouse.up({button:'right'});
  const panned=await page.evaluate(point=>new window.battleScene.T.Vector3(...point).project(window.battleScene.camera).toArray(),selection.point);
  assert(Math.abs(panned[0]-180/box.width)<.002&&Math.abs(panned[1]+100/box.height)<.002,'right-drag moves the picture with the pointer');
  assert.equal(await page.locator('.director-marquee').evaluate(el=>getComputedStyle(el).display),'none','panning does not draw a zoom marquee');
  await page.keyboard.down('Shift');await page.mouse.move(box.x+box.width*.6,box.y+box.height*.5);await page.mouse.down();await page.mouse.move(box.x+box.width*.6-30,box.y+box.height*.5-20,{steps:5});await page.mouse.up();await page.keyboard.up('Shift');
  const shifted=await page.evaluate(point=>new window.battleScene.T.Vector3(...point).project(window.battleScene.camera).toArray(),selection.point);
  assert(Math.abs(shifted[0]-120/box.width)<.002&&Math.abs(shifted[1]+60/box.height)<.002,'Shift-left-drag is also available for panning');
  await page.mouse.dblclick(box.x+box.width*.6,box.y+box.height*.5);
  assert.equal(await page.evaluate(()=>window.battleScene.cinemaManualLenses[4]),undefined);assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirectorPans[4]),undefined);assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.active),4);assert.equal(await page.evaluate(()=>!!document.fullscreenElement),false);
  await page.screenshot({path:'exports/director-pointer-auto-zoom.png'});assert.deepEqual(errors,[]);console.log('Wheel zoom, marquee framing, right-drag and Shift-drag panning, focused-checkbox director keys, and double-click reset passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
