import * as THREE from './vendor/three.module.js';
import {glowTexture} from './aircraft-lights.js';

export function createRunwayEdgeLightFactory(){
  const texture=glowTexture(),geometry=new THREE.BoxGeometry(.7,.6,.7);
  const lens=new THREE.MeshBasicMaterial({color:0xffd276,toneMapped:false});
  const halo=new THREE.SpriteMaterial({map:texture,color:0xffce68,transparent:true,opacity:.8,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
  const poolGeometry=new THREE.PlaneGeometry(3,3),poolMaterial=new THREE.MeshBasicMaterial({map:texture,color:0xffcf70,transparent:true,opacity:.24,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
  return (parent,x,y,z)=>{
    const light=new THREE.Mesh(geometry,lens);light.name='Glowing runway edge light';light.position.set(x,y,z);light.userData.runwayEdgeLight=true;parent.add(light);
    const glow=new THREE.Sprite(halo);glow.name='Runway light halo';glow.position.y=.12;glow.scale.setScalar(2.2);light.add(glow);
    const pool=new THREE.Mesh(poolGeometry,poolMaterial);pool.name='Runway light ground glow';pool.rotation.x=-Math.PI/2;pool.position.y=-.435;light.add(pool);
    return light;
  };
}
