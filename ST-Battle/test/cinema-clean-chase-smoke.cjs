const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  await page.click('#quick-battle');await page.keyboard.press('4');
  const counts=await page.evaluate(()=>{
    const s=window.battleScene,sim=window.battle,T=s.T;sim.running=false;sim.turn.phase='attack';sim.turn.navigation={stage:'attack'};sim.turn.maneuver='direct';
    Object.assign(sim.player,{x:3000,y:0,z:0,heading:0,pitch:0,bank:0});Object.assign(sim.enemy,{x:3000,y:0,z:-900,heading:180,pitch:0,bank:0});
    s.cinemaSpeedPercents=[0,100,100];s.cinemaTracking=null;s.cinemaFixedPosition=new T.Vector3(3000,160,1200);s.cinemaPersonalities.forEach(p=>{p.automatic=false;p.value=0;});s.update(0,true);
    const counts=[0,0,0,0,0,0],anchor=s.cinemaTracking.position.clone();
    for(let i=0;i<1800;i++){s.cinemaCamera(new T.Vector3(),new T.Vector3(),.1);counts[s.cinemaDirector.active]++;}
    if(s.cinemaTracking.position.distanceTo(anchor)>1e-8)throw Error('A moved during chase coverage');
    return counts;
  });
  assert(counts[4]>0&&counts[5]>0,'the automatic director uses both eligible chase shots: '+counts);
  for(const index of [4,5]){
    await page.evaluate(index=>{const s=window.battleScene;s.spatialEnabled=true;s.cinemaDirector.active=index;s.cinemaDirector.manual=null;s.cinemaDirector.held=0;s.update(0,true);},index);
    await page.waitForFunction(expected=>window.battleScene.cinemaDirector.active===expected,index);
    await page.waitForTimeout(120);
    const view=await page.evaluate(()=>{
      const s=window.battleScene;return {mode:s.mode,grids:Object.values(s.spatial).some(o=>o.visible),paths:Object.values(s.tacticalPaths||{}).some(p=>p.past.visible||p.future.visible),hud:getComputedStyle(document.getElementById('hud')).display,tag:getComputedStyle(document.getElementById('target-tag')).display,label:document.getElementById('live-camera-name').textContent};
    });
    assert.equal(view.mode,'cinematic');assert.equal(view.grids,false);assert.equal(view.paths,false);assert.equal(view.hud,'none');assert.equal(view.tag,'none');assert(view.label.includes('CHASE'));
    await page.screenshot({path:'exports/cinema-clean-chase-'+index+'.png'});
    const cut=await page.evaluate(()=>{const s=window.battleScene;s.sim.enemy.x=8000;s.update(.05);const active=s.cinemaDirector.active;s.sim.enemy.x=3000;s.update(0,true);return active;});
    assert(cut<4,'Yorktown leaving the frame ends the chase take immediately');
  }
  assert.deepEqual(errors,[]);console.log('Cinema automatically selects both chase shots and keeps grids, paths, HUD, and target tags out of the footage.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
