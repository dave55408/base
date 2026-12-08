const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  await page.click('#quick-battle');await page.click('[data-camera="cinematic"]');
  await page.locator('#cinema-tactical').waitFor({state:'visible'});
  await page.evaluate(()=>{window.battle.running=false;const s=window.battleScene,render=s.renderCinemaTactical;s.renderCinemaTactical=function(...args){window.lastTacticalControls={...args[3]};return render.apply(this,args);};});
  await page.waitForTimeout(300);
  const liveLabel=page.locator('#live-camera'),masthead=page.locator('.masthead'),labelBox=await liveLabel.boundingBox(),topBox=await masthead.boundingBox();
  assert(Math.abs(labelBox.x+labelBox.width/2-topBox.x-topBox.width/2)<1,'live camera name sits at the center of the top toolbar');
  assert(await page.locator('#replay-last-pass').isHidden());
  for(const [id,name] of [['cinema-take-a','8 / WIDE'],['cinema-take-b','9 / CHASE'],['cinema-take-c','0 / TARGET'],['cinema-take-d','- / FLY-BY'],['cinema-bridge-pass','= / BRIDGE']]){
    await page.locator('#'+id).click();
    await page.waitForFunction(expected=>document.getElementById('live-camera-name').textContent===expected,name);
    assert.equal(await page.locator('#'+id).getAttribute('aria-pressed'),'true');
    const rings=await page.evaluate(()=>{
      const {visible,children}=window.battleScene.planetRings;
      return {visible,opacities:children.map(band=>band.material.opacity)};
    });
    assert.deepEqual(rings,{visible:false,opacities:[.5]},name+' keeps the planet ring disk hidden');
  }
  assert.equal(await page.evaluate(()=>window.battleScene.cinemaShuttlePoses.length),4);
  await page.evaluate(()=>window.battleScene.takeCinemaCamera(null));
  const header=page.locator('#cinema-tactical-title'),panel=page.locator('#cinema-tactical'),map=page.locator('#cinema-tactical-map');
  const original=await panel.boundingBox(),start=await header.boundingBox(),orbit=await page.evaluate(()=>({...window.battleScene.orbit}));
  await page.mouse.move(start.x+35,start.y+start.height/2);await page.mouse.down();await page.mouse.move(start.x+185,start.y+start.height/2+10,{steps:12});await page.mouse.up();
  const moved=await panel.boundingBox();assert(Math.abs(moved.x-original.x-150)<1,'dragging follows screen pixels despite bridge scaling');assert(Math.abs(moved.y-original.y-10)<1);
  assert.deepEqual(await page.evaluate(()=>({...window.battleScene.orbit})),orbit,'header dragging does not orbit the main camera');
  const yaw=await page.evaluate(()=>window.lastTacticalControls.yaw),m=await map.boundingBox();
  await page.mouse.move(m.x+m.width/2,m.y+m.height/2);await page.mouse.down();await page.mouse.move(m.x+m.width/2+30,m.y+m.height/2+15,{steps:5});await page.mouse.up();
  await page.waitForTimeout(150);assert.notEqual(await page.evaluate(()=>window.lastTacticalControls.yaw),yaw,'map dragging still orbits');assert.deepEqual(await panel.boundingBox(),moved,'map orbit cannot move the panel');
  await header.focus();await page.keyboard.press('Enter');assert(await page.locator('#cinema-tactical-body').isHidden());
  await page.keyboard.press('Enter');assert(await page.locator('#cinema-tactical-body').isVisible());
  const beforeKey=await panel.boundingBox();await page.keyboard.press('ArrowRight');const afterKey=await panel.boundingBox();assert(afterKey.x>beforeKey.x,'focused header supports keyboard movement');
  const operator=page.locator('#cinema-camera-controls'),operatorHeader=page.locator('#cinema-camera-title');
  const operatorBefore=await operator.boundingBox(),operatorHandle=await operatorHeader.boundingBox(),tacticalBefore=await panel.boundingBox();
  await page.mouse.move(operatorHandle.x+30,operatorHandle.y+operatorHandle.height/2);await page.mouse.down();
  await page.mouse.move(operatorHandle.x-90,operatorHandle.y+operatorHandle.height/2+10,{steps:10});await page.mouse.up();
  const operatorMoved=await operator.boundingBox();
  assert(Math.abs(operatorMoved.x-operatorBefore.x+120)<1&&Math.abs(operatorMoved.y-operatorBefore.y-10)<1,'Camera Operator header follows drag pixels');
  assert.deepEqual(await panel.boundingBox(),tacticalBefore,'each panel moves independently');
  await operatorHeader.focus();await page.keyboard.press('ArrowLeft');assert((await operator.boundingBox()).x<operatorMoved.x);
  await page.keyboard.press('Enter');assert(await page.locator('#cinema-camera-body').isHidden());
  await page.keyboard.press('Enter');assert(await page.locator('#cinema-camera-body').isVisible());
  const slider=page.locator('#camera-shuttle-speed-b'),sliderBox=await slider.boundingBox(),beforeSlider=await operator.boundingBox();
  await page.mouse.click(sliderBox.x+sliderBox.width*.25,sliderBox.y+sliderBox.height/2);
  assert.deepEqual(await operator.boundingBox(),beforeSlider,'speed controls do not drag the operator panel');
  const h=await header.boundingBox();await page.mouse.move(h.x+30,h.y+h.height/2);await page.mouse.down();await page.mouse.move(1435,990,{steps:15});await page.mouse.up();
  await page.waitForTimeout(150);await assertBounded();
  await page.setViewportSize({width:1280,height:720});await page.waitForTimeout(400);await assertBounded();
  const sequences=await page.evaluate(()=>{
    const scene=window.battleScene,sim=window.battle;
    Object.assign(sim.player,{x:0,y:0,z:150,heading:0,pitch:0,bank:0,turnRate:0});
    Object.assign(sim.enemy,{x:250,y:60,z:-1500,heading:170,pitch:0,bank:0,turnRate:0});
    sim.time=60;
    scene.cinemaTracking=null;scene.update(0,true);
    sim.running=true;
    scene.cinemaOpened=true;scene.cinemaLiveCue=null;scene.takeCinemaCamera(null);
    const frame=time=>{sim.time=time;scene.update(.05);return scene.cinemaDirector.active;};
    frame(60);
    scene.event({type:'impact',ship:'Enterprise',weapon:'phaser',hullDamage:17,amount:17,shieldDepleted:true});
    const heavy=[frame(60.1),frame(61),frame(62.6)];
    const smoke=scene.effects.some(effect=>effect.kind==='cinema-smoke');
    frame(70);
    sim.enemy.hull=22;
    scene.event({type:'impact',ship:'Yorktown',weapon:'torpedo',hullDamage:20,amount:20,shieldDepleted:true});
    const critical=[frame(70.1),frame(73.4),frame(74.2)];
    frame(80);
    scene.event({type:'warp',from:{x:0,y:0,z:150},to:{x:0,y:0,z:-850},direction:{x:0,y:0,z:-1}});
    const arrival=[frame(80.1)];
    const rings=scene.planetRings.visible;
    arrival.push(frame(84),frame(87.3));
    sim.running=false;
    return {heavy,critical,arrival,rings,smoke};
  });
  assert.deepEqual(sequences.heavy,[2,1,0]);
  assert.equal(sequences.critical[0],2);assert.equal(sequences.critical.at(-1),6);
  assert.deepEqual(sequences.arrival,[0,2,1]);assert(!sequences.rings&&sequences.smoke);
  await page.screenshot({path:'exports/cinema-panels-draggable.png'});assert.deepEqual(errors,[]);console.log('Both Cinema panels: independent header dragging, keyboard movement, controls, collapse, and resize bounds passed.');
  async function assertBounded(){for(const locator of [panel,operator]){const p=await locator.boundingBox(),s=await page.locator('#battle-screen').boundingBox();assert(p.x>=s.x-1&&p.y>=s.y-1&&p.x+p.width<=s.x+s.width+1&&p.y+p.height<=s.y+s.height+1,'panel stays within the viewscreen');}}
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
