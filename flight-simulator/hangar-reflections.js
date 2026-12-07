import * as THREE from './vendor/three.module.js';

const REFLECTION_STRENGTH=.07;
const MASK_WIDTH=384;

export function createHangarReflections(renderer,hangars){
  const mask=new THREE.WebGLRenderTarget(MASK_WIDTH,MASK_WIDTH);
  const maskScene=new THREE.Scene();
  maskScene.background=new THREE.Color(0);
  const silhouette=new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,toneMapped:false});
  const reflectedCamera=new THREE.PerspectiveCamera();
  const reflectedProjection={value:new THREE.Matrix4()};
  const blurStep={value:new THREE.Vector2()};
  const direction=new THREE.Vector3(),up=new THREE.Vector3(),target=new THREE.Vector3();
  const proxies=new Map(),floorMaterials=new Set();
  let source=null;

  const floors=hangars.map(hangar=>{
    const floor=hangar.getObjectByName('Polished hangar concrete');
    if(floorMaterials.has(floor.material))floor.material=floor.material.clone();
    const material=floor.material,strength={value:0};
    floorMaterials.add(material);
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{aircraftReflection:{value:mask.texture},reflectedProjection,
        aircraftReflectionStrength:strength,aircraftReflectionBlur:blurStep});
      shader.vertexShader='uniform mat4 reflectedProjection;\nvarying vec4 reflectedPosition;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nreflectedPosition=reflectedProjection*modelMatrix*vec4(transformed,1.0);');
      shader.fragmentShader=`varying vec4 reflectedPosition;
uniform sampler2D aircraftReflection;
uniform float aircraftReflectionStrength;
uniform vec2 aircraftReflectionBlur;
`+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',`#include <colorspace_fragment>
if(aircraftReflectionStrength>0.0 && reflectedPosition.w>0.0){
  vec2 uv=reflectedPosition.xy/reflectedPosition.w*0.5+0.5;
  if(all(greaterThan(uv,vec2(0.0))) && all(lessThan(uv,vec2(1.0)))){
    float aircraftMask=0.0;
    for(int y=-1;y<=1;y++){
      for(int x=-1;x<=1;x++){
        vec2 offset=vec2(float(x),float(y));
        float weight=(2.0-abs(offset.x))*(2.0-abs(offset.y));
        aircraftMask+=weight*texture2D(aircraftReflection,uv+offset*aircraftReflectionBlur).r;
      }
    }
    gl_FragColor.rgb*=1.0-aircraftReflectionStrength*aircraftMask/16.0;
  }
}
`);
    };
    material.needsUpdate=true;
    return {bounds:new THREE.Box3().setFromObject(floor),strength};
  });

  return function renderAircraftReflection(camera,aircraft,dashboard){
    for(const floor of floors)floor.strength.value=0;
    const position=aircraft.position;
    if(camera.position.distanceToSquared(position)>90*90)return;
    const floor=floors.find(({bounds:{min,max}})=>
      position.x>min.x && position.x<max.x && position.z>min.z && position.z<max.z &&
      position.y>max.y && position.y<max.y+12 && camera.position.y>max.y);
    if(!floor)return;

    const {min,max}=floor.bounds;
    const edgeDistance=Math.min(position.x-min.x,max.x-position.x,position.z-min.z,max.z-position.z);
    const planeY=max.y;
    reflectedCamera.position.copy(camera.position);
    reflectedCamera.position.y=2*planeY-reflectedCamera.position.y;
    camera.getWorldDirection(direction);
    direction.y*=-1;
    up.setFromMatrixColumn(camera.matrixWorld,1);
    up.y*=-1;
    reflectedCamera.up.copy(up);
    reflectedCamera.lookAt(target.copy(reflectedCamera.position).add(direction));
    reflectedCamera.projectionMatrix.copy(camera.projectionMatrix);
    reflectedCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    reflectedCamera.far=camera.far;
    reflectedCamera.updateMatrixWorld();
    reflectedProjection.value.multiplyMatrices(reflectedCamera.projectionMatrix,reflectedCamera.matrixWorldInverse);

    // Reuse the visible airframe geometry so gear and controls follow the live model.
    if(source!==aircraft){
      source=aircraft;
      proxies.clear();
      maskScene.clear();
    }
    for(const proxy of proxies.values())proxy.visible=false;
    aircraft.updateMatrixWorld(true);
    for(const child of aircraft.children){
      if(child===dashboard)continue;
      child.traverseVisible(part=>{
        if(!part.isMesh)return;
        let proxy=proxies.get(part);
        if(!proxy){
          proxy=new THREE.Mesh(part.geometry,silhouette);
          proxy.matrixAutoUpdate=false;
          proxies.set(part,proxy);
          maskScene.add(proxy);
        }
        proxy.matrix.copy(part.matrixWorld);
        proxy.matrixWorldNeedsUpdate=true;
        proxy.visible=true;
      });
    }

    const height=Math.max(1,Math.round(MASK_WIDTH/camera.aspect));
    mask.setSize(MASK_WIDTH,height);
    blurStep.value.set(1.5/MASK_WIDTH,1.5/height);
    const previousTarget=renderer.getRenderTarget();
    try{
      renderer.setRenderTarget(mask);
      renderer.render(maskScene,reflectedCamera);
    }finally{
      renderer.setRenderTarget(previousTarget);
    }
    floor.strength.value=REFLECTION_STRENGTH*THREE.MathUtils.smoothstep(edgeDistance,0,2);
  };
}
