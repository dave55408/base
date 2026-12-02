const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/shader|WebGL|THREE/.test(m.text()))errors.push(m.text());});
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  await page.click('#quick-battle');await page.keyboard.press('Escape');await page.keyboard.press('2');
  await page.evaluate(()=>{window.battle.running=false;window.battleScene.update(0,true);});
  await page.screenshot({path:'exports/forward-rectangular-viewscreen.png'});
  await page.keyboard.press('4');
  const rack=await page.evaluate(()=>{
    const s=window.battleScene,sim=window.battle,T=s.T;sim.running=false;
    Object.assign(sim.player,{x:3000,y:0,z:0,heading:0,pitch:0,bank:0});Object.assign(sim.enemy,{x:3500,y:0,z:-600,heading:180,pitch:0,bank:0});
    sim.turn.phase='attack';sim.turn.maneuver='direct';sim.turn.navigation={stage:'attack'};
    s.cinemaTracking=null;s.cinemaFixedPosition=new T.Vector3(3250,250,1500);s.update(0,true);s.cinemaDirector.manual=0;s.cinemaDirector.active=0;s.update(0,true);
    const gl=s.renderer.getContext(),size=s.renderer.getDrawingBufferSize(new T.Vector2());
    const pixels=()=>{const data=new Uint8Array(size.x*size.y*4);gl.readPixels(0,0,size.x,size.y,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;};
    s.renderer.render(s.scene,s.camera);const original=pixels();
    if(!s.startCinemaRackFocus('Yorktown'))throw Error('Could not start damage rack focus');
    s.renderCinemaRackFocus(0);const focused=pixels();let difference=0;
    for(let i=0;i<original.length;i++)if(i%4!==3)difference+=Math.abs(original[i]-focused[i]);
    const colorDifference=difference/(size.x*size.y*3);if(colorDifference>.5)throw Error('Rack focus changes scene brightness: '+colorDifference);
    const camera=s.cinemaDirector.active,position=s.camera.position.clone();s.update(.1,true);
    if(!s.cinemaFocusPass)throw Error('No depth of field pass');
    const start=s.cinemaRackFocus.distance;for(let i=0;i<14;i++)s.update(.1,true);
    return {camera,active:s.cinemaDirector.active,positionDrift:s.camera.position.distanceTo(position),start,end:s.cinemaRackFocus.distance,age:s.cinemaRackFocus.age,colorDifference};
  });
  assert.equal(rack.camera,rack.active);assert(rack.positionDrift<1e-6);assert(Math.abs(rack.start-rack.end)>50);assert(rack.age>1.2);
  await page.screenshot({path:'exports/cinema-damage-rack-focus.png'});
  const station=await page.evaluate(()=>{
    const s=window.battleScene,sim=window.battle;sim.setEnemyPersonality('k7');sim.turn.enemyOrders=sim.planEnemy().map(o=>({...o,status:'pending'}));
    Object.assign(sim.enemy,{x:sim.station.x,y:sim.station.y+50,z:sim.station.z-1000,heading:180,pitch:0});
    const hit=s.resolveWeaponHit(sim.enemy,sim.station,'hull','phaser');if(!hit)throw Error('Phaser failed to hit K7 model');
    sim.damage(sim.station,sim.enemy,80,'phaser','hull',hit);s.update(0,true);
    const scars=s.station.userData.scars.length,hull=sim.station.hull;sim.damageStation(sim.enemy,1000,'torpedo',hit);s.update(0,true);
    return {scars,hull,destroyed:sim.station.destroyed,result:sim.result,finite:s.station.userData.breakupParts.every(p=>p.position.toArray().every(Number.isFinite))};
  });
  assert(station.scars>0);assert(station.hull<100);assert(station.destroyed);assert.equal(station.result,null);assert(station.finite);
  assert.deepEqual(errors,[]);console.log('Rectangular forward view, closer cinema chase, damage rack focus, and K7 damage/destruction browser checks passed.',JSON.stringify({rack,station}));
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
