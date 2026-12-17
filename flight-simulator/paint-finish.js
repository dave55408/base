import * as THREE from './vendor/three.module.js';
import {HULL_PATTERN} from './hull-pattern.js';
import {controlRibLayout} from './rounded-wing.js';

export const AIRCRAFT_PAINT_OPACITY=.8;

export function createBareMetalFinish(){
  let roughnessMap=null,bumpMap=null;
  if(typeof document!=='undefined'){
    const grain=document.createElement('canvas');
    grain.width=grain.height=256;
    const context=grain.getContext('2d'),pixels=context.createImageData(256,256);
    let seed=8721;
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const i=(y*256+x)*4,value=220+Math.round((seed/4294967296-.5)*18+Math.sin(y*.24)*5);
      pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;
      pixels.data[i+3]=255;
    }
    context.putImageData(pixels,0,0);
    roughnessMap=new THREE.CanvasTexture(grain);
    roughnessMap.wrapS=roughnessMap.wrapT=THREE.RepeatWrapping;
    roughnessMap.repeat.set(5,2);
    roughnessMap.anisotropy=4;
    bumpMap=roughnessMap.clone();
    bumpMap.needsUpdate=true;
  }
  return {metalness:.82,roughness:.19,roughnessMap,bumpMap,bumpScale:.00055,envMapIntensity:2.05,
    userData:{cessnaEnvironment:true}};
}

export function createRivetedMetalTexture(){
  const texture=new THREE.Texture();
  texture.name='Supplied repeating riveted hull image';
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(8,5);
  texture.anisotropy=8;
  // Use the embedded swatch in the standalone file build as well as on HTTP.
  if(typeof Image!=='undefined'){
    const image=new Image();
    image.onload=()=>{
      const canvas=document.createElement('canvas');
      canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
      const context=canvas.getContext('2d');
      context.fillStyle='#bfc2c1';
      context.fillRect(0,0,canvas.width,canvas.height);
      context.globalAlpha=.7;
      context.drawImage(image,0,0);
      texture.image=canvas;
      texture.needsUpdate=true;
    };
    image.src=HULL_PATTERN;
  }
  return texture;
}

export function addCessnaSceneryLighting(material,tint){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  const coat=material.userData.cessnaCoat;
  const polished=material.userData.cessnaEnvironment;
  const neutralControlReflections=material.userData.neutralCessnaControlReflections;
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.cessnaCoat={value:coat};
    if(polished){
      shader.uniforms.cessnaDaylightContrast=tint.contrast;
      shader.uniforms.cessnaReflectionGain=tint.reflectionGain;
      shader.fragmentShader='uniform float cessnaCoat,cessnaDaylightContrast,cessnaReflectionGain;\n'+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
// The clear finish samples the same sky as the underlying airframe.
#ifdef USE_ENVMAP
if(gl_FrontFacing){
  float viewAngle=clamp(dot(geometryNormal,geometryViewDir),0.0,1.0);
  float reflectance=cessnaCoat*(0.075+0.68*pow(1.0-viewAngle,4.0));
  vec3 coatReflection=getIBLRadiance(geometryViewDir,geometryNormal,0.19);
  reflectedLight.indirectDiffuse*=1.0-reflectance;
  reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,coatReflection,reflectance);
  // Roll off the strongest sky reflections so the metal finish keeps its detail.
  float reflectedLuma=dot(reflectedLight.indirectSpecular,vec3(.2126,.7152,.0722));
  float glare=smoothstep(.18,.85,reflectedLuma);
  reflectedLight.indirectSpecular*=cessnaReflectionGain*(1.0-.68*cessnaDaylightContrast*glare);
}
#endif
`).replace('#include <opaque_fragment>',`
if(cessnaDaylightContrast>0.0){
  // Deepen the softer tones without brightening highlights or changing their hue.
  float airframeLuma=dot(outgoingLight,vec3(.2126,.7152,.0722));
  float shade=1.0-smoothstep(.16,.95,airframeLuma);
  outgoingLight*=1.0-cessnaDaylightContrast*(.32+.68*shade);
}
#include <opaque_fragment>
`);
      if(neutralControlReflections){
        shader.uniforms.cessnaControlNeutrality=tint.controlReflectionNeutrality;
        shader.fragmentShader='uniform float cessnaControlNeutrality;\n'+shader.fragmentShader.replace('#include <aomap_fragment>',`
// Desaturate the terrain reflected in the silver controls in low light.
float controlReflectionLuma=dot(reflectedLight.indirectSpecular,vec3(.2126,.7152,.0722));
reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,vec3(controlReflectionLuma),cessnaControlNeutrality);
#include <aomap_fragment>
`);
      }
      return;
    }
    Object.assign(shader.uniforms,{cessnaAtmosphere:tint.atmosphere,cessnaHorizon:{value:tint.horizon},
      cessnaZenith:{value:tint.zenith},cessnaSunGlow:{value:tint.sunGlow},cessnaSunDirection:{value:tint.sunDirection}});
    shader.fragmentShader=`uniform float cessnaCoat,cessnaAtmosphere;
