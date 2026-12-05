import * as THREE from './vendor/three.module.js';
import {HULL_PATTERN} from './hull-pattern.js';

export const AIRCRAFT_PAINT_OPACITY=.8;

export function applyPaintFinish(group,fuselage,hullMaterial){
  const records=[],materials=new Set(),textures=new Map();group.updateMatrixWorld(true);
  group.traverse(part=>{if(part.isMesh&&[0xbd1825,0xcf1e29].includes(part.material.color?.getHex())){records.push(part);materials.add(part.material);}});
  for(const part of records){
    const geometry=part.geometry,positions=geometry.attributes.position,normals=geometry.attributes.normal,uv=[],strip=!geometry.attributes.uv;
    const normalMatrix=new THREE.Matrix3().getNormalMatrix(part.matrixWorld);
    for(let i=0;i<positions.count;i++){
      const point=new THREE.Vector3().fromBufferAttribute(positions,i).applyMatrix4(part.matrixWorld);
      if(strip){
        const side=Math.sign(point.x)||1,hit=new THREE.Raycaster(new THREE.Vector3(side*3,point.y,point.z),new THREE.Vector3(-side,0,0)).intersectObject(fuselage,false)[0];
        if(hit?.uv){uv.push(hit.uv.x,hit.uv.y);continue;}
      }
      const normal=new THREE.Vector3().fromBufferAttribute(normals,i).applyMatrix3(normalMatrix),nx=Math.abs(normal.x),ny=Math.abs(normal.y),nz=Math.abs(normal.z);
      if(ny>=nx&&ny>=nz)uv.push(point.x/8,point.z/5);
      else if(nx>=nz)uv.push(point.z/8,point.y/5);
      else uv.push(point.x/8,point.y/5);
    }
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  }
  for(const material of materials){
    const color=material.color.getHex();let texture=textures.get(color);
    if(!texture){texture=new THREE.Texture();texture.name='80% red paint over metal';texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.copy(hullMaterial.map.repeat);texture.anisotropy=8;textures.set(color,texture);}
    material.userData.paintColor=color;material.userData.paintOpacity=AIRCRAFT_PAINT_OPACITY;
    material.map=texture;material.color.set(0xffffff);material.transparent=false;material.opacity=1;material.metalness=.35;material.roughness=.45;material.envMap=hullMaterial.envMap;material.envMapIntensity=.55;
  }
  if(typeof Image!=='undefined'){
    const image=new Image();image.onload=()=>{
      const metal=document.createElement('canvas');metal.width=image.naturalWidth;metal.height=image.naturalHeight;const m=metal.getContext('2d');m.fillStyle='#bfc2c1';m.fillRect(0,0,metal.width,metal.height);m.globalAlpha=.7;m.drawImage(image,0,0);
      for(const [color,texture] of textures){const canvas=document.createElement('canvas');canvas.width=metal.width;canvas.height=metal.height;const c=canvas.getContext('2d');c.fillStyle='#'+color.toString(16).padStart(6,'0');c.fillRect(0,0,canvas.width,canvas.height);c.globalAlpha=1-AIRCRAFT_PAINT_OPACITY;c.drawImage(metal,0,0);texture.image=canvas;texture.needsUpdate=true;}
    };image.src=HULL_PATTERN;
  }
}
