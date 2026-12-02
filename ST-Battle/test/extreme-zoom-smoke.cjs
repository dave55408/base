const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);await page.click('#quick-battle');await page.keyboard.press('4');
  const result=await page.evaluate(()=>{
    const s=window.battleScene,sim=window.battle,T=s.T;sim.running=false;sim.turn.phase='attack';sim.turn.navigation={stage:'attack'};
    Object.assign(sim.player,{x:6000,y:0,z:0,heading:0,pitch:0,bank:0});Object.assign(sim.enemy,{x:6500,y:0,z:0,heading:180,pitch:0,bank:0});
    s.cinemaTracking=null;s.cinemaFixedPosition=new T.Vector3(6250,200,2400);s.cinemaSpeedPercents=[0,0,0];s.update(0,true);
    const synchronize=s.synchronizeCinemaTrackers.bind(s);s.synchronizeCinemaTrackers=(states,...args)=>{synchronize(states,...args);states[1].lensZoom=50;};
    s.takeCinemaCamera(1);s.update(0,true);const extreme=s.cinemaExtremeZoom(s.cinemaSecondTracking,1);s.cinemaRackFocus={age:0,camera:1};s.update(.05,true);
    return {extreme,active:s.cinemaDirector.active,manual:s.cinemaDirector.manual,reason:s.cinemaDirector.lastCutReason,rack:s.cinemaRackFocus,safe:!s.cinemaExtremeZoom(s.cinemaActiveTracking,s.cinemaDirector.active)};
  });
  assert(result.extreme);assert.equal(result.active,0);assert.equal(result.manual,null);assert.equal(result.reason,'extreme-zoom');assert.equal(result.rack,null);assert(result.safe);
  await page.screenshot({path:'exports/extreme-zoom-safe-cut.png'});assert.deepEqual(errors,[]);console.log('Extreme zoom cuts immediately to safe Camera A, overriding manual hold and rack focus.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
