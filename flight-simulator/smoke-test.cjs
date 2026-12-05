const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,path.resolve(__dirname,'../elf-adventure')]}));
const {createServer}=require('./server.cjs');
(async()=>{
  const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
  const origin='http://127.0.0.1:'+server.address().port;
  try{
    browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],external=[];
    await page.addInitScript(()=>{const Native=window.Audio;window.testAudio=[];window.Audio=function(src){const audio=new Native(src);audio.testPlayCount=0;audio.addEventListener('play',()=>audio.testPlayCount++);testAudio.push(audio);return audio;};window.Audio.prototype=Native.prototype;});
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    const fileRoot=pathToFileURL(__dirname+path.sep).href;
    await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith(origin+'/')||url.startsWith(fileRoot))return route.continue();external.push(url);return route.abort();});
    await page.goto(process.argv.includes('--file')?pathToFileURL(path.join(__dirname,'index.html')).href:origin);
    await page.waitForFunction(()=>window.AlpineFlight?.ready,null,{timeout:60000});
    assert(await page.locator('#welcome').isVisible());assert(await page.locator('#loading').isHidden());
    assert(await page.evaluate(()=>AlpineFlight.aircraft.group.getObjectsByProperty('isInstancedMesh',true).length===0&&!!AlpineFlight.aircraft.group.getObjectByName('Tapered fuselage').material.map));assert.equal(await page.evaluate(()=>AlpineFlight.world.hangars.length),3);
    const original=await page.evaluate(()=>AlpineFlight.camera.position.toArray());
    await page.mouse.move(1100,280);await page.mouse.down();await page.mouse.move(1220,325,{steps:8});await page.mouse.up();
    assert(await page.evaluate(p=>AlpineFlight.camera.position.toArray().some((v,i)=>Math.abs(v-p[i])>3),original));
    await page.mouse.dblclick(1100,280);assert(await page.evaluate(p=>AlpineFlight.camera.position.toArray().every((v,i)=>Math.abs(v-p[i])<.1),original));
    await page.keyboard.press('w');assert.equal(await page.evaluate(()=>AlpineFlight.state.mode),'playing');assert(await page.locator('#welcome').isHidden());
    await page.keyboard.down('b');
    assert(await page.locator('.flight-instruments').isVisible());assert.equal(await page.locator('#six-pack').getAttribute('width'),'1920');
    const controlBounds=await page.locator('.flight-controls').boundingBox();assert(Math.abs(controlBounds.x+controlBounds.width/2-720)<1);
    await page.locator('#baro-up').click();assert.equal(await page.evaluate(()=>AlpineFlight.instruments.baro),29.93);await page.locator('#baro-knob').click();await page.locator('#baro-knob').blur();
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'true');
    await page.waitForFunction(()=>testAudio.some(a=>a.src.endsWith('car-engine-muffled.wav')&&!a.paused&&a.currentTime>.1));
    const rate=await page.evaluate(()=>testAudio[0].playbackRate);await page.locator('#power').fill('80');await page.waitForFunction(r=>testAudio[0].playbackRate>r+.3,rate);await page.locator('#power').fill('15');
    assert(await page.evaluate(()=>testAudio[0].loop&&!testAudio[0].preservesPitch));
    await page.keyboard.down('ArrowRight');await page.waitForFunction(()=>AlpineFlight.state.aileron>.08);
    assert(await page.evaluate(()=>{const a=AlpineFlight.aircraft;return a.ailerons.find(g=>g.userData.side>0).rotation.x<0&&a.ailerons.find(g=>g.userData.side<0).rotation.x>0;}));await page.keyboard.up('ArrowRight');
    await page.keyboard.down('ArrowLeft');await page.waitForFunction(()=>AlpineFlight.state.aileron<-.08);await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('ArrowDown');await page.waitForFunction(()=>AlpineFlight.state.elevator>.08);assert(await page.evaluate(()=>AlpineFlight.aircraft.elevators.every(g=>g.rotation.x<0)));await page.keyboard.up('ArrowDown');
    await page.keyboard.down('ArrowUp');await page.waitForFunction(()=>AlpineFlight.state.elevator<-.08);await page.keyboard.up('ArrowUp');
    await page.keyboard.down('e');await page.waitForFunction(()=>AlpineFlight.state.rudder<-.08);await page.keyboard.up('e');
    await page.keyboard.down('r');await page.waitForFunction(()=>AlpineFlight.state.rudder>.08);assert(await page.evaluate(()=>AlpineFlight.aircraft.rudder.quaternion.y>0));
    await page.keyboard.down('e');await page.waitForFunction(()=>Math.abs(AlpineFlight.state.rudder)<.01);await page.keyboard.up('e');await page.keyboard.up('r');
    await page.keyboard.press('x');
    await page.waitForFunction(()=>Math.abs(AlpineFlight.state.rudder)<.01&&Math.abs(AlpineFlight.state.aileron)<.01&&Math.abs(AlpineFlight.state.elevator)<.01);
    await page.keyboard.down('ArrowRight');await page.waitForFunction(()=>AlpineFlight.state.aileron>.1);await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(300);const heldAileron=await page.evaluate(()=>AlpineFlight.state.aileron);await page.waitForTimeout(400);assert(await page.evaluate(v=>AlpineFlight.state.aileron>=v-.001,heldAileron));
    await page.keyboard.down('ArrowLeft');await page.keyboard.down('ArrowRight');await page.waitForFunction(()=>Math.abs(AlpineFlight.state.aileron)<.005);await page.keyboard.up('ArrowLeft');await page.keyboard.up('ArrowRight');
    await page.keyboard.press('x');
    await page.keyboard.down(']');await page.waitForFunction(()=>AlpineFlight.state.elevatorTrim>.01);await page.keyboard.up(']');
    for(const angle of [-15,-30,-40]){await page.keyboard.press('g');assert.equal(await page.evaluate(()=>AlpineFlight.state.flapSetting),angle);}
    await page.waitForFunction(()=>AlpineFlight.aircraft.flaps.every(g=>g.rotation.x>.6));await page.keyboard.press('g');assert.equal(await page.evaluate(()=>AlpineFlight.state.flapSetting),-40);
    await page.keyboard.press('t');assert.equal(await page.evaluate(()=>AlpineFlight.state.flapSetting),-30);
    await page.keyboard.press('g');
    await page.locator('#flaps').click();assert.equal(await page.evaluate(()=>AlpineFlight.state.flapSetting),0);
    await page.keyboard.up('b');await page.keyboard.press('Shift+r');
    await page.evaluate(()=>{
      const m=AlpineFlight.model,C=AlpineFlight.parameters,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
      for(let i=0;i<5000&&m.state.onGround&&m.state.mode==='playing';i++)m.update(.01,{power:1,pitch:m.state.speed>24?1:0});
      for(let i=0;i<4500&&m.state.mode==='playing';i++){const s=m.state,t=AlpineFlight.trim(Math.max(25,s.speed),{altitude:s.y,flaps:s.flaps});m.update(.01,{pitch:clamp((t.elevatorTrim-s.elevatorTrim)/C.elevatorLimit+(t.pitch+.06-s.pitch)*2-s.q*.8,-1,1),steer:clamp(s.bank*1.8-s.p*.4,-1,1),rudder:clamp(s.beta*2-s.r*.6+t.rudderInput,-1,1)});}
    });
    assert.equal(await page.evaluate(()=>AlpineFlight.state.mode),'playing');assert.equal(await page.evaluate(()=>AlpineFlight.state.onGround),false);assert((await page.evaluate(()=>AlpineFlight.state.y))>90);
    await page.mouse.move(1100,420);await page.mouse.down();await page.mouse.move(1100,150,{steps:10});await page.mouse.up();assert(await page.evaluate(()=>AlpineFlight.camera.position.y<AlpineFlight.state.y));await page.mouse.dblclick(1100,280);
    if(process.argv.includes('--screenshots'))await page.screenshot({path:path.join(__dirname,'preview-valley.png')});
    await page.keyboard.press('p');const before=await page.evaluate(()=>[AlpineFlight.state.x,AlpineFlight.state.y,AlpineFlight.state.z]);await page.waitForTimeout(100);assert.deepEqual(await page.evaluate(()=>[AlpineFlight.state.x,AlpineFlight.state.y,AlpineFlight.state.z]),before);await page.locator('#dialog-primary').click();
    await page.keyboard.press('c');assert.equal(await page.evaluate(()=>AlpineFlight.aircraft.group.visible),false);await page.keyboard.press('c');
    assert.equal(await page.locator('#camera').textContent(),'COCKPIT CAM');
    assert(await page.evaluate(()=>AlpineFlight.dashboard.group.visible&&AlpineFlight.dashboard.yokes.length===2&&AlpineFlight.camera.fov===74));
    assert(await page.evaluate(()=>{const a=AlpineFlight,local=a.aircraft.group.worldToLocal(a.camera.position.clone());return a.aircraft.group.visible&&local.distanceTo(new local.constructor(...a.aircraft.bodyPoint([-.23,1.105,-.45])))<.01&&a.camera.near===.04&&a.aircraft.group.userData.cockpitGlass.every(m=>m.transparent&&m.opacity===.14);}));
    await page.keyboard.press('c');assert.equal(await page.locator('#camera').textContent(),'CHASE CAM');assert(await page.evaluate(()=>AlpineFlight.aircraft.group.userData.cockpitGlass.every(m=>!m.transparent&&m.opacity===1)));
    const guide=await page.locator('#guide').getAttribute('aria-pressed');await page.keyboard.press('h');assert.notEqual(await page.locator('#guide').getAttribute('aria-pressed'),guide);
    const destination=await page.locator('#destination').textContent();await page.keyboard.press('n');await page.waitForFunction(text=>document.getElementById('destination').textContent!==text,destination);
    await page.evaluate(()=>{const a=AlpineFlight,b=a.world.bridge,t=a.trim(36,{altitude:25,height:20});a.model.setState({...t,x:b.x+60,z:b.z+35,y:25,pitch:t.pitch,alpha:t.alpha,aileron:0,rudder:0,paused:false,onGround:false});a.snapCamera();});
    await page.waitForFunction(()=>AlpineFlight.state.z<AlpineFlight.world.bridge.z-35||AlpineFlight.state.mode==='crashed');assert.equal(await page.evaluate(()=>AlpineFlight.state.mode),'playing');
    for(const airport of [{x:-300,z:550,elevation:20,length:1100,id:'cloudrest'},{x:1450,z:-3900,elevation:28,length:900,id:'ridgeview'}]){
      await page.evaluate(a=>{const m=AlpineFlight.model,t=AlpineFlight.trim(29,{flaps:-30,altitude:a.elevation+4,height:2});m.setState({...t,x:a.x,z:a.z-300,y:a.elevation+4,heading:Math.PI,pitch:t.pitch-.06,alpha:t.alpha,flaps:-30,flapSetting:-30,onGround:false,mode:'playing',aileron:0,rudder:0});for(let i=0;i<2500&&!m.state.onGround&&m.state.mode==='playing';i++)m.update(.02);},airport);
      assert.equal(await page.evaluate(()=>AlpineFlight.state.landingAirport),airport.id);assert.equal(await page.evaluate(()=>AlpineFlight.state.mode),'playing');assert(await page.locator('#dialog').isHidden());
      await page.keyboard.down('b');await page.evaluate(()=>{const m=AlpineFlight.model;for(let i=0;i<1500&&m.state.groundSpeed>=.2;i++)m.update(.02,{brake:true});});assert(await page.evaluate(()=>AlpineFlight.state.groundSpeed<.2));await page.keyboard.up('b');
      await page.evaluate(()=>{AlpineFlight.state.throttle=.25;});const oldHeading=await page.evaluate(()=>AlpineFlight.state.heading);await page.keyboard.down('ArrowRight');await page.waitForFunction(h=>Math.abs(Math.atan2(Math.sin(AlpineFlight.state.heading-h),Math.cos(AlpineFlight.state.heading-h)))>.1,oldHeading);await page.keyboard.up('ArrowRight');
      await page.keyboard.press('x');
      await page.evaluate(a=>{const m=AlpineFlight.model;m.setState({x:a.x,z:a.z+a.length/2-100,y:a.elevation+2.3,heading:0,pitch:0,bank:0,speed:0,throttle:0,onGround:true,flaps:0,flapSetting:0,elevatorTrim:0,elevator:0,aileron:0,rudder:0});for(let i=0;i<5000&&m.state.onGround&&m.state.mode==='playing';i++)m.update(.01,{power:1,pitch:m.state.speed>24?1:0});},airport);
      assert.equal(await page.evaluate(()=>AlpineFlight.state.onGround),false);
    }
    await page.evaluate(()=>AlpineFlight.model.crash('Crash audio test'));await page.waitForFunction(()=>testAudio.some(a=>a.src.endsWith('explosion.mp3')&&a.testPlayCount===1));await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>testAudio[1].testPlayCount),1);
    await page.keyboard.press('Shift+r');await page.locator('#sound').click();assert(await page.evaluate(()=>testAudio.every(a=>a.paused)));
    await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);assert.equal(await page.locator('body').evaluate(el=>el.scrollWidth>innerWidth),false);assert(await page.locator('.touch-controls').isVisible());
    const rudder=await page.locator('[data-control= rudderRight]'.replace('= ','=')).boundingBox();await page.mouse.move(rudder.x+rudder.width/2,rudder.y+rudder.height/2);await page.mouse.down();await page.waitForFunction(()=>AlpineFlight.state.rudder>.06);await page.mouse.up();
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log('Passed: 6-DOF takeoff/trim, animated controls, E/R rudder, 40-degree flaps, textured metal without 3D rivets, camera orbit, both airports, taxi/brakes, engine/crash audio, mobile controls and local assets.');
  }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
