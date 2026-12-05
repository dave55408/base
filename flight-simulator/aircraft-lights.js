import * as THREE from './vendor/three.module.js';
import {addStrobeLights} from './strobe-lights.js';

export function glowTexture(){
  const size=32,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,r=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2));
    data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(170*Math.pow(Math.max(0,1-r),2));
  }
  const texture=new THREE.DataTexture(data,size,size);texture.needsUpdate=true;return texture;
}

export function addAircraftLights(aircraft,{tailLights=true,rearStrobeZ}={}){
  const texture=glowTexture(),steady=[],navigation=[];
  function illuminate(lens,color,size){
    lens.material=new THREE.MeshBasicMaterial({color,toneMapped:false});lens.castShadow=false;lens.receiveShadow=false;
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}));
    glow.name=lens.name+' glow';glow.scale.setScalar(size);lens.add(glow);
    const light=new THREE.PointLight(color,1.2,1.5,2);light.name=lens.name+' illumination';lens.add(light);
    return {lens,glow,light,onColor:color};
  }
  aircraft.group.traverse(part=>{
    if(part.name!=='Wingtip light')return;
    const red=part.position.x<0,lamp=illuminate(part,red?0xff3028:0x38ff68,.24);

    lamp.light.color.setHex(red?0xff0000:0x00ff00);lamp.light.distance=.6;lamp.light.intensity=.08;
    lamp.glow.material.color.copy(lamp.light.color);lamp.glow.material.blending=THREE.NormalBlending;
    navigation.push(lamp);
  });
  function tailLamp(name,point,color,radius,parent,size){
    const lens=new THREE.Mesh(new THREE.SphereGeometry(radius,12,8));lens.name=name;
    aircraft.group.updateMatrixWorld(true);
    lens.position.copy(parent.worldToLocal(aircraft.group.localToWorld(new THREE.Vector3(...point))));parent.add(lens);
    return illuminate(lens,color,size);
  }
  let beacon;
  if(tailLights){
    const rear=aircraft.bodyPoint([0,-.074,4.10]);rear[1]+=.065;rear[2]+=.011;
    const white=tailLamp('Steady white tail light',rear,0xfff5df,.055,aircraft.group,.24);
    white.light.intensity=.08;white.light.distance=.6;white.glow.material.opacity=.4;steady.push(white);
    rearStrobeZ??=rear[2]-.12;
    // A .011 m outward offset exposes 60% of a .11 m diameter lens.
    const beaconMount=aircraft.reference.finPoint([0,2.06,3.86]);beaconMount[1]+=.011;
    beacon=tailLamp('Flashing red tail beacon',beaconMount,0xff2018,.055,aircraft.group,.24);
    // Pure red illumination cannot overexpose its green/blue channels to white.
    beacon.light.color.setHex(0xff0000);beacon.light.distance=.6;
    beacon.glow.material.color.setHex(0xff0000);beacon.glow.material.blending=THREE.NormalBlending;
  }
  let elapsed=0;
  aircraft.lights={steady,navigation,beacon};
  aircraft.setNavigationLights=enabled=>{
    for(const lamp of [...navigation,...steady]){
      lamp.glow.visible=lamp.light.visible=enabled;
      lamp.lens.material.color.setHex(lamp.onColor).multiplyScalar(enabled?1:.13);
    }
  };
  aircraft.updateLights=dt=>{
    if(!beacon)return;
    elapsed+=Math.max(0,dt);
    const on=(elapsed%1)<.16;
    beacon.lens.material.color.setHex(on?0xff2018:0x59100d);
    beacon.glow.visible=on;beacon.light.intensity=on?.08:0;
  };
  aircraft.updateLights(0);return addStrobeLights(aircraft,rearStrobeZ);
}
