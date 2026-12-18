import * as THREE from './vendor/three.module.js';
import {C150} from './aerodynamics.js';

const flexRoot=2.5;
const normalLoadTipRise=.64;
const flexExponent=2.25;

export function addMax8WingFlex(aircraft,wingGroups,mounts,halfSpan){
  const uniforms={
    max8AircraftInverse:{value:new THREE.Matrix4()},
    max8TipRise:{value:0},
  };
  const spanLength=halfSpan-flexRoot;
  const definition=`
    uniform mat4 max8AircraftInverse;
    uniform float max8TipRise;
    float max8FlexSpan(float x){
      return clamp((abs(x)-${flexRoot.toFixed(4)})/${spanLength.toFixed(4)},0.0,1.0);
    }
  `;
  function bendMaterial(material){
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader=definition+shader.vertexShader
        .replace('#include <beginnormal_vertex>',`
          #include <beginnormal_vertex>
          mat3 max8NormalFrame=mat3(max8AircraftInverse*modelMatrix);
          float max8NormalX=(max8AircraftInverse*modelMatrix*vec4(position,1.0)).x;
          float max8Slope=sign(max8NormalX)*max8TipRise*${flexExponent.toFixed(4)}
            *pow(max8FlexSpan(max8NormalX),${(flexExponent-1).toFixed(4)})/${spanLength.toFixed(4)};
          vec3 max8Normal=transpose(inverse(max8NormalFrame))*objectNormal;
          max8Normal.x-=max8Slope*max8Normal.y;
          objectNormal=transpose(max8NormalFrame)*max8Normal;
        `)
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          mat4 max8MeshToAircraft=max8AircraftInverse*modelMatrix;
          float max8SpanX=(max8MeshToAircraft*vec4(transformed,1.0)).x;
          float max8Rise=max8TipRise*pow(max8FlexSpan(max8SpanX),${flexExponent.toFixed(4)});
          transformed+=inverse(mat3(max8MeshToAircraft))*vec3(0.0,max8Rise,0.0);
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
  aircraft.updateWingFlex=(dt,state)=>{
    const load=state.aero?.lift/(state.mass*C150.gravity);
    const target=state.onGround||!Number.isFinite(load)?0:THREE.MathUtils.clamp(normalLoadTipRise*load,-.28,1.2);
    const rise=THREE.MathUtils.damp(uniforms.max8TipRise.value,target,2.7,dt);
    uniforms.max8TipRise.value=Math.abs(rise)<.001?0:rise;
    aircraft.group.updateWorldMatrix(true,false);
    uniforms.max8AircraftInverse.value.copy(aircraft.group.matrixWorld).invert();
    for(const {part,restY,weight} of tipMounts)part.position.y=restY+weight*uniforms.max8TipRise.value;
  };
}
