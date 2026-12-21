import * as THREE from './vendor/three.module.js';
import {glowTexture} from './aircraft-lights.js';

export const isLowLightScenery=mode=>['rose-dawn','sunrise','sunset','night'].includes(mode);

export function createHouseLights(scene,random=Math.random){
  const group=new THREE.Group();group.name='Cloudrest glowing house windows';group.visible=false;scene.add(group);
  const texture=glowTexture(),windowMaterial=new THREE.MeshBasicMaterial({color:0xffcf82,toneMapped:false});
  const haloMaterial=new THREE.SpriteMaterial({map:texture,color:0xffbc64,transparent:true,opacity:.32,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
  function addHouse({x,z,w,d,h,baseY=20,flipped=false}){
    if(random()<.52)return;
    // Some houses use one room, while others have lights on across both walls.
    const roomChance=.25+random()*.65;
    const orientation=flipped?-1:1;
    for(const side of ['front','airport'])for(let i=0;i<3;i++){
      if(random()>=roomChance)continue;
      const pane=new THREE.Mesh(new THREE.PlaneGeometry(1.9,2.1),windowMaterial);pane.name='Warm lit house window';
      if(side==='front'){
        pane.position.set(x+orientation*(i-1)*w*.23,baseY+h*.65,z-orientation*(d/2+.09));
        pane.rotation.y=flipped?0:Math.PI;
      }else{
        pane.position.set(x+w/2+.025,baseY+h*.65,z+(i-1)*d*.23);
        pane.rotation.y=Math.PI/2;
      }
      group.add(pane);const glow=new THREE.Sprite(haloMaterial);glow.name='House window soft glow';glow.position.copy(pane.position);glow.position.addScaledVector(new THREE.Vector3(0,0,1).applyQuaternion(pane.quaternion),.035);glow.scale.setScalar(5);group.add(glow);
    }
  }
  return {group,addHouse,setMode(mode){group.visible=isLowLightScenery(mode);}};
}
