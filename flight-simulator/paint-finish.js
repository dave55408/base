import * as THREE from './vendor/three.module.js';
import {HULL_PATTERN} from './hull-pattern.js';

export const AIRCRAFT_PAINT_OPACITY=.8;

export function createCessnaReflection(){
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const c=canvas.getContext('2d');
  const sky=c.createLinearGradient(0,0,0,256);
  for(const [stop,color] of [
    [0,'#648db1'],[.32,'#9ac4df'],[.49,'#e0eff7'],[.51,'#bdcdd2'],[1,'#484039'],
  ])sky.addColorStop(stop,color);
  c.fillStyle=sky;c.fillRect(0,0,512,256);
  const terrain=c.createLinearGradient(0,111,0,256);
  for(const [stop,color] of [
    [0,'#99948b'],[.4,'#746e63'],[1,'#534c48'],
  ])terrain.addColorStop(stop,color);
  c.beginPath();c.moveTo(0,132);
  for(let x=0;x<=512;x+=4){
    const yaw=x/512*Math.PI*2;
    const ridge=132-12*Math.abs(Math.sin(yaw*2))-5*Math.abs(Math.sin(yaw*7));
    c.lineTo(x,ridge);
  }
  c.lineTo(512,256);c.lineTo(0,256);c.closePath();c.fillStyle=terrain;c.fill();
  for(const [x,y,width,height] of [[109,72,58,21],[374,91,75,17]]){
    c.save();c.translate(x,y);c.scale(width,height);
    const glow=c.createRadialGradient(0,0,0,0,0,1);
    glow.addColorStop(0,'#ffffffc0');glow.addColorStop(1,'#ffffff00');
    c.fillStyle=glow;c.fillRect(-1,-1,2,2);c.restore();
  }
  const reflection=new THREE.CanvasTexture(canvas);
  reflection.name='Cessna polished sky and terrain';
  reflection.mapping=THREE.EquirectangularReflectionMapping;
  reflection.colorSpace=THREE.SRGBColorSpace;
  reflection.userData.cessnaReflection=true;
  return reflection;
}

const cessnaReflectionLighting=THREE.ShaderChunk.envmap_physical_pars_fragment
  .replace('return PI * envMapColor.rgb * envMapIntensity;',
    'return PI * envMapColor.rgb * envMapIntensity * cessnaReflectionTint(worldNormal);')
  .replace('return envMapColor.rgb * envMapIntensity;',
    'return envMapColor.rgb * envMapIntensity * cessnaReflectionTint(reflectVec);');

export function addCessnaReflectionTint(material,tint){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.cessnaSkyTint={value:tint.sky};
    shader.uniforms.cessnaGroundTint={value:tint.ground};
    shader.fragmentShader=`uniform vec3 cessnaSkyTint,cessnaGroundTint;
vec3 cessnaReflectionTint(vec3 direction){
  return mix(cessnaGroundTint,cessnaSkyTint,smoothstep(-.25,.25,direction.y));
}
`+shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',cessnaReflectionLighting);
  };
  material.customProgramCacheKey=()=>key+'-cessna-reflection-tint';
  material.needsUpdate=true;
}

export function applyPaintFinish(group,fuselage,hullMaterial){
  const records=[],materials=new Set(),textures=new Map();group.updateMatrixWorld(true);
  group.traverse(part=>{if(part.isMesh&&[0xbd1825,0xcf1e29].includes(part.material.color?.getHex())){records.push(part);materials.add(part.material);}});
  for(const part of records){
    // Fitted paint already has UVs. Solid paint needs no texture coordinates.
    if(part.name==='Red painted hood'||part.userData.fittedPaintUV||part.material.userData.solidPaint)continue;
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
    if(!material.userData.solidPaint){
      const color=material.color.getHex();let texture=textures.get(color);
      if(!texture){texture=new THREE.Texture();texture.name='80% red paint over metal';texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.copy(hullMaterial.map.repeat);texture.anisotropy=8;textures.set(color,texture);}
      material.userData.paintColor=color;material.userData.paintOpacity=AIRCRAFT_PAINT_OPACITY;
      material.map=texture;material.color.set(0xffffff);
    }
    material.transparent=!!material.userData.paintEdgeBlend;material.opacity=1;material.metalness=.4;material.roughness=.24;material.envMap=hullMaterial.envMap;material.envMapIntensity=1.05;
  }
  if(typeof Image!=='undefined'){
    const image=new Image();image.onload=()=>{
      const metal=document.createElement('canvas');metal.width=image.naturalWidth;metal.height=image.naturalHeight;const m=metal.getContext('2d');m.fillStyle='#bfc2c1';m.fillRect(0,0,metal.width,metal.height);m.globalAlpha=.7;m.drawImage(image,0,0);
      for(const [color,texture] of textures){const canvas=document.createElement('canvas');canvas.width=metal.width;canvas.height=metal.height;const c=canvas.getContext('2d');c.fillStyle='#'+color.toString(16).padStart(6,'0');c.fillRect(0,0,canvas.width,canvas.height);c.globalAlpha=1-AIRCRAFT_PAINT_OPACITY;c.drawImage(metal,0,0);texture.image=canvas;texture.needsUpdate=true;}
    };image.src=HULL_PATTERN;
  }
}
