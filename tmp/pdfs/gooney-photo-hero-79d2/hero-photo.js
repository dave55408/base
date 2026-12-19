import * as THREE from './vendor/three.module.js';
import {makeGooneyAircraft} from './gooney-aircraft.js';

const {group:aircraft}=makeGooneyAircraft();
const width=1800,height=999;
const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.setSize(width,height);
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.VSMShadowMap;

const scene=new THREE.Scene();
scene.background=new THREE.Color('#e0e6e8');
scene.add(aircraft);

function overcastEnvironment(){
  const width=256,height=128,data=new Float32Array(width*height*4);
  const lightDirection=new THREE.Vector3(-.5,.8,-.4).normalize();
  const point=new THREE.Vector3();
  for(let y=0;y<height;y++){
    const latitude=((y+.5)/height-.5)*Math.PI;
    for(let x=0;x<width;x++){
      const longitude=2*Math.PI*(x+.5)/width;
      point.set(Math.cos(latitude)*Math.cos(longitude),Math.sin(latitude),Math.cos(latitude)*Math.sin(longitude));
      const diffuse=point.y>=0?.70+.24*point.y:.20+.14*(1+point.y);
      const opening=Math.max(0,point.dot(lightDirection))**9*2.25;
      const clouds=.035*Math.sin(8*longitude+3*latitude)*Math.cos(13*latitude);
      const i=4*(y*width+x);
      const tint=point.y>0?[.92,.97,1.05]:[1.04,1,.90];
      for(let channel=0;channel<3;channel++)data[i+channel]=(diffuse+opening+clouds)*tint[channel];
      data[i+3]=1;
    }
  }
  const map=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.FloatType);
  map.mapping=THREE.EquirectangularReflectionMapping;
  map.needsUpdate=true;
  const generator=new THREE.PMREMGenerator(renderer);
  const environment=generator.fromEquirectangular(map);
  map.dispose();
  generator.dispose();
  return environment.texture;
}
scene.environment=overcastEnvironment();
scene.environmentIntensity=.76;

const lighting=new THREE.HemisphereLight(0xe3eef7,0xa5a299,.52);
scene.add(lighting);
const key=new THREE.DirectionalLight(0xfff6e9,.95);
key.position.set(-12,48,-15);
key.castShadow=true;
key.shadow.mapSize.set(2048,2048);
key.shadow.radius=6;
key.shadow.blurSamples=12;
Object.assign(key.shadow.camera,{left:-23,right:23,top:19,bottom:-19,near:1,far:90});
key.shadow.normalBias=.022;
key.shadow.bias=-.00004;
scene.add(key);
const fill=new THREE.DirectionalLight(0xd0e3f5,.38);
fill.position.set(13,14,9);
scene.add(fill);

