const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  await page.click('#quick-battle');await page.keyboard.press('4');
  await page.evaluate(()=>{
    const s=window.battleScene,sim=window.battle,T=s.T;sim.running=false;sim.turn.phase='attack';sim.turn.navigation={stage:'attack'};
    Object.assign(sim.player,{x:3000,y:0,z:0,heading:0,pitch:0,bank:0});Object.assign(sim.enemy,{x:3500,y:0,z:0,heading:180,pitch:0,bank:0});
    s.cinemaSpeedPercents=[0,100,100];s.cinemaTracking=null;s.cinemaFixedPosition=new T.Vector3(3250,200,5000);s.camera.zoom=1;
    s.cinemaPersonalities.forEach((p,i)=>{p.automatic=false;p.value=i===0?.2:.3;});s.update(0,true);s.takeCinemaCamera(0);
  });
  const wide=await advance(4);await page.screenshot({path:'exports/camera-a-pair-wide.png'});
  const close=await advance(4);await page.screenshot({path:'exports/camera-a-pair-push.png'});
  assert(close.active&&close.zoom>wide.zoom*1.1,'an occasional push tightens the safe two-ship frame');assert.deepEqual(close.position,wide.position);
  assert(close.bounds.every(p=>Math.abs(p[0])<=.801&&Math.abs(p[1])<=.801),'both complete hulls stay inside the middle 80 percent');
  await page.evaluate(()=>{window.battle.player.x=2000;window.battle.enemy.x=4500;window.battleScene.update(.05,true);});
  const spread=await advance(.05);assert(spread.zoom<close.zoom*.6);assert(spread.bounds.every(p=>Math.abs(p[0])<=.801&&Math.abs(p[1])<=.801));
  assert.deepEqual(errors,[]);console.log('Camera A safely zooms in on both ships, holds its position, and widens when they separate.');
  async function advance(seconds){return page.evaluate(seconds=>{const s=window.battleScene;for(let i=0;i<Math.round(seconds/.05);i++)s.cinemaCamera(new s.T.Vector3(),new s.T.Vector3(),.05);s.update(0,true);return {zoom:s.cinemaTracking.lensZoom,active:s.cinemaTracking.pairZoom.active,position:s.cinemaTracking.position.toArray(),bounds:Object.values(s.ships).flatMap(ship=>s.cinemaSubjectBounds.get(ship).map(corner=>ship.localToWorld(corner.clone()).project(s.camera).toArray()))};},seconds);}
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
