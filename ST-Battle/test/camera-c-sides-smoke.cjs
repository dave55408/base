const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  const defaults=await page.evaluate(()=>({risk:window.battleScene.cinemaPersonalities.map(p=>p.value),speed:window.battleScene.cinemaSpeedPercents}));
  assert.deepEqual(defaults.speed,[200,75,75]);assert.equal(defaults.risk[0],0);assert(defaults.risk[1]>.99&&defaults.risk[2]>.99);
  await page.click('#quick-battle');await page.evaluate(()=>window.battle.running=false);await page.keyboard.press('4');
  await page.evaluate(()=>{
    const s=window.battleScene,sim=window.battle;Object.assign(sim.player,{x:4800,y:0,z:0,heading:0,pitch:0,bank:0});Object.assign(sim.enemy,{x:7200,y:0,z:0,heading:0,pitch:0,bank:0});
    s.cinemaTracking=null;s.cinemaFixedPosition=new s.T.Vector3(6000,250,4000);s.cinemaSpeedPercents=[0,75,75];s.update(0,true);s.takeCinemaCamera(2,{override:true});
  });
  for(const side of ['right','left']){
    const view=await page.evaluate(side=>{
      const s=window.battleScene;if(side==='left'){s.sim.player.x=7200;s.sim.enemy.x=4800;s.syncWeaponShip(s.sim.player);s.syncWeaponShip(s.sim.enemy);}
      for(let i=0;i<800;i++)s.cinemaCamera(new s.T.Vector3(),new s.T.Vector3(),.05);s.update(0,true);
      const ship=s.ships.Yorktown,local=s.cinemaThirdTracking.position.clone().sub(s.cinemaSubject(ship)).applyQuaternion(ship.quaternion.clone().invert()),enterprise=s.ships.Enterprise,bLocal=s.cinemaSecondTracking.position.clone().sub(s.cinemaSubject(enterprise)).applyQuaternion(enterprise.quaternion.clone().invert());return {local:local.toArray(),side:s.cinemaThirdTracking.hullViewSide,bLocal:bLocal.toArray(),bSide:s.cinemaSecondTracking.hullViewSide,active:s.cinemaDirector.active};
    },side);
    assert.equal(view.active,2,'director take overrides automatic suggestions');assert.equal(view.side,side==='right'?-1:1);assert(view.local[0]*(side==='right'?-1:1)>20&&view.local[2]>20);
    assert.equal(view.bSide,side==='right'?1:-1);assert(view.bLocal[0]*(side==='right'?1:-1)>20&&view.bLocal[2]>20,'Camera B follows the same port/starboard rule for Enterprise');
    await page.screenshot({path:'exports/camera-c-'+side+'-'+(side==='right'?'port':'starboard')+'.png'});
  }
  await page.keyboard.press('9');assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.active),0);
  await page.keyboard.press('0');assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.active),4);
  await page.evaluate(()=>{const s=window.battleScene;for(let i=0;i<100;i++)s.adjustCinemaZoom(1);s.update(.05,true);});
  assert.equal(await page.evaluate(()=>window.battleScene.cinemaDirector.active),4);assert.equal(await page.evaluate(()=>window.battleScene.cinemaChaseViews[4].lensZoom),64);
  assert.deepEqual(errors,[]);console.log('Camera C port/starboard framing, reckless 75% B/C defaults, 9=A, 0=Enterprise chase, manual override and 64x zoom passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
