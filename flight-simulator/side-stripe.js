import * as THREE from './vendor/three.module.js';
import {bodyPoint} from './aircraft-proportions.js';

// Final airframe heights keep the painted sweep independent of the cabin warp.
const sweep=[[-3.32,-.49,0],[-3.10,-.50,.045],[-2.65,-.51,.125],[-1.85,-.56,.105],[-.95,-.64,.061],[.65,-.61,.034],[1.4,-.56,.024],[2.4,-.47,.017],[2.75,-.405,.013],[3.05,-.32,.008],[3.18,-.25,0]];
// Bare metal inset turns up into the hood and tapers out beneath the rear window.
const spear=[[-3.12,-.35,0],[-3.06,-.395,.012],[-2.90,-.535,.014],[-2.65,-.550,.014],[-1.85,-.585,.014],[-.95,-.648,.014],[.2,-.625,.012],[.65,-.610,.010],[1.05,-.583,0]];

export function addReferenceSideStripe(group,fuselage,red,metal){
  fuselage.updateMatrixWorld(true);
  for(const side of [-1,1])for(const [profile,material,offset,name] of [[sweep,red,.0025,'Swept red side stripe'],[spear,metal,.012,'Metal inset in side stripe']]){
    const vertices=[],uv=[],indices=[],samples=[],across=32;
    for(let j=0;j<profile.length-1;j++){
      const a=profile[j],b=profile[j+1],steps=Math.max(2,Math.ceil((b[0]-a[0])/.025));
      for(let i=0;i<steps;i++){const t=i/steps;samples.push(a.map((v,k)=>v+(b[k]-v)*t));}
    }
    samples.push(profile.at(-1));
    for(const [z,center,width] of samples)for(let row=0;row<=across;row++){
      const edge=-1+2*row/across;
      const zero=bodyPoint([0,0,z])[1],scale=bodyPoint([0,1,z])[1]-zero,y=(center+edge*width-zero)/scale;
      const hit=new THREE.Raycaster(new THREE.Vector3(side*2,y,z),new THREE.Vector3(-side,0,0)).intersectObject(fuselage,false)[0];
      if(!hit)throw new Error('Side stripe lies outside fuselage at '+z);
      vertices.push(hit.point.x+side*offset,y,z);uv.push(hit.uv.x,hit.uv.y);
    }
    for(let i=0;i<samples.length-1;i++)for(let row=0;row<across;row++){const a=i*(across+1)+row,b=a+across+1;indices.push(a,a+1,b,a+1,b+1,b);}
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
    const paint=material.clone();paint.side=THREE.DoubleSide;
    const stripe=new THREE.Mesh(geometry,paint);stripe.name=name;stripe.userData.noShadow=true;group.add(stripe);
  }
}

export function addRedCowling(group,fuselage,red){
  const boundary=[[-3.4,-.59],[-3.05,-.56],[-1.85,-.665]].map(([z,height])=>{
    const zero=bodyPoint([0,0,z])[1],scale=bodyPoint([0,1,z])[1]-zero;
    return new THREE.Vector2(z,(height-zero)/scale);
  });
  for(const source of [fuselage]){
    const geometry=source.geometry.clone();
    geometry.setAttribute('paintSourcePosition',geometry.attributes.position.clone());
    // Offset against the finished hull after the airframe proportions are applied.
    const material=red.clone();material.side=THREE.DoubleSide;
    material.polygonOffset=true;material.polygonOffsetFactor=-2;material.polygonOffsetUnits=-2;
    material.onBeforeCompile=shader=>{
      shader.uniforms.cowlingBoundary={value:boundary};
      shader.vertexShader='attribute vec3 paintSourcePosition; varying vec3 cowlingPosition;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncowlingPosition=paintSourcePosition;');
      shader.fragmentShader='varying vec3 cowlingPosition; uniform vec2 cowlingBoundary[3];\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
        float z=cowlingPosition.z;
        vec2 a=z< cowlingBoundary[1].x?cowlingBoundary[0]:cowlingBoundary[1];
        vec2 b=z< cowlingBoundary[1].x?cowlingBoundary[1]:cowlingBoundary[2];
        float edge=mix(a.y,b.y,clamp((z-a.x)/(b.x-a.x),0.0,1.0));
        if(z> -1.85 || cowlingPosition.y<edge)discard;
      `);
    };
    material.customProgramCacheKey=()=> 'red-cowling-wrap-v1';
    const paint=new THREE.Mesh(geometry,material);paint.name='Red painted hood';paint.userData.noShadow=true;group.add(paint);
  }
}