let randomState=32761;
function random(){
  randomState=(Math.imul(1664525,randomState)+1013904223)>>>0;
  return randomState/4294967296;
}
function textureCanvas(size,draw){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  draw(canvas.getContext('2d'),size);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}
const concrete=textureCanvas(1024,(ctx,n)=>{
  const pixels=ctx.createImageData(n,n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const grain=(random()-.5)*8;
    const mottling=1.1*Math.sin(x*.015+y*.024)+.9*Math.cos(x*.032-y*.013)+.8*Math.sin(y*.071);
    const i=(y*n+x)*4;
    pixels.data.set([188+grain+mottling,188+grain+mottling,182+grain+mottling,255],i);
  }
  ctx.putImageData(pixels,0,0);
  for(let k=0;k<30;k++){
    const x=random()*n,y=random()*n,r=22+random()*100;
    const stain=ctx.createRadialGradient(x,y,0,x,y,r);
    stain.addColorStop(0,'#716b6012');
    stain.addColorStop(1,'#716b6000');
    ctx.fillStyle=stain;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  ctx.lineWidth=2;
  ctx.strokeStyle='#81868050';
  ctx.strokeRect(1,1,n-2,n-2);
});
concrete.wrapS=concrete.wrapT=THREE.RepeatWrapping;
concrete.repeat.set(300,300);
concrete.anisotropy=12;
const paintMaterials=new Set(),glassMaterials=new Set(),tireMaterials=new Set();
aircraft.traverse(part=>{
  if(!part.isMesh)return;
  const list=Array.isArray(part.material)?part.material:[part.material];
  if(/glazing/.test(part.name))for(const mat of list)glassMaterials.add(mat);
  else if(part.name==='Landing gear tire')for(const mat of list)tireMaterials.add(mat);
  else if(/Tapered fuselage|Fixed upper lifting surface|Fixed wingtip|Wing ahead|Center wing carry-through|Fixed outer upper wing|Inboard flaps|Outboard aileron|Fixed stabilizer/.test(part.name)){
    for(const mat of list)paintMaterials.add(mat);
  }
  if(part.name==='Upper surface panel lines'){
    part.material=part.material.clone();
    part.material.color.set('#929e9a');
  }
});
for(const mat of paintMaterials){mat.roughness=.39;mat.metalness=.10;mat.envMapIntensity=.66;}
for(const mat of glassMaterials){mat.roughness=.17;mat.metalness=.16;mat.clearcoat=.82;mat.envMapIntensity=1.20;}
for(const mat of tireMaterials){mat.color.set('#242628');mat.roughness=.91;mat.metalness=0;mat.envMapIntensity=.25;}
aircraft.updateMatrixWorld(true);
const tires=aircraft.getObjectsByProperty('name','Landing gear tire');
const wheelBoxes=tires.map(tire=>new THREE.Box3().setFromObject(tire));
const groundY=Math.min(...wheelBoxes.map(box=>box.min.y))-.008;
const ground=new THREE.Mesh(new THREE.PlaneGeometry(2400,2400),
  new THREE.MeshStandardMaterial({map:concrete,roughness:.90,metalness:0,envMapIntensity:.64}));
ground.rotation.x=-Math.PI/2;
ground.position.y=groundY;
ground.receiveShadow=true;
scene.add(ground);

const contact=textureCanvas(128,(ctx,n)=>{
  const shadow=ctx.createRadialGradient(n/2,n/2,0,n/2,n/2,n*.49);
  shadow.addColorStop(0,'#111519da');
  shadow.addColorStop(.35,'#1115198a');
  shadow.addColorStop(1,'#11151900');
  ctx.fillStyle=shadow;ctx.fillRect(0,0,n,n);
});
function shadowAt(x,z,w,l,opacity){
  const part=new THREE.Mesh(new THREE.PlaneGeometry(w,l),
    new THREE.MeshBasicMaterial({map:contact,transparent:true,opacity,depthWrite:false}));
  part.rotation.x=-Math.PI/2;
  part.position.set(x,groundY+.012,z);
  scene.add(part);
}
shadowAt(0,-.6,12,20,.17);
for(const box of wheelBoxes){
  const center=box.getCenter(new THREE.Vector3());
  shadowAt(center.x,center.z,.92,1.28,.78);
}

const camera=new THREE.PerspectiveCamera(25,width/height,.3,1400);
camera.position.set(37,16,-57);
camera.lookAt(0,.1,-.8);
camera.updateMatrixWorld();
const bounds=new THREE.Box2(),vertex=new THREE.Vector3();
aircraft.traverse(part=>{
  if(!part.isMesh||!part.visible)return;
  const points=part.geometry.attributes.position;
  for(let i=0;i<points.count;i++){
    vertex.fromBufferAttribute(points,i).applyMatrix4(part.matrixWorld).project(camera);
    if(Number.isFinite(vertex.x)&&Number.isFinite(vertex.y))bounds.expandByPoint(vertex);
  }
});
const center=bounds.getCenter(new THREE.Vector2()),size=bounds.getSize(new THREE.Vector2());
camera.zoom=1.82/Math.max(size.x,size.y);
camera.updateProjectionMatrix();
camera.projectionMatrix.elements[8]+=center.x*camera.zoom;
camera.projectionMatrix.elements[9]+=center.y*camera.zoom-.045;
camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
renderer.render(scene,camera);
window.hero=renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1];
