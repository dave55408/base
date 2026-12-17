import * as THREE from './vendor/three.module.js';
import {addStrobeLights} from './strobe-lights.js';

const beaconPeriod=1.2,beaconRise=.10,beaconHoldEnd=.30,beaconFadeEnd=.475;
const beaconOff=new THREE.Color(0x59100d),beaconPeak=new THREE.Color(0xff2018);
const beaconRed=new THREE.Color(0xff0000),filamentOrange=new THREE.Color(0xff4d10);

export function glowTexture(strength=170){
  const size=32,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,r=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2));
    data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.min(255,Math.round(strength*Math.pow(Math.max(0,1-r),2)));
  }
  const texture=new THREE.DataTexture(data,size,size);texture.needsUpdate=true;return texture;
}

export function addAircraftLights(aircraft,{tailLights=true,rearStrobeZ,wingStrobeMounts}={}){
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
    const keel=aircraft.bodyPoint([0,-.074,4.10]);
    rearStrobeZ??=keel[2]-.109;
    const {group}=aircraft;
    group.updateMatrixWorld(true);
    const below=group.localToWorld(new THREE.Vector3(0,keel[1]-.6,rearStrobeZ-.13));
    const up=new THREE.Vector3(0,1,0).transformDirection(group.matrixWorld);
    const hull=group.getObjectByName('Tapered fuselage');
    const underside=new THREE.Raycaster(below,up).intersectObject(hull,false)[0];
    if(!underside)throw new Error('The tail light needs a mounting surface on the tailcone');
    const rear=group.worldToLocal(underside.point).toArray();rear[1]-=.011;
    const white=tailLamp('Steady white tail light',rear,0xfff5df,.055,aircraft.group,.24);
    white.light.intensity=.08;white.light.distance=.6;white.glow.material.opacity=.4;steady.push(white);
    // Seat the rounded beacon in the fin and show a narrow mounting collar at the crown.
    const crown=group.getObjectByName('Red vertical tail tip');
    const aboveCrown=group.localToWorld(new THREE.Vector3(...aircraft.reference.finPoint([0,3,3.765])));
    const mount=new THREE.Raycaster(aboveCrown,up.clone().negate()).intersectObject(crown,false)[0];
    if(!mount)throw new Error('The tail beacon needs a crown mounting surface');
    const beaconMount=group.worldToLocal(mount.point);
    const beaconNormal=mount.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(crown.matrix));
    const profile=[[0,-.081],[.045,-.081],[.052,-.015],[.052,.021],[.049,.054],
      [.044,.067],[.034,.076],[.021,.081],[0,.082]].map(point=>new THREE.Vector2(...point));
    const lens=new THREE.Mesh(new THREE.LatheGeometry(profile,32));
    lens.name='Flashing red tail beacon';lens.position.copy(beaconMount);group.add(lens);
    beacon=illuminate(lens,0xff2018,.24);
    lens.material=new THREE.MeshStandardMaterial({color:0xff2018,emissive:0xff170d,roughness:.27});
    beacon.glow.position.y=beacon.light.position.y=.043;
    const collar=new THREE.Mesh(new THREE.CylinderGeometry(.058,.062,.013,32),
      new THREE.MeshStandardMaterial({color:0xb2acad,metalness:.45,roughness:.32}));
    collar.name='Tail beacon mounting collar';collar.position.copy(beaconMount).addScaledVector(beaconNormal,.002);
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),beaconNormal);group.add(collar);
    beacon.light.distance=.6;beacon.glow.material.blending=THREE.NormalBlending;
  }
  const navigationLamps=[...navigation,...steady];
  for(const lamp of navigationLamps){
    const tint=new THREE.Color(lamp.onColor);
    lamp.litMaterial=lamp.lens.material;
    lamp.unlitMaterial=new THREE.MeshStandardMaterial({
      color:tint.clone().multiplyScalar(.57),roughness:.28,transparent:true,opacity:.38,depthWrite:false
    });
    const interiorMaterial=new THREE.MeshBasicMaterial({
      color:new THREE.Color(0x212527).lerp(tint,.02),toneMapped:false
    });
    lamp.interior=new THREE.Mesh(lamp.lens.geometry,interiorMaterial);
    lamp.interior.name=lamp.lens.name+' interior';
    lamp.interior.scale.setScalar(.86);
    lamp.interior.visible=false;
    lamp.lens.add(lamp.interior);
  }
  let elapsed=0;
  aircraft.lights={steady,navigation,beacon};
  aircraft.setNavigationLights=enabled=>{
    for(const lamp of navigationLamps){
      lamp.glow.visible=lamp.light.visible=enabled;
      lamp.lens.material=enabled?lamp.litMaterial:lamp.unlitMaterial;
      lamp.interior.visible=!enabled;
    }
  };
  aircraft.updateLights=dt=>{
    if(!beacon)return;
    elapsed+=Math.max(0,dt);
    const phase=elapsed%beaconPeriod;
    const rise=THREE.MathUtils.smoothstep(phase,0,beaconRise);
    const fade=THREE.MathUtils.smoothstep(phase,beaconHoldEnd,beaconFadeEnd);
    const brightness=rise*(1-fade);
    const warmth=THREE.MathUtils.smoothstep(phase,beaconHoldEnd,beaconHoldEnd+.075);
    beacon.light.color.copy(beaconRed).lerp(filamentOrange,warmth);
    beacon.light.intensity=.08*brightness;
    beacon.glow.material.color.copy(beacon.light.color);
    beacon.glow.material.opacity=brightness;
    beacon.glow.visible=brightness>0;
    const material=beacon.lens.material;
    material.color.copy(beaconOff).lerp(beaconPeak,brightness);
    material.emissive.copy(beacon.light.color);
    material.emissiveIntensity=.4*brightness;
  };
  aircraft.updateLights(0);return addStrobeLights(aircraft,rearStrobeZ,wingStrobeMounts);
}
