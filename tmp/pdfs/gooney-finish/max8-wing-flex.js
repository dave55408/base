import * as THREE from './vendor/three.module.js';
import {C150} from './aerodynamics.js';

export {addWingFlex as addMax8WingFlex};

const flexExponent=2.25;
const liftLoad=state=>state.aero?.lift/(state.mass*C150.gravity);

export function addWingFlex(aircraft,wingGroups,mounts,halfSpan,{flexRoot=2.5,normalLoadTipRise=.64,loadForState=liftLoad,maxDrop=.28,maxRise=1.2}={}){
  const uniforms={
    wingAircraftInverse:{value:new THREE.Matrix4()},
    wingTipRise:{value:0},
  };
  const spanLength=halfSpan-flexRoot;
  const definition=`
    uniform mat4 wingAircraftInverse;
    uniform float wingTipRise;
    float wingFlexSpan(float x){
      return clamp((abs(x)-${flexRoot.toFixed(4)})/${spanLength.toFixed(4)},0.0,1.0);
    }
  `;
  function bendMaterial(material){
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader=definition+shader.vertexShader
        .replace('#include <beginnormal_vertex>',`
          #include <beginnormal_vertex>
          mat3 wingNormalFrame=mat3(wingAircraftInverse*modelMatrix);
          float wingNormalX=(wingAircraftInverse*modelMatrix*vec4(position,1.0)).x;
          float wingSlope=sign(wingNormalX)*wingTipRise*${flexExponent.toFixed(4)}
            *pow(wingFlexSpan(wingNormalX),${(flexExponent-1).toFixed(4)})/${spanLength.toFixed(4)};
          vec3 wingNormal=transpose(inverse(wingNormalFrame))*objectNormal;
          wingNormal.x-=wingSlope*wingNormal.y;
          objectNormal=transpose(wingNormalFrame)*wingNormal;
        `)
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          mat4 wingMeshToAircraft=wingAircraftInverse*modelMatrix;
          float wingSpanX=(wingMeshToAircraft*vec4(transformed,1.0)).x;
          float wingRise=wingTipRise*pow(wingFlexSpan(wingSpanX),${flexExponent.toFixed(4)});
          transformed+=inverse(mat3(wingMeshToAircraft))*vec3(0.0,wingRise,0.0);
        `);
    };
    material.customProgramCacheKey=()=>definition;
    return material;
  }

  const materials=new Map(),wingGeometries=new Set();
  const depthMaterial=bendMaterial(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking}));
  const distanceMaterial=bendMaterial(new THREE.MeshDistanceMaterial());
  const flexMaterial=material=>{
    if(!materials.has(material))materials.set(material,bendMaterial(material.clone()));
    return materials.get(material);
  };
  for(const wing of wingGroups){
    wing.traverse(part=>{
      if(!part.isMesh)return;
      part.material=Array.isArray(part.material)?part.material.map(flexMaterial):flexMaterial(part.material);
      part.customDepthMaterial=depthMaterial;
      part.customDistanceMaterial=distanceMaterial;
      if(!wingGeometries.has(part.geometry)){
        if(!part.geometry.boundingSphere)part.geometry.computeBoundingSphere();
        part.geometry.boundingSphere.radius+=1.25;
        wingGeometries.add(part.geometry);
      }
    });
  }

  const tipMounts=mounts.map(part=>({
    part,restY:part.position.y,weight:Math.pow(THREE.MathUtils.clamp((Math.abs(part.position.x)-flexRoot)/spanLength,0,1),flexExponent),
  }));
  const updateOtherSurfaces=aircraft.updateWingFlex;
  aircraft.updateWingFlex=(dt,state)=>{
    updateOtherSurfaces?.(dt,state);
    const load=loadForState(state);
    const target=state.onGround||!Number.isFinite(load)?0:THREE.MathUtils.clamp(normalLoadTipRise*load,-maxDrop,maxRise);
    const rise=THREE.MathUtils.damp(uniforms.wingTipRise.value,target,2.7,dt);
    uniforms.wingTipRise.value=Math.abs(rise)<.001?0:rise;
    aircraft.group.updateWorldMatrix(true,false);
    uniforms.wingAircraftInverse.value.copy(aircraft.group.matrixWorld).invert();
    for(const {part,restY,weight} of tipMounts)part.position.y=restY+weight*uniforms.wingTipRise.value;
  };
}
