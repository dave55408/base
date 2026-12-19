import * as THREE from './vendor/three.module.js';
import {glowTexture} from './aircraft-lights.js';

export function addCessnaLandingLights(aircraft){
  return addLandingLights(aircraft,'Cessna landing light beams',[
    {name:'Left wing landing light',point:aircraft.reference.wingPoint([-3.5,1.34,-.91]),radius:.055,down:7,yaw:-4,power:4500},
    {name:'Right wing landing light',point:aircraft.reference.wingPoint([3.5,1.34,-.91]),radius:.055,down:7,yaw:4,power:4500},
    {name:'Nose landing light',point:[0,-1.02,-3.415],radius:.075,down:5,power:5500}
  ]);
}

export function addLandingLights(aircraft,rigName,mounts){
  // Kept separate from the exterior shell so the beams work in every camera view.
  const rig=new THREE.Group();rig.name=rigName;
  const lamps=[],texture=glowTexture(),color=0xfff2d8;
  for(const mount of mounts){
    const angle=THREE.MathUtils.degToRad(mount.down);
    const yaw=THREE.MathUtils.degToRad(mount.yaw??0);
    const forward=new THREE.Vector3(0,-Math.sin(angle),-Math.cos(angle));
    const direction=new THREE.Vector3(Math.sin(yaw)*Math.cos(angle),forward.y,forward.z*Math.cos(yaw));
    const lensMaterial=new THREE.MeshStandardMaterial({color:0xe4e6df,emissive:color,emissiveIntensity:0,metalness:.15,roughness:.18});
    const fixture=new THREE.Group();fixture.name=mount.name+' housing';fixture.position.fromArray(mount.point);fixture.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),mount.facing??forward);aircraft.group.add(fixture);
    const bezel=new THREE.Mesh(new THREE.TorusGeometry(mount.radius+.008,.008,8,24),
      new THREE.MeshStandardMaterial({color:0x69767a,metalness:.75,roughness:.28}));fixture.add(bezel);
    const lens=new THREE.Mesh(new THREE.SphereGeometry(mount.radius,20,12),lensMaterial);
    lens.name=mount.name+' lens';lens.scale.z=.35;fixture.add(lens);
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color,transparent:true,opacity:.2,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));glow.scale.setScalar(mount.radius*6);glow.position.z=.025;fixture.add(glow);
    const light=new THREE.SpotLight(color,mount.power,200,THREE.MathUtils.degToRad(8),.65,2);light.name=mount.name;light.position.fromArray(mount.point).addScaledVector(forward,.035);light.castShadow=false;
    // Advance the beam one foot in aircraft coordinates while keeping its aim.
    light.position.z-=.3048;
    light.target.position.copy(light.position).addScaledVector(direction,50);rig.add(light,light.target);
    lamps.push({light,lens,glow,fixture,direction});
  }
  aircraft.landingLightRig=rig;aircraft.landingLights=lamps;
  aircraft.setLandingLightTint=sceneLightColor=>{
    // Blend with white to keep the beam bright while picking up the scene's hue.
    const tint=new THREE.Color(0xffffff).lerp(sceneLightColor,.7);
    for(const {light,lens,glow} of lamps){
      light.color.copy(tint);
      lens.material.emissive.copy(tint);
      glow.material.color.copy(tint);
    }
  };
  aircraft.setLandingLights=(showBeams,showLamps=false)=>{
    rig.visible=showBeams;
    const lit=showBeams||showLamps;
    for(const lamp of lamps){lamp.lens.material.emissiveIntensity=lit?.75:0;lamp.glow.visible=lit;}
  };
  aircraft.syncLandingLights=()=>{rig.position.copy(aircraft.group.position);rig.quaternion.copy(aircraft.group.quaternion);};
  aircraft.setLandingLights(false);
  return aircraft;
}

