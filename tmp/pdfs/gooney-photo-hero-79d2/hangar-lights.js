import * as THREE from './vendor/three.module.js';
import {glowTexture} from './aircraft-lights.js';
import {AIRPORT,CLOUDREST_TAXIWAY_LIGHT,SECOND_AIRPORT} from './flight.js';

export function createHangarLighting(scene,hangars){
  const lamps=[],texture=glowTexture(),metal=new THREE.MeshStandardMaterial({color:0x39434a,metalness:.5,roughness:.55});
  function flood(parent,name,position,target,power,angle,range){
    const p=new THREE.Vector3(...position),aim=new THREE.Vector3(...target),direction=aim.clone().sub(p).normalize();
    const fixture=new THREE.Group();fixture.name=name+' fixture';fixture.position.copy(p);fixture.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),direction);parent.add(fixture);
    const body=new THREE.Mesh(new THREE.BoxGeometry(.9,.55,.35),metal);fixture.add(body);
    const lens=new THREE.Mesh(new THREE.PlaneGeometry(.72,.38),new THREE.MeshBasicMaterial({color:0x635a47,toneMapped:false}));lens.position.z=.18;fixture.add(lens);
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color:0xffd39a,transparent:true,opacity:.25,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));glow.position.z=.20;glow.scale.setScalar(2.2);fixture.add(glow);
    const light=new THREE.SpotLight(0xffdfae,power,range,angle*Math.PI/180,.75,2);light.name=name;light.position.copy(p);light.target.position.copy(aim);light.castShadow=false;parent.add(light,light.target);
    lamps.push({light,lens,glow,fixture});
  }
  for(const hangar of hangars)for(const side of [-1,1]){
    flood(hangar,hangar.name+' doorway flood '+side,[24.1,15.6,side*10.5],[43,.2,side*11.5],2800,35,75);
  }
  const homeFill=new THREE.Group();
  homeFill.name='Last Flight Home warm overhead lighting';
  homeFill.visible=false;
  if(hangars[1]){
    flood(hangars[1],'Cloudrest Hangar 02 interior light',[6,17.5,0],[-4,.2,0],3850,43,36);
    hangars[1].add(homeFill);
    for(const x of [-12,12])for(const z of [-13,13]){
      flood(homeFill,'Hangar 02 warm overhead lamp '+x+' '+z,[x,16,z],[x,.2,z],1000,56,32);
    }
  }
  const poles=[];
  function addPole(name,position,yaw=0){
    const pole=new THREE.Group();pole.name=name+' floodlight post';pole.position.fromArray(position);pole.rotation.y=yaw;scene.add(pole);poles.push(pole);
    const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.14,.23,25.3,10),metal);shaft.position.y=12.65;shaft.castShadow=true;pole.add(shaft);
    const base=new THREE.Mesh(new THREE.BoxGeometry(1.2,.35,1.2),new THREE.MeshStandardMaterial({color:0x77766d,roughness:1}));base.position.y=.175;pole.add(base);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(1.6,.16,.18),metal);arm.position.set(.7,25.1,0);pole.add(arm);
    flood(pole,name+' pole flood',[1.4,25.1,0],[55,.04,-42],10000,40,110);return pole;
  }
  const pole=addPole('Cloudrest taxiway',[CLOUDREST_TAXIWAY_LIGHT.x,AIRPORT.elevation+.2,CLOUDREST_TAXIWAY_LIGHT.z]);
  const ridgeviewPole=addPole('Ridgeview taxiway',[SECOND_AIRPORT.x+148,SECOND_AIRPORT.elevation+.2,SECOND_AIRPORT.z+60],Math.PI);
  function setMode(mode){const enabled=['sunrise','sunset','night','rose-dawn'].includes(mode);for(const lamp of lamps){lamp.light.visible=enabled;lamp.glow.visible=enabled;lamp.lens.material.color.setHex(enabled?0xffdfae:0x635a47);if(enabled)lamp.lens.material.color.multiplyScalar(.5);}}
  setMode('original');return {lamps,pole,poles,ridgeviewPole,homeFill,setMode};
}




