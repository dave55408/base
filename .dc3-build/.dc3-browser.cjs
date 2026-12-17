const {chromium}=require('playwright'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
(async()=>{
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
const page=await browser.newPage({viewport:{width:820,height:570}});
const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
page.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,800));if(m.text().includes('THREE'))errors.push(m.text());}});
await page.addInitScript(()=>{
  const scheduled=[];
  window.requestAnimationFrame=callback=>scheduled.push(callback);
  window.stepFrame=(delta=16)=>{const next=scheduled.splice(0);window.testClock=Math.max(performance.now(),(window.testClock??0)+delta);next.forEach(cb=>cb(window.testClock));};
});
await page.goto(pathToFileURL('C:/Users/David Granholm/.codex/games/flight-simulator/index.html').href,{waitUntil:'domcontentloaded',timeout:30000});
await page.waitForFunction(()=>!!window.AlpineFlight,null,{polling:200,timeout:45000});
console.log('Initialized');
const dc3Icon=page.locator('[data-aircraft=dc3] svg');
assert.deepEqual(await dc3Icon.evaluate(svg=>{
  return [svg.getAttribute('viewBox'),svg.querySelectorAll('path').length,getComputedStyle(svg).width];
}),['0 0 64 48',3,'30px']);
const preferencesAndPapi=await page.evaluate(()=>{
  const row=AlpineFlight.world.airportLighting.papis.find(p=>p.airport.id==='cloudrest'&&p.end===1);
  return {
    background:getComputedStyle(document.querySelector('.welcome-performance')).backgroundColor,
    x:row.boxes.map(box=>box.position.x),
    z:row.z,
  };
});
assert.equal(preferencesAndPapi.background,'rgba(255, 255, 255, 0.46)');
assert.ok(preferencesAndPapi.x.every(x=>x<-286));
assert.equal(preferencesAndPapi.x.length,4);
assert.equal(preferencesAndPapi.z,1490);
console.log('Translucent preferences and relocated four-box Cloudrest PAPI verified in the installed simulator.');
const lighting=await page.evaluate(()=>{
  const world=AlpineFlight.world;
  const layout=world.setCloudrestValleyPlus(false,null,'night');
  const group=layout.getObjectByName('Cloudline Market lights');
  const lamp=group.getObjectByName('Cloudline Market entrance floodlight');
  const pavement=layout.getObjectByName('Cloudline Market parking lot');
  const market=group.parent, ground=pavement.position.y-market.position.y;
  const sample=lamp.position.clone().set(4,ground,22).sub(lamp.position);
  const axis=lamp.target.position.clone().sub(lamp.position).normalize();
  const alignment=sample.clone().normalize().dot(axis);
  const outer=Math.cos(lamp.angle),inner=Math.cos(lamp.angle*(1-lamp.penumbra));
  const u=Math.max(0,Math.min(1,(alignment-outer)/(inner-outer)));
  const night=group.visible;
  world.setCloudrestValleyPlus(false,null,'original');
  return {night,day:group.visible,falloff:u*u*(3-2*u),reachesLot:sample.length()<lamp.distance,target:lamp.target.position.z};
});
assert.equal(lighting.night,true);
assert.equal(lighting.day,false);
assert.ok(lighting.reachesLot&&lighting.falloff>.1&&lighting.falloff<.8&&lighting.target>14);
console.log('Cloudline Market light reaches the parking stalls with soft falloff and switches off by day.');
await page.evaluate(()=>{
  const game=AlpineFlight;
  game.renderer.shadowMap.enabled=false; game.renderer.render=()=>{};
  game.renderer.setPixelRatio(.5);
  for(let i=0;i<3;i++)stepFrame();
  window.redCessnaMetal=game.aircraft.group.getObjectByName('Tapered fuselage').material.map;
  document.getElementById('start').click();
  document.querySelector('[data-aircraft=dc3]').click();
  game.snapCamera();
  stepFrame();
});
console.log('Selected');
const addedDetails=await page.evaluate(()=>{
  const {aircraft}=AlpineFlight,group=aircraft.group;
  const lamp=aircraft.landingLights.find(({light})=>light.name==='Nose landing light');
  aircraft.setLandingLights(true);
  const landing=aircraft.landingLightRig.visible&&lamp.glow.visible;
  aircraft.setLandingLights(false);
  return {landing,lamps:aircraft.landingLights.length,rings:['Left','Right'].every(side=>
    group.getObjectByName(side+' blue cowl ring').material.color.getHex()===0x122b4b)};
});
assert.deepEqual(addedDetails,{landing:true,lamps:3,rings:true});
console.log('Nose lamp and matching blue cowl rings verified in the installed simulator.');
await page.waitForFunction(()=>window.redCessnaMetal?.image,null,{polling:100,timeout:20000});
const changes=await page.evaluate(()=>{
  const group=AlpineFlight.aircraft.group,skin=group.userData.cockpitShell;
  const door=group.getObjectByName('Forward crew door seam');
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <clipping_planes_fragment>\n#include <map_fragment>'}; skin.onBeforeCompile(shader);
  door.geometry.computeBoundingBox();
  return {
    satin:skin.map===null&&skin.bumpMap===null&&skin.roughness===.43,
    environment:!!skin.envMap,
    stripes:shader.uniforms.dc3CheatlineColor.value.getHex()===0x122b4b&&shader.fragmentShader.includes('paintBand(stripeHeight+.153'),
    windows:group.getObjectsByProperty('name','Cockpit windshield').length,
    doorWidth:door.geometry.boundingBox.max.z-door.geometry.boundingBox.min.z,
    doorHeight:door.geometry.boundingBox.max.y-door.geometry.boundingBox.min.y,
  };
});
assert.equal(changes.satin,true);
assert.equal(changes.environment,true);
assert.equal(changes.stripes,true);
assert.equal(changes.windows,6);
assert.ok(changes.doorWidth<.60&&changes.doorHeight<.91);
console.log('Smooth DC-3 finish, original Cessna texture, navy trim, six window panes, and arched door verified.');
assert.deepEqual(await page.evaluate(()=>[AlpineFlight.state.airframe,AlpineFlight.aircraft.propellers.length,AlpineFlight.state.mass,AlpineFlight.state.pitch>0,document.getElementById('aircraft-floats').disabled]),['dc3',2,25200*.45359237,true,false]);

