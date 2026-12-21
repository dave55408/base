import * as THREE from './vendor/three.module.js';

export function addRotorBlur(rotor,blades,{radius,from,to,tipBands=[],z=-.02,name='Propeller motion blur',sweepColor='38,39,42'}){
  if(typeof document==='undefined')return ()=>{};
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  const sweep=ctx.createRadialGradient(128,128,0,128,128,126);
  for(const [stop,alpha] of [[0,0],[.16,0],[.30,.27],[.65,.20],[.87,.12],[1,0]]){
    sweep.addColorStop(stop,`rgba(${sweepColor},${alpha})`);
  }
  for(const [stop,color] of tipBands)sweep.addColorStop(stop,color);
  ctx.fillStyle=sweep;
  ctx.fillRect(0,0,256,256);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const finish=new THREE.MeshBasicMaterial({map,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide});
  const disc=new THREE.Mesh(new THREE.CircleGeometry(radius,64),finish);
  disc.name=name;
  disc.position.z=z;
  disc.visible=false;
  rotor.add(disc);

  const bladeFinishes=new Map();
  const fadeable=material=>{
    if(!bladeFinishes.has(material)){
      const finish=material.clone();
      finish.alphaHash=true;
      bladeFinishes.set(material,finish);
    }
    return bladeFinishes.get(material);
  };
  for(const blade of blades)blade.traverse(part=>{
    if(part.isMesh)part.material=Array.isArray(part.material)?part.material.map(fadeable):fadeable(part.material);
  });

  return rpm=>{
    const blend=THREE.MathUtils.smoothstep(rpm,from,to);
    for(const material of bladeFinishes.values())material.opacity=1-blend;
    for(const blade of blades)blade.visible=blend<1;
    disc.visible=blend>0;
    finish.opacity=blend;
  };
}

// Each patch is an ellipsoid in the skin mesh's local coordinates. Positive x
// places the same finish on both sides of the aircraft.
export function addAirframeWeathering(material,patches,{mirror=true}={}){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  const centers=patches.map(([center,,strength])=>new THREE.Vector4(...center,strength));
  const sizes=patches.map(([,size])=>new THREE.Vector3(...size));
  material.customProgramCacheKey=()=>key+'|airframe-wear-'+patches.length+'-'+mirror;
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.wearCenters={value:centers};
    shader.uniforms.wearSizes={value:sizes};
    shader.vertexShader='varying vec3 wearPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nwearPoint=position;');
    shader.fragmentShader=`
      varying vec3 wearPoint;
      uniform vec4 wearCenters[${patches.length}];
      uniform vec3 wearSizes[${patches.length}];
    `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      if(gl_FrontFacing){
        vec3 surface=${mirror?'vec3(abs(wearPoint.x),wearPoint.yz)':'wearPoint'};
        float wear=0.0;
        for(int i=0;i<${patches.length};i++){
          vec3 p=(surface-wearCenters[i].xyz)/wearSizes[i];
          float streak=.82+.12*sin(17.0*p.y+3.0*p.z)+.06*sin(33.0*p.y);
          wear=max(wear,wearCenters[i].w*streak*(1.0-smoothstep(.14,1.0,length(p))));
        }
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.43,.36,.30),wear);
        roughnessFactor=mix(roughnessFactor,.82,wear);
      }
    `);
  };
  return material;
}

const hardware=new THREE.MeshStandardMaterial({color:0x838b8c,metalness:.55,roughness:.41});
const fittingGeometry=new THREE.CylinderGeometry(.68,1,1,12);

export function addStrutFitting(parent,foot,otherEnd,radius){
  const axis=new THREE.Vector3().subVectors(otherEnd,foot).normalize();
  const fitting=new THREE.Mesh(fittingGeometry,hardware);
  fitting.name='Tapered strut end fitting';
  fitting.position.copy(foot).addScaledVector(axis,1.2*radius);
  fitting.scale.set(1.65*radius,2.8*radius,1.65*radius);
  fitting.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis);
  parent.add(fitting);
}

export function addPanelFasteners(surface,name,points,outward,radius){
  surface.updateWorldMatrix(true,false);
  const direction=new THREE.Vector3(...outward);
  const ray=new THREE.Raycaster();
  const vertices=[],indices=[];
  for(const coordinates of points){
    const origin=new THREE.Vector3(...coordinates).addScaledVector(direction,3);
    ray.set(surface.localToWorld(origin),direction.clone().negate().transformDirection(surface.matrixWorld));
    const hit=ray.intersectObject(surface,false)[0];
    if(!hit)continue;
    const normal=hit.face.normal;
    const center=surface.worldToLocal(hit.point).addScaledVector(normal,radius*.23);
    const rotation=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),normal);
    const start=vertices.length/3;
    for(let i=0;i<6;i++){
      const angle=i*Math.PI/3;
      vertices.push(...new THREE.Vector3(Math.cos(angle)*radius,Math.sin(angle)*radius,0)
        .applyQuaternion(rotation).add(center).toArray());
      if(i>=2)indices.push(start,start+i-1,start+i);
    }
  }
  if(!indices.length)return;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const fasteners=new THREE.Mesh(geometry,hardware);
  fasteners.name=name;
  surface.add(fasteners);
}
