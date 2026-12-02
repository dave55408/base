const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('the Class F shuttle snapshot contains finite, correctly oriented component outlines',()=>{
  const context={window:{}};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/camera-shuttle-outline.js'),'utf8'),context);
  const outline=context.window.BattleCameraShuttleOutline,points=outline.paths.flat(),depths=points.map(p=>p[1]);
  assert.equal(outline.source,'ST-Command/class-f-shuttle.js');assert.equal(outline.paths.length,9);
  assert(points.every(p=>p.length===2&&p.every(Number.isFinite)));
  assert(Math.abs(Math.max(...depths)-Math.min(...depths)-1)<1e-5,'normalized length supports the 70 percent marker scale');
  const width=Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0]));
  assert(width>.4&&width<.5,'preserve the narrow cabin and outboard engines of the Class F model');
  assert(outline.paths[0].some(p=>p[1]<-.4),'the cabin nose faces forward, matching camera gaze');
});

test('Cinema shuttle cabins have the Class F slanted front facing the camera optical axis',()=>{
  const context={window:{},AbortController};vm.createContext(context);
  for(const file of ['vendor/three.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
  const s=Object.create(context.window.BattleScene.prototype);s.T=context.window.AlpineThree;
  const geometry=s.cinemaShuttleBodyGeometry(),vertices=geometry.attributes.position,normals=geometry.attributes.normal;
  let nose=Infinity,roofNose=Infinity,slopedFront=false;
  for(let i=0;i<vertices.count;i++){
    assert([vertices.getX(i),vertices.getY(i),vertices.getZ(i)].every(Number.isFinite));
    nose=Math.min(nose,vertices.getZ(i));if(vertices.getY(i)>12)roofNose=Math.min(roofNose,vertices.getZ(i));
    if(normals.getZ(i)<-.6&&normals.getY(i)>.3)slopedFront=true;
  }
  assert(nose< -32);assert(roofNose-nose>10,'the roof is set back from the lower bow');assert(slopedFront,'the forward face slopes upward and aft');
});

test('Cinema camera coverage shows the full pitched 3D viewing volume and narrows with the lens',()=>{
  const context={window:{},AbortController};vm.createContext(context);
  for(const file of ['vendor/three.js','scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
  const T=context.window.AlpineThree,s=Object.create(context.window.BattleScene.prototype);s.T=T;
  const horizontal=70*Math.PI/180,vertical=40*Math.PI/180,aspect=Math.tan(horizontal/2)/Math.tan(vertical/2);
  const pose={position:new T.Vector3(80,300,-200),gaze:new T.Vector3(-.3,.4,-.86).normalize(),horizontalFov:horizontal,verticalFov:vertical};
  const camera=new T.PerspectiveCamera(40,aspect,.5,65000);camera.position.copy(pose.position);camera.lookAt(pose.position.clone().add(pose.gaze));camera.updateMatrixWorld();
  const coverage=s.cinemaCameraCoverage(pose,600);assert.equal(coverage.lines.length,48);assert.equal(coverage.faces.length,36);
  for(let i=0;i<coverage.lines.length;i+=3){const depth=new T.Vector3(...coverage.lines.slice(i,i+3)).sub(pose.position).dot(pose.gaze);assert(Math.abs(depth)<1e-8||Math.abs(depth-600)<1e-8,'viewing edges have no intermediate frame');}
  for(const corner of coverage.corners){
    assert(Math.abs(corner.clone().sub(pose.position).dot(pose.gaze)-600)<1e-8);
    const point=corner.clone().project(camera);assert(Math.abs(Math.abs(point.x)-1)<1e-8&&Math.abs(Math.abs(point.y)-1)<1e-8,'the far rectangle matches both camera field-of-view angles');
  }
  const tight=s.cinemaCameraCoverage({...pose,horizontalFov:2*Math.atan(Math.tan(horizontal/2)/2),verticalFov:2*Math.atan(Math.tan(vertical/2)/2)},600);
  assert(Math.abs(tight.corners[0].distanceTo(tight.corners[1])*2-coverage.corners[0].distanceTo(coverage.corners[1]))<1e-8,'zoom narrows coverage without shortening its depth');
});
