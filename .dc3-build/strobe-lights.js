import * as THREE from './vendor/three.module.js';
import {glowTexture} from './aircraft-lights.js';

const unlitLensColor=0x171b20;
const flashColor=0xffffff;

// Two 30 ms flashes with a 100 ms dark gap, then a 1.35 second pause.
export function strobeFlashOn(time){const phase=((time%1.51)+1.51)%1.51;return phase<.03||(phase>=.13&&phase<.16);}
// Advance at most one phase per rendered update, so a slow frame cannot skip a burst.
export function createStrobePulse(){
  const durations=[.03,.10,.03,1.35];let enabled=false,phase=0,elapsed=0,fresh=false;
  return {
    setEnabled(on){if(on&&!enabled){phase=0;elapsed=0;fresh=true;}enabled=!!on;},
    update(dt){if(!enabled)return;if(fresh){fresh=false;return;}elapsed+=Math.max(0,dt);if(elapsed+1e-9>=durations[phase]){phase=(phase+1)%4;elapsed=0;}},
    get on(){return enabled&&(phase===0||phase===2);}
  };
}
export function addStrobeLights(aircraft,rearStrobeZ,wingStrobeMounts){
  const texture=glowTexture(),lamps=[];
  const tips=[];aircraft.group.traverse(o=>{if(o.name==='Wingtip light')tips.push(o.position.clone());});
  aircraft.group.updateMatrixWorld(true);
  const wingMounts=wingStrobeMounts??tips.map(nav=>{
    const side=Math.sign(nav.x),label=side<0?'Left':'Right';
    const wing=aircraft.group.getObjectByName(label+' red wingtip')||aircraft.group.getObjectByName(label+' swept jet wing');
    const bounds=new THREE.Box3().setFromObject(wing),y=(bounds.min.y+bounds.max.y)/2;
    const hit=new THREE.Raycaster(new THREE.Vector3(side*10,y,nav.z),new THREE.Vector3(-side,0,0)).intersectObject(wing,false)[0];
    if(!hit)throw new Error('Wing strobe does not meet the wing edge');
    return aircraft.group.worldToLocal(hit.point).toArray();
  });
  const hull=aircraft.group.getObjectByName('Tapered fuselage')||aircraft.group.getObjectByName('Jet fuselage');
  const underside=new THREE.Raycaster(new THREE.Vector3(0,-5,rearStrobeZ),new THREE.Vector3(0,1,0)).intersectObject(hull,false)[0];
  if(!underside)throw new Error('Tail strobe does not meet the fuselage underside');
  const mounts=[...wingMounts,aircraft.group.worldToLocal(underside.point).toArray()];
  for(const [i,point] of mounts.entries()){
    const material=new THREE.MeshBasicMaterial({color:unlitLensColor,toneMapped:false});
    const lens=new THREE.Mesh(new THREE.SphereGeometry(.045,12,8),material);lens.name=i<2?'Wingtip white strobe':'Rear fuselage white strobe';lens.position.fromArray(point);aircraft.group.add(lens);
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color:flashColor,transparent:true,opacity:1,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}));glow.name=lens.name+' flash';glow.scale.setScalar(.95);lens.add(glow);lamps.push({lens,glow});
  }
  const pulse=createStrobePulse();
  const previousUpdate=aircraft.updateLights;
  function show(){const on=pulse.on;for(const {lens,glow}of lamps){lens.material.color.setHex(on?flashColor:unlitLensColor);glow.visible=on;}}
  aircraft.strobes=lamps;aircraft.setStrobes=on=>{pulse.setEnabled(!!on);show();};
  aircraft.updateLights=dt=>{previousUpdate(dt);pulse.update(dt);show();};show();return aircraft;
}