uniform vec3 cessnaHorizon,cessnaZenith,cessnaSunGlow,cessnaSunDirection;
`+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
if(cessnaAtmosphere>0.0 && gl_FrontFacing){
  vec3 reflectedSky=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
  vec3 skyColor=mix(cessnaHorizon,cessnaZenith,smoothstep(0.03,0.78,reflectedSky.y));
  float sunGlow=smoothstep(0.25,0.98,dot(reflectedSky,cessnaSunDirection));
  skyColor=mix(skyColor,cessnaSunGlow,sunGlow*0.55);
  float skyVisibility=mix(0.22,1.0,smoothstep(-0.35,0.2,reflectedSky.y));
  float viewAngle=clamp(dot(geometryNormal,geometryViewDir),0.0,1.0);
  float fresnel=0.27+0.61*pow(1.0-viewAngle,3.0);
  reflectedLight.indirectSpecular+=skyColor*(cessnaAtmosphere*cessnaCoat*fresnel*skyVisibility);
}
`);
  };
  material.customProgramCacheKey=()=>key+(polished?'-cessna-environment-coat':'-cessna-scenery-coat')+(neutralControlReflections?'-neutral-controls':'');
  material.needsUpdate=true;
}

// Shade the rib lines on the panel itself so they stay visible at grazing angles.
export function addControlSurfaceRibs(material, geometry, planform) {
  const {first, spacing, count, halfWidth}=controlRibLayout(geometry);
  const position=geometry.attributes.position;
  const coordinates=new Float32Array(position.count*4);
  const chordAtSpan=new Map();
  if(!planform){
    // The elevator loft changes taper at the root. Use each mesh station's actual chord.
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),z=position.getZ(i),bounds=chordAtSpan.get(x);
      if(bounds){bounds[0]=Math.min(bounds[0],z);bounds[1]=Math.max(bounds[1],z);}
      else chordAtSpan.set(x,[z,z]);
    }
  }
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    let front,back;
    if(planform){
      const [[rootX,rootFront],[tipX,tipFront],[,tipBack],[,rootBack]]=planform;
      const span=THREE.MathUtils.clamp((x-rootX)/(tipX-rootX),0,1);
      front=THREE.MathUtils.lerp(rootFront,tipFront,span);
      back=THREE.MathUtils.lerp(rootBack,tipBack,span);
    }else [front,back]=chordAtSpan.get(x);
    coordinates.set([x,z,front,back],i*4);
  }
  geometry.setAttribute('controlRibPosition',new THREE.BufferAttribute(coordinates,4));
  material.onBeforeCompile=shader=>{
    shader.uniforms.controlRibLayout={value:new THREE.Vector4(first,spacing,count,halfWidth)};
    shader.vertexShader='attribute vec4 controlRibPosition; varying vec4 vControlRibPosition;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvControlRibPosition=controlRibPosition;');
    shader.fragmentShader=`varying vec4 vControlRibPosition;
uniform vec4 controlRibLayout;
`+shader.fragmentShader.replace('#include <opaque_fragment>',`
  float chord=(vControlRibPosition.y-vControlRibPosition.z)/max(vControlRibPosition.w-vControlRibPosition.z,0.0001);
  float ribPhase=(vControlRibPosition.x-controlRibLayout.x)/controlRibLayout.y;
  float ribNumber=floor(ribPhase+0.5);
  float ribDistance=abs(ribPhase-ribNumber)*controlRibLayout.y;
  float filterWidth=max(fwidth(vControlRibPosition.x),0.0005);
  float halfWidth=controlRibLayout.w;
  float coverage=(clamp(ribDistance+0.5*filterWidth,-halfWidth,halfWidth)-
    clamp(ribDistance-0.5*filterWidth,-halfWidth,halfWidth))/filterWidth;
  coverage*=step(0.0,ribNumber)*(1.0-step(controlRibLayout.z,ribNumber));
  coverage*=smoothstep(0.055,0.075,chord)*(1.0-smoothstep(0.915,0.94,chord));
  outgoingLight*=1.0-0.35*coverage;
  #include <opaque_fragment>
`);
  };
  material.customProgramCacheKey=()=> 'cessna-control-surface-ribs';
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
    material.userData.cessnaCoat=.65;material.userData.cessnaEnvironment=true;
    if(!material.userData.solidPaint){
      const color=material.color.getHex();let texture=textures.get(color);
      if(!texture){texture=new THREE.Texture();texture.name='80% red paint over metal';texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.copy(hullMaterial.map.repeat);texture.anisotropy=8;textures.set(color,texture);}
      material.userData.paintColor=color;material.userData.paintOpacity=AIRCRAFT_PAINT_OPACITY;
      material.map=texture;material.color.set(0xffffff);
    }
    material.transparent=!!material.userData.paintEdgeBlend;material.opacity=1;material.metalness=.4;material.roughness=.24;material.envMapIntensity=1.05;
  }
  if(typeof Image!=='undefined'){
    const image=new Image();image.onload=()=>{
      const metal=document.createElement('canvas');metal.width=image.naturalWidth;metal.height=image.naturalHeight;const m=metal.getContext('2d');m.fillStyle='#bfc2c1';m.fillRect(0,0,metal.width,metal.height);m.globalAlpha=.7;m.drawImage(image,0,0);
      for(const [color,texture] of textures){const canvas=document.createElement('canvas');canvas.width=metal.width;canvas.height=metal.height;const c=canvas.getContext('2d');c.fillStyle='#'+color.toString(16).padStart(6,'0');c.fillRect(0,0,canvas.width,canvas.height);c.globalAlpha=1-AIRCRAFT_PAINT_OPACITY;c.drawImage(metal,0,0);texture.image=canvas;texture.needsUpdate=true;}
    };image.src=HULL_PATTERN;
  }
}
