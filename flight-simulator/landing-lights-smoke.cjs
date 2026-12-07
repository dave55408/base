const assert=require('node:assert/strict'),fs=require('node:fs');
const {chromium}=require(require.resolve('playwright',{paths:[__dirname,'C:/Users/David Granholm/.codex/games/elf-adventure']}));const {createServer}=require('./server.cjs');
(async()=>{const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;try{
browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const page=await browser.newPage({viewport:{width:1100,height:760}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/THREE|shader|WebGL/i.test(m.text()))errors.push(m.text());});await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.AlpineFlight?.ready,null,{timeout:90000});
const result=await page.evaluate(()=>{
const a=AlpineFlight;a.start();a.model.update=()=>{};
const lampColor=()=>a.aircraft.landingLights[0].light.color;
const matchesTint=()=>a.aircraft.landingLights.every(({light,lens,glow})=>light.color.equals(lampColor())&&lens.material.emissive.equals(light.color)&&glow.material.color.equals(light.color));
const overcast=lampColor().getHex();
a.scenery.set('sunset');const warm=lampColor().clone();
if(!matchesTint()||warm.r<=warm.b||warm.getHex()===overcast)throw Error('Sunset should warm the lamps and beams');
a.scenery.set('original');if(lampColor().getHex()!==overcast)throw Error('Overcast should restore its landing light tint');
a.scenery.set('night');const cool=lampColor().clone();
if(!matchesTint()||cool.b<=cool.r)throw Error('Night should cool the lamps and beams');
const initial=JSON.stringify(a.state);let checks=true;
for(const livery of ['classic','jet','silver-red']){document.querySelector('[data-aircraft="'+livery+'"]').click();const rigs=a.scene.children.filter(o=>o.name.endsWith('landing light beams'));checks&&=rigs.length===1&&rigs[0]===a.aircraft.landingLightRig&&lampColor().equals(cool)&&matchesTint();}
const stable=initial===JSON.stringify(a.state);const assertDefaultOff=!a.aircraft.landingLightRig.visible;if(!assertDefaultOff)throw Error('Landing lights must start off');document.getElementById('landing-lights-switch').click();a.toggleCamera();const hidden=a.aircraft.group.visible===false&&a.aircraft.landingLightRig.visible&&a.aircraft.landingLightRig.parent===a.scene;a.toggleCamera();a.toggleCamera();
const {x,y,z}=a.state;a.camera.position.set(x+11,y+6.7,z+14);a.camera.lookAt(x,y-2.3,z-35);a.world.sky.position.copy(a.camera.position);
const render=()=>{a.renderer.render(a.scene,a.camera);return a.renderer.domElement.toDataURL();};const on=render();a.aircraft.setLandingLights(false);const off=render();a.aircraft.setLandingLights(true);
return {checks,stable,hidden,on,off};});assert(result.checks);assert(result.stable);assert(result.hidden);assert.deepEqual(errors,[]);
// Compare rendered pixels to verify illumination, beyond merely creating lamp objects.
const difference=await page.evaluate(async({on,off})=>{const read=async(src)=>{const i=new Image();i.src=src;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const ctx=c.getContext('2d');ctx.drawImage(i,0,0);return ctx.getImageData(0,0,c.width,c.height).data;};const x=await read(on),y=await read(off);let brighter=0;for(let i=0;i<x.length;i+=4)if(x[i]+x[i+1]+x[i+2]>y[i]+y[i+1]+y[i+2]+30)brighter++;return brighter;},result);assert(difference>1000,'runway receives visible landing-light illumination');
if(process.argv.includes('--screenshots'))fs.writeFileSync('cessna-landing-lights-review.png',Buffer.from(result.on.split(',')[1],'base64'));console.log('Cessna landing lights, runway illumination ('+difference+' brighter pixels), camera views and aircraft switching passed.');
}finally{await browser?.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
