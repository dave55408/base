const {chromium}=require('playwright'),path=require('node:path'),fs=require('node:fs');
(async()=>{
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
const page=await browser.newPage({viewport:{width:850,height:560}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
const entry=`<style>body{margin:0}</style><script type="module">
import * as T from '/vendor/three.module.js';
import {makeDC3Aircraft} from '/dc3-aircraft.js'; import {makeCockpitPanel} from '/cockpit-panel.js'; import {FlightModel} from '/flight.js'; import {setFloatGear,updateFloatWheels} from '/floatplane.js';
const scene=new T.Scene();scene.background=new T.Color(0xb5c9d4);
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
r.setSize(innerWidth,innerHeight);document.body.append(r.domElement);
scene.add(new T.HemisphereLight(0xfff9eb,0x80939e,2.0));
const light=new T.DirectionalLight(0xffead5,2);light.position.set(-4,8,-5);scene.add(light);
const a=makeDC3Aircraft();scene.add(a.group);
window.renderAircraftPicker=(view)=>{
  const thumbRenderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  thumbRenderer.setSize(512,384);
  thumbRenderer.setClearColor(0x000000,0);
  const background=scene.background;scene.background=null;
  const fill=new T.HemisphereLight(0xf5fbff,0xb8c5cf,1.35);scene.add(fill);
  const key=new T.DirectionalLight(0xe2eeff,1.85);key.position.set(-5,4,-7);scene.add(key);
  const c=new T.OrthographicCamera(-20,20,15,-15,.1,120);
  c.position.fromArray(view);c.lookAt(0,0,0);
  a.group.rotation.x=.13;
  thumbRenderer.render(scene,c);
  a.group.rotation.x=0;
  scene.remove(fill,key);scene.background=background;
  const scratch=document.createElement('canvas');scratch.width=512;scratch.height=384;
  const ctx=scratch.getContext('2d');ctx.drawImage(thumbRenderer.domElement,0,0);thumbRenderer.dispose();
  const {data}=ctx.getImageData(0,0,512,384);
  let minX=512,minY=384,maxX=0,maxY=0;
  for(let y=0;y<384;y++)for(let x=0;x<512;x++)if(data[(y*512+x)*4+3]>8){
    minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  }
  const width=maxX-minX+1,height=maxY-minY+1;
  const output=document.createElement('canvas');output.width=192;output.height=144;
  const scale=Math.min(178/width,132/height);
  const out=output.getContext('2d');out.imageSmoothingQuality='high';
  out.drawImage(scratch,minX,minY,width,height,(192-width*scale)/2,(144-height*scale)/2,width*scale,height*scale);
  return output.toDataURL('image/webp',.92);
};
const camera=new T.PerspectiveCamera(43,innerWidth/innerHeight,.05,150);
camera.position.set(-14,4,-18);camera.lookAt(0,.1,-4.8);r.render(scene,camera);
window.image=()=>{r.render(scene,camera);return r.domElement.toDataURL('image/png');}; window.metal=a.group.getObjectByName('Tapered fuselage').material.map;
window.renderFront=()=>{
  const c=new T.PerspectiveCamera(53,innerWidth/innerHeight,.05,100);
  a.group.rotation.x=.162;
  c.position.set(-6.4,-1.36,-15.2);c.lookAt(0,-.35,-6.9);
  r.render(scene,c);a.group.rotation.x=0;
  return r.domElement.toDataURL('image/png');
};
window.renderWindshieldPlan=()=>{
  const c=new T.OrthographicCamera(-2.6,2.6,1.714,-1.714,.1,100);
  a.group.rotation.x=.1625;
  c.up.set(0,0,-1);c.position.set(0,43,-8.52);c.lookAt(0,0,-8.52);
  r.render(scene,c);a.group.rotation.x=0;
  return r.domElement.toDataURL('image/png');
};
window.renderNoseSide=()=>{
  const c=new T.OrthographicCamera(-2.65,2.65,1.746,-1.746,.1,100);
  a.group.rotation.x=.1625;
  c.position.set(-26,1.35,-8.55);c.lookAt(0,1.15,-8.55);
  r.render(scene,c);a.group.rotation.x=0;
  return r.domElement.toDataURL('image/png');
};
window.renderDirectFront=()=>{
  const c=new T.OrthographicCamera(-2.5,2.5,1.65,-1.65,.1,100);
  a.group.rotation.x=.1625;
  c.position.set(0,4.4,-27);c.lookAt(0,1.06,-8.60);
  r.render(scene,c);a.group.rotation.x=0;
  return r.domElement.toDataURL('image/png');
};
window.renderRear=()=>{
  const c=new T.PerspectiveCamera(46,innerWidth/innerHeight,.1,100);
  a.group.rotation.x=.1625;
  c.position.set(-6.1,1.3,15.2);c.lookAt(0,.25,8.5);
  r.render(scene,c);a.group.rotation.x=0;
  return r.domElement.toDataURL('image/png');
};
window.renderTailJoin=()=>{
  const c=new T.OrthographicCamera(-1.7,1.7,1.12,-1.12,.1,100);
  a.group.rotation.x=0;
  c.position.set(-1.9,.02,19);c.lookAt(0,.55,8.67);
  r.render(scene,c);
  return r.domElement.toDataURL('image/png');
};
window.renderTailSide=()=>{
  const c=new T.OrthographicCamera(-4.45,4.45,2.932,-2.932,.1,100);
  c.position.set(-22,1.6,5.91);c.lookAt(0,1.6,5.91);
  r.render(scene,c);
  return r.domElement.toDataURL('image/png');
};
window.renderWingLight=(lit)=>{
  const c=new T.PerspectiveCamera(36,innerWidth/innerHeight,.08,100);
  a.setLandingLights(false,lit);
  c.position.set(-7.85,-2.03,-6.0);c.lookAt(-6.46,-.42,-3.49);
  r.render(scene,c);
  return r.domElement.toDataURL('image/png');
};
window.renderFloatPlane=(wheels)=>{
  setFloatGear(a,true);
  a.floatGear.waterLevel.value=-50;
  updateFloatWheels(a,wheels?0:1);
  const c=new T.PerspectiveCamera(46,innerWidth/innerHeight,.1,100);
  c.position.set(-19,-7,-21);c.lookAt(0,-1.8,-.3);
  r.render(scene,c);
  return r.domElement.toDataURL('image/png');
};
window.renderTop=()=>{
  const c=new T.OrthographicCamera(-16.5,16.5,10.87,-10.87,.1,100);
  c.up.set(0,0,-1);c.position.set(0,43,.03);c.lookAt(0,0,.03);
  a.group.rotation.x=.162;r.render(scene,c);a.group.rotation.x=0;
  return r.domElement.toDataURL('image/png');
};
window.renderTailTop=()=>{
  const c=new T.OrthographicCamera(-4.95,4.95,3.26,-3.26,.1,100);
  c.up.set(0,0,-1);c.position.set(0,35,6.8);c.lookAt(0,0,6.8);
  r.render(scene,c);
  return r.domElement.toDataURL('image/png');
};
window.side=()=>{ const c=new T.OrthographicCamera(-11.5,11.5,7.58,-7.58,.1,150);c.position.set(-30,.3,-2.4);c.lookAt(0,.3,0);a.group.rotation.x=.152;r.render(scene,c);a.group.rotation.x=0;return r.domElement.toDataURL('image/png');}; window.cockpit=()=>{
  a.group.userData.cockpitShell.userData.cabinView.value=1;
  a.group.userData.cockpitShell.side=T.DoubleSide;a.group.userData.cockpitShell.needsUpdate=true;
  for(const g of a.group.userData.cockpitGlass){g.transparent=true;g.opacity=.14;g.depthWrite=false;g.needsUpdate=true;}
  const panel=makeCockpitPanel();panel.group.position.fromArray(a.dashboardPose.position);panel.group.scale.fromArray(a.dashboardPose.scale);a.group.add(panel.group);panel.update(new FlightModel({airframe:'dc3'}).state,true);camera.fov=a.cockpitFov;camera.updateProjectionMatrix();camera.position.fromArray(a.cockpitEye);camera.lookAt(a.cockpitEye[0],a.cockpitEye[1]-(20+a.cockpitEye[2])*Math.tan(a.cockpitPitch),-20);r.render(scene,camera);
  return r.domElement.toDataURL('image/png');
};
</script>`;
await page.route('http://dc3.test/**',route=>{
 const url=new URL(route.request().url());
 if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<body>'+entry});
 if(url.pathname.endsWith('.js'))return route.fulfill({contentType:'text/javascript',path:path.resolve('.'+url.pathname)});
 return route.fulfill({status:404,body:''});
});
await page.goto('http://dc3.test/');
await page.waitForFunction(()=>typeof window.renderWindshieldPlan==='function',null,{timeout:30000});
for(const [index,view] of [[0,[-27,17,-25]],[1,[-16,22,-32]],[2,[-11,28,-32]]]){
 const thumb=await page.evaluate(view=>window.renderAircraftPicker(view),view);
 fs.writeFileSync('dc3-picker-'+index+'.webp',Buffer.from(thumb.split(',')[1],'base64'));
}
for(const [name,image] of [['dc3-model.png',await page.evaluate(()=>window.image())],['dc3-direct-front.png',await page.evaluate(()=>window.renderDirectFront())],['dc3-front.png',await page.evaluate(()=>window.renderFront())],['dc3-windshield-plan.png',await page.evaluate(()=>window.renderWindshieldPlan())],['dc3-tail-side.png',await page.evaluate(()=>window.renderTailSide())],['dc3-tail-join.png',await page.evaluate(()=>window.renderTailJoin())],['dc3-rear.png',await page.evaluate(()=>window.renderRear())],['dc3-wing-lamp-off.png',await page.evaluate(()=>window.renderWingLight(false))],['dc3-wing-lamp-on.png',await page.evaluate(()=>window.renderWingLight(true))],['dc3-top.png',await page.evaluate(()=>window.renderTop())],['dc3-nose-side.png',await page.evaluate(()=>window.renderNoseSide())],['dc3-side.png',await page.evaluate(()=>window.side())],['dc3-glazing.png',await page.evaluate(()=>window.cockpit())],['dc3-floats-wheels-down.png',await page.evaluate(()=>window.renderFloatPlane(true))],['dc3-floats-wheels-up.png',await page.evaluate(()=>window.renderFloatPlane(false))]]){
 fs.writeFileSync(name,Buffer.from(image.split(',')[1],'base64'));
}
const tailTop=await page.evaluate(()=>window.renderTailTop());
fs.writeFileSync('dc3-tail-top.png',Buffer.from(tailTop.split(',')[1],'base64'));
if(errors.length)throw new Error(errors.join('\n'));
console.log('Standalone DC-3 exterior and cockpit glazing rendered.');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
















