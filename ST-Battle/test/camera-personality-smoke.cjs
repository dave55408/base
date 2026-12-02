const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(require.resolve('playwright',{paths:[path.resolve(__dirname,'../../elf-adventure')]})),server=require('../server.cjs');
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>!!window.battleScene);
  await page.click('#quick-battle');await page.evaluate(()=>window.battle.running=false);
  for(const [i,mode] of ['chase','forward','tactical','cinematic'].entries()){
    await page.keyboard.press(String(i+1));await page.waitForFunction(expected=>window.battleScene.mode===expected,mode);
  }
  await page.locator('#cinema-camera-controls').waitFor({state:'visible'});
  assert.equal(await page.inputValue('#camera-shuttle-speed'),'200','Camera A capacity defaults to maximum');
  assert.equal(await page.textContent('#camera-shuttle-speed-limit'),'200% / LIMIT 12000 M/S');
  assert.equal(await page.locator('.camera-operator-group').count(),3,'each camera has its own visible control group');
  for(const key of ['a','b','c']){
    const slider=await page.locator('#camera-personality-'+key).boundingBox(),auto=await page.locator('#camera-personality-'+key+'-auto').boundingBox();
    assert(auto.x>=slider.x+slider.width&&Math.abs(auto.y+auto.height/2-slider.y-slider.height/2)<1,'Auto sits immediately to the right of its slider');
  }
  const automaticColor=await page.locator('#cinema-take-auto').evaluate(el=>getComputedStyle(el).backgroundColor);
  await page.click('#cinema-take-b');await page.waitForFunction(()=>document.getElementById('cinema-take-auto').getAttribute('aria-pressed')==='false');
  await page.waitForTimeout(200); // Allow the button's background transition to finish.
  assert.notEqual(await page.locator('#cinema-take-auto').evaluate(el=>getComputedStyle(el).backgroundColor),automaticColor);
  await page.click('#cinema-take-auto');await page.waitForFunction(()=>document.getElementById('cinema-take-auto').getAttribute('aria-pressed')==='true');
  for(const [index,key] of ['a','b','c'].entries()){
    const slider=page.locator('#camera-personality-'+key);assert.equal(await slider.count(),1);
    await slider.evaluate((input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));},String(20+index*30));
    assert.equal(await page.textContent('#camera-personality-'+key+'-mode'),index===0?'ALWAYS CAUTIOUS':'MANUAL');
  }
  const manual=await page.evaluate(()=>window.battleScene.cinemaPersonalities.map(p=>({value:p.value,automatic:p.automatic})));
  assert.deepEqual(manual,[{value:0,automatic:false},{value:.5,automatic:false},{value:.8,automatic:false}]);
  assert(await page.locator('#camera-personality-a').isDisabled());assert(await page.locator('#camera-personality-a-auto').isDisabled());
  assert.equal(await page.evaluate(()=>window.battleScene.cinemaPersonalities[0].value),0,'A remains cautious');
  const result=await page.evaluate(()=>{
    const s=window.battleScene,anchor=s.cinemaTracking.position.clone();
    for(let i=0;i<1800;i++)s.updateCinemaPersonalities(.1);
    const values=s.cinemaPersonalities.map(p=>p.value);
    for(let i=0;i<200;i++)s.cinemaCamera(new s.T.Vector3(),new s.T.Vector3(),.1);
    return {values,positionDelta:s.cinemaTracking.position.distanceTo(anchor),speed:s.cinemaTracking.velocity.length()};
  });
  assert.equal(result.values[0],0);assert.equal(result.values[1],.5);assert.equal(result.values[2],.8);
  assert(result.positionDelta>0,'A may reposition for the pair');assert(result.speed>=0);
  await page.waitForFunction(()=>Math.abs(Number(document.getElementById('camera-personality-a').value)-Math.round(window.battleScene.cinemaPersonalities[0].value*100))<1);
  await page.keyboard.press('5');assert.equal(await page.getAttribute('#toggle-ship-panels','aria-pressed'),'false');
  await page.keyboard.press('5');assert.equal(await page.getAttribute('#toggle-ship-panels','aria-pressed'),'true');
  const grid=await page.getAttribute('#spatial-guides','aria-pressed');await page.keyboard.press('6');assert.notEqual(await page.getAttribute('#spatial-guides','aria-pressed'),grid);
  // Freeze a known two-ship encounter and examine Camera A's actual projection.
  await page.evaluate(()=>{
    const s=window.battleScene;s.cinemaPersonalities.forEach(p=>p.automatic=false);s.cinemaPersonalities[0].value=1;
    const a=s.ships.Enterprise.position.clone(),b=s.ships.Yorktown.position.clone(),mid=a.clone().lerp(b,.5);
    s.cinemaTracking.position.copy(mid).add(new s.T.Vector3(0,200,Math.max(1800,a.distanceTo(b))));s.cinemaFixedPosition=s.cinemaTracking.position.clone();
    s.cinemaTracking.gaze.copy(mid).sub(s.cinemaTracking.position).normalize();s.cinemaTracking.panRotation=null;s.cinemaTracking.framingCenter=mid.clone();s.takeCinemaCamera(0);
  });
  for(const expanded of [false,true]){
    if(expanded){await page.keyboard.press('5');await page.waitForTimeout(350);}
    const bounds=await page.evaluate(()=>{
      const s=window.battleScene;
      for(let i=0;i<250;i++)s.cinemaCamera(new s.T.Vector3(),new s.T.Vector3(),.1);
      s.update(0,true);
      return Object.values(s.ships).flatMap(ship=>s.cinemaSubjectBounds.get(ship).map(corner=>ship.localToWorld(corner.clone()).project(s.camera).toArray()));
    });
    assert(bounds.every(p=>Math.abs(p[0])<=.82&&Math.abs(p[1])<=.82&&p[2]>-1&&p[2]<1),'A keeps both full hulls in the middle 80 percent of the current window');
  }
  await page.keyboard.press('1');
  const lower=await page.evaluate(()=>{
    const screen=document.getElementById('battle-screen').getBoundingClientRect();
    return ['.ship-caption','.visual-telemetry'].map(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return screen.bottom-r.bottom;});
  });assert(lower.every(gap=>gap>=0&&gap<80),'ship caption and attitude readouts remain above the bottom toolbar');
  await page.keyboard.press('3');
  const tactical=await page.evaluate(()=>{const s=window.battleScene;s.showCinemaCameraShuttles=true;s.update(0,true);return {markers:[s.tacticalShuttle,s.tacticalSecondShuttle,s.tacticalThirdShuttle].map(marker=>marker?.visible),models:(s.cinemaCameraModels||[]).some(model=>model.visible),poses:s.cinemaShuttlePoses.length};});
  assert.deepEqual(tactical.markers,[false,false,false]);assert.equal(tactical.models,false);assert.equal(tactical.poses,3,'Cinema retains all three camera poses');
  await page.keyboard.press('4');
  await page.locator('#cinema-camera-controls').evaluate(el=>el.scrollTop=0);
  await page.screenshot({path:'exports/camera-personality-sliders.png'});
  assert.deepEqual(errors,[]);console.log('Camera personalities: per-camera manual/Auto, minute-scale drift, mobile cautious A, live sliders, and number shortcuts passed.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
