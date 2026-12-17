const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,'C:/Users/David Granholm/.codex/games/elf-adventure']}));const {createServer}=require('./server.cjs');
(async()=>{const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;try{
browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1200,height:850}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'commit'});await page.waitForFunction(()=>window.AlpineFlight?.ready,null,{timeout:120000});
const point=await page.evaluate(()=>{
  const a=AlpineFlight;
  let welcomeFlash=false;
  for(let i=0;i<20;i++){
    a.aircraft.updateLights(.1);
    welcomeFlash ||= a.aircraft.strobes.every(s=>s.glow.visible);
  }
  if(a.state.mode!=='ready'||!welcomeFlash)throw Error('The aircraft must flash its strobes on the welcome screen');
  a.start();a.model.update=()=>{};a.scenery.set('night');
  for(const id of ['runway-lights-switch','landing-lights-switch','strobe-lights-switch'])if(document.getElementById(id).getAttribute('aria-pressed')!=='false')throw Error('Light switch must default off');
  if(a.aircraft.landingLightRig.visible||a.aircraft.strobes.some(s=>s.glow.visible))throw Error('Switches did not turn lamps off');
  const runway=document.getElementById('runway-lights-switch'),landing=document.getElementById('landing-lights-switch');
  if(runway.getBoundingClientRect().right>=landing.getBoundingClientRect().left)throw Error('Runway switch must sit to the left of landing');
  for(const livery of ['classic','jet','silver-red']){
    document.querySelector('[data-aircraft="'+livery+'"]').click();
    if(a.aircraft.landingLightRig?.visible)throw Error('Switch preference not retained');
    if(!a.aircraft.landingLightRig||[runway,landing].some(button=>button.disabled))throw Error('Landing lights must be available for all aircraft');
  }
  a.toggleCamera();a.toggleCamera();a.scene.updateMatrixWorld(true);a.camera.updateMatrixWorld(true);
  return [1124,1302].map(x=>{
    const v=a.dashboard.face.position.clone();
    v.set((x/1600)*1.4-.70,(1-335/720)*.68+.20,a.dashboard.face.position.z);
    a.dashboard.group.localToWorld(v);v.project(a.camera);
    return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2};
  });
});
await page.mouse.click(point[0].x,point[0].y);
assert(await page.evaluate(()=>{
  const aircraft=AlpineFlight.aircraft;
  return !aircraft.landingLightRig.visible&&aircraft.landingLights.every(lamp=>lamp.glow.visible);
}),'physical runway switch lights the lamps without beams');
await page.mouse.click(point[1].x,point[1].y);
assert(await page.evaluate(()=>AlpineFlight.aircraft.landingLightRig.visible),'physical landing switch enables beams');
await page.evaluate(()=>{
  const aircraft=AlpineFlight.aircraft;
  document.getElementById('landing-lights-switch').click();
  if(aircraft.landingLightRig.visible||!aircraft.landingLights.every(lamp=>lamp.glow.visible))throw Error('Runway switch must keep the lamps lit independently');
  document.getElementById('runway-lights-switch').click();
  if(aircraft.landingLights.some(lamp=>lamp.glow.visible))throw Error('Lamps should be off when both switches are off');
});
await page.evaluate(()=>{document.getElementById('strobe-lights-switch').click();AlpineFlight.aircraft.updateLights(.01);if(!AlpineFlight.aircraft.strobes.every(s=>s.glow.visible))throw Error('Strobe switch did not enable flashes');});
if(process.argv.includes('--screenshots')){const data=await page.evaluate(()=>{AlpineFlight.renderer.render(AlpineFlight.scene,AlpineFlight.camera);return AlpineFlight.renderer.domElement.toDataURL();});fs.writeFileSync('light-switches-review.png',Buffer.from(data.split(',')[1],'base64'));}
await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{AlpineFlight.toggleCamera();});assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);console.log('Panel switches, physical cockpit clicking, persistence across aircraft, strobe control and mobile layout passed.');
}finally{await browser?.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});

