const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function setup(){
  const root=path.join(__dirname,'..'),document={fullscreenElement:null};
  const c={window:{},document,console,AbortController};vm.createContext(c);
  for(const file of ['vendor/three.js','engine.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),c);
  const T=c.window.AlpineThree,s=Object.create(c.window.BattleScene.prototype);
  Object.assign(s,{T,camera:new T.PerspectiveCamera(46,2,.5,65000),zoom:1.3,orbit:{x:.4,y:.2},renderer:{setSize(){}},host:{clientWidth:1200,clientHeight:600,getBoundingClientRect(){return {height:this.visibleHeight};},visibleHeight:360}});
  return {s,document};
}
test('fullscreen reveals additional space without changing apparent ship size or framing',()=>{
  const {s,document}=setup();s.resizeViewport();
  const focal=s.host.visibleHeight/(2*Math.tan(s.camera.fov*Math.PI/360));
  document.fullscreenElement={contains:host=>host===s.host};
  Object.assign(s.host,{clientWidth:1920,clientHeight:1080,visibleHeight:1080});s.resizeViewport();
  assert(Math.abs(s.host.visibleHeight/(2*Math.tan(s.camera.fov*Math.PI/360))-focal)<1e-8);
  assert(s.camera.fov>46);assert.equal(s.framingAspect,2);assert.equal(s.framingFov,46);
  assert.equal(s.zoom,1.3);assert.equal(s.orbit.x,.4);
  // Fullscreen window resizing keeps the original pixel scale too.
  Object.assign(s.host,{clientWidth:1600,clientHeight:900,visibleHeight:900});s.resizeViewport();
  assert(Math.abs(900/(2*Math.tan(s.camera.fov*Math.PI/360))-focal)<1e-8);
  document.fullscreenElement=null;Object.assign(s.host,{clientWidth:1200,clientHeight:600,visibleHeight:360});s.resizeViewport();
  assert.equal(s.camera.fov,46);assert.equal(s.camera.aspect,2);assert.equal(s.fullscreenFraming,null);
});

test('hidden console areas extend the film plane without moving or scaling existing subjects',()=>{
  const {s}=setup(),T=s.T;
  s.resizeViewport();s.camera.position.set(0,0,1000);s.camera.lookAt(0,0,0);s.camera.updateMatrixWorld();
  // Include a pre-existing composition offset such as the Chase lower anchor.
  s.camera.projectionMatrix.elements[8]=.17;s.camera.projectionMatrix.elements[9]=-.21;
  const base=s.camera.projectionMatrix.clone(),points=[new T.Vector3(-100,20,0),new T.Vector3(160,-90,100),new T.Vector3(0,0,-300)];
  const pixels=(point,w,h)=>{const p=point.clone().project(s.camera);return [(p.x+1)*w/2,(1-p.y)*h/2];};
  const before=points.map(point=>pixels(point,1200,600));
  s.panelViewFraming={width:1200,height:600};Object.assign(s.host,{clientWidth:1600,clientHeight:1000,visibleHeight:600});s.resizeViewport();
  s.camera.projectionMatrix.copy(base);s.expandPanelView();
  points.forEach((point,i)=>pixels(point,1600,1000).forEach((value,axis)=>assert(Math.abs(value-before[i][axis])<1e-8)));
  // A ray just beyond both old edges is visible on the newly exposed film.
  const ray=new T.Vector3(1.2,-1.2,0).applyMatrix4(base.clone().invert()).applyMatrix4(s.camera.matrixWorld);
  const expanded=ray.clone().project(s.camera);assert(Math.abs(expanded.x)<1&&Math.abs(expanded.y)<1);
  assert.equal(s.framingAspect,2,'camera operators retain their established composition');
  const identity=s.camera.projectionMatrix.clone().multiply(s.camera.projectionMatrixInverse);
  identity.elements.forEach((value,i)=>assert(Math.abs(value-(i%5===0?1:0))<1e-8));
  s.panelViewFraming=null;Object.assign(s.host,{clientWidth:1200,clientHeight:600,visibleHeight:360});s.resizeViewport();
  assert.equal(s.panelProjection,null);assert.equal(s.camera.aspect,2);
});