await page.evaluate(()=>document.getElementById('aircraft-floats').click());
assert.deepEqual(await page.evaluate(()=>{
  const {model,aircraft}=AlpineFlight;
  return [model.floatplane,aircraft.floatGear.group.visible,aircraft.wheelGear.every(part=>!part.visible)];
}),[true,true,true]);
await page.keyboard.press('Numpad4');
assert.deepEqual(await page.evaluate(()=>{
  const {state,aircraft}=AlpineFlight;
  return [state.airframe,state.waterLevel!==null,state.floatGearPosition,aircraft.floatGear.wheels.every(({pivot})=>!pivot.visible)];
}),['dc3',true,1,true]);
await page.evaluate(()=>document.getElementById('aircraft-floats').click());
assert.deepEqual(await page.evaluate(()=>[AlpineFlight.model.floatplane,AlpineFlight.state.waterLevel,AlpineFlight.aircraft.wheelGear.every(part=>part.visible)]),[false,null,true]);
console.log('DC-3 Floats control and lake dock spawn passed.');

await page.evaluate(()=>{AlpineFlight.toggleCamera();AlpineFlight.toggleCamera();stepFrame();});
assert.equal(await page.evaluate(()=>document.body.classList.contains('cockpit-view')),true);

await page.evaluate(()=>{
  const game=AlpineFlight;
  game.model.setState({onGround:false,y:360,speed:70,throttle:.45,pitch:.06,alpha:.055,phase:'airborne',airborneTime:10});
  game.aircraft.updateGear(0,false,300,0,10,100);
  game.aircraft.toggleGear(false,300,0,10,100);
  game.aircraft.updateGear(4,false,300,0,10,100);
});
assert.equal(await page.evaluate(()=>AlpineFlight.aircraft.gearPosition),1);
await page.evaluate(()=>document.querySelector('[data-aircraft=classic]').click());
assert.equal(await page.evaluate(()=>AlpineFlight.state.airframe),'cessna');
await page.setViewportSize({width:390,height:740});
await page.locator('#mobile-aircraft-settings [data-aircraft=dc3]').waitFor({state:'attached'});
await page.locator('#mobile-settings-button').evaluate(button=>button.click());
const mobileIcon=page.locator('#mobile-settings[open] [data-aircraft=dc3] svg');
assert.equal(await mobileIcon.evaluate(svg=>getComputedStyle(svg).width),'22px');
console.log('Top-down DC-3 icon verified in desktop and mobile aircraft pickers.');
assert.deepEqual(errors,[]);
console.log('DC-3 browser picker, cockpit, gear and Cessna switch passed.');
}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});







