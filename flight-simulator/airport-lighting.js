import * as THREE from './vendor/three.module.js';
import {glowTexture} from './aircraft-lights.js';

const D=Math.PI/180;
export const AIRPORT_LIGHTING_MODES=['sunrise','sunset','night'];
// FAA-style four-box PAPI, with a nominal three-degree approach.
export const PAPI_THRESHOLD_INSET = 170;
export function papiWhiteCount(angle){return [2.5,2+50/60,3+10/60,3.5].filter(a=>angle>=a).length;}
const papiSector = Math.tan(10*D);

function keepSteadyGlowVisible(light,viewport){
  const {material,isPoints}=light;
  light.onBeforeRender=renderer=>renderer.getCurrentViewport(viewport.value);
  material.customProgramCacheKey=()=>isPoints?'steady-airport-points':'steady-airport-sprite';
  material.onBeforeCompile=shader=>{
    shader.uniforms.steadyLightViewport=viewport;
    shader.vertexShader=`uniform vec4 steadyLightViewport;
const float steadyLightMinimum = 5.0;
varying float steadyLightDepth;
`+shader.vertexShader;
    const fade='diffuseColor.a *= 1.0 - smoothstep(7000.0, 12500.0, steadyLightDepth);';
    if(isPoints){
      shader.uniforms.steadyLightWorldSize={value:material.size};
      shader.vertexShader='uniform float steadyLightWorldSize;\n varying vec3 steadyLightPoint;\n'+shader.vertexShader.replace('#include <logdepthbuf_vertex>',`
        steadyLightDepth = max(-mvPosition.z, 0.001);
        float diameter = max(steadyLightMinimum, steadyLightWorldSize * projectionMatrix[1][1] * steadyLightViewport.w / (2.0 * steadyLightDepth));
        vec2 center = steadyLightViewport.xy + (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * steadyLightViewport.zw;
        steadyLightPoint = vec3(center, diameter);
        gl_PointSize = diameter + 2.0;
        #include <logdepthbuf_vertex>
      `);
      // Sample around the projected center so the glow follows subpixel camera motion.
      shader.fragmentShader='varying float steadyLightDepth;\n varying vec3 steadyLightPoint;\n'+shader.fragmentShader.replace('#include <map_particle_fragment>',`
        diffuseColor *= texture2D(map, (gl_FragCoord.xy - steadyLightPoint.xy) / steadyLightPoint.z + 0.5);
        ${fade}
      `);
    }else{
      shader.vertexShader=shader.vertexShader.replace('vec2 alignedPosition =',`
        steadyLightDepth = max(-mvPosition.z, 0.001);
        float minimumSize = 2.0 * steadyLightDepth * steadyLightMinimum / (projectionMatrix[1][1] * steadyLightViewport.w);
        scale = max(scale, vec2(minimumSize));
        vec2 alignedPosition =
      `);
      shader.fragmentShader='varying float steadyLightDepth;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>\n${fade}`);
    }
  };
}

export function createAirportLighting(scene,airports,taxiwayExclusions=[]){
  const root=new THREE.Group();root.name='Airport lighting';scene.add(root);
  const active=new THREE.Group();active.name='Illuminated airport lamps';root.add(active);
  const papiLights=new THREE.Group();papiLights.name='PAPI guidance';root.add(papiLights);
  const texture=glowTexture(),papiTexture=glowTexture(420),fixtures=[],ends=[],papis=[],beacons=[],batches=[];
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  papiTexture.minFilter=papiTexture.magFilter=THREE.LinearFilter;
  const viewport={value:new THREE.Vector4()};
  const housingMaterial=new THREE.MeshStandardMaterial({color:0x72736a,roughness:.85});
  const white=new THREE.Color(0xfff4df),red=new THREE.Color(0xff1810),green=new THREE.Color(0x18ff50);
  function batch(name,positions,color){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    const material=new THREE.PointsMaterial({color,map:texture,size:3,transparent:true,opacity:.95,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false});
    const points=new THREE.Points(geometry,material);points.name=name;active.add(points);batches.push(points);
    keepSteadyGlowVisible(points,viewport);
  }
  function lamp(parent,name,x,y,z,color,size=5,steady=true){
    const light=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color,transparent:true,opacity:1,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}));
    light.name=name;light.position.set(x,y,z);light.scale.setScalar(size);parent.add(light);
    if(steady)keepSteadyGlowVisible(light,viewport);
    return light;
  }
  function fixture(x,y,z){fixtures.push([x,y-.12,z]);}
  function taxiPath(positions,path,y){
    for(let k=1;k<path.length;k++){
      const [ax,az]=path[k-1],[bx,bz]=path[k],length=Math.hypot(bx-ax,bz-az),steps=Math.ceil(length/18);
      for(let j=0;j<=steps;j++){
        const t=j/steps,x=THREE.MathUtils.lerp(ax,bx,t),z=THREE.MathUtils.lerp(az,bz,t);
        if(taxiwayExclusions.some(({min,max})=>x>=min.x&&x<=max.x&&z>=min.z&&z<=max.z))continue;
        positions.push(x,y,z);fixture(x,y,z);
      }
    }
  }
  for(const airport of airports){
    if(airport.surface==='dirt')continue;
    const {x,z,elevation,length,width}=airport,y=elevation+.55,edges=[],taxi=[];
    for(let along=-length/2+15;along<length/2;along+=50)for(const side of [-1,1]){
      edges.push(x+side*(width/2+1.2),y,z+along);fixture(x+side*(width/2+1.2),y,z+along);
    }
    batch(airport.name+' white runway edges',edges,white);
    // Follow the existing paved connector and apron perimeter; no blue lights on the runway.
    const home=airport.id==='cloudrest';
    const paths=home?[
      [[-329,z+234],[-358,z+234],[-358,z+165],[-478,z+165],[-478,z+405],[-358,z+405],[-358,z+256],[-329,z+256]]
    ]:[[
      [x+width/2+1,z+69],[x+30,z+69],[x+30,z-15],[x+170,z-15],[x+170,z+215],[x+30,z+215],[x+30,z+91],[x+width/2+1,z+91]
    ]];
    for(const path of paths)taxiPath(taxi,path,y);batch(airport.name+' blue taxiway edges',taxi,0x176aff);
    for(const end of [-1,1]){
      const threshold=z+end*length/2,greenRow=new THREE.Group(),redRow=new THREE.Group();active.add(greenRow,redRow);
      greenRow.name=airport.name+' green threshold '+end;redRow.name=airport.name+' red runway end '+end;
      for(let i=0;i<8;i++){
        const lx=x+(i/7-.5)*(width-4);fixture(lx,y,threshold);
        lamp(greenRow,'Green threshold light',lx,y,threshold,green);lamp(redRow,'Red runway end light',lx,y,threshold,red);
      }
      ends.push({threshold,end,greenRow,redRow});
      const pz=threshold-end*PAPI_THRESHOLD_INSET,boxes=[];
      // Read the row from outboard to inboard, with the runway-side light turning white last.
      for(let i=3;i>=0;i--){
        const px=x-end*(width/2+16+i*7);fixture(px,y,pz);
        const light=lamp(papiLights,'PAPI approach light',px,y,pz,red,6);
        // Keep the colored core visible over brightly lit pavement.
        light.material.map=papiTexture;
        light.material.blending=THREE.NormalBlending;
        light.visible=false;boxes.push(light);
      }
      papis.push({airport,end,threshold,z:pz,y,boxes,whiteCount:0});
    }
    const bx=home?-458:x+190,bz=z+(home?50:-15),by=elevation+(home?33.1:30.1);
    const pedestal=new THREE.Mesh(new THREE.CylinderGeometry(.45,.6,1.8,8),housingMaterial);pedestal.position.set(bx,by+.9,bz);root.add(pedestal);
    const head=new THREE.Group();head.name=airport.name+' rotating beacon';head.position.set(bx,by+2,bz);active.add(head);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(2.5,.5,.65),housingMaterial);head.add(arm);
    const w=lamp(head,'Airport beacon white',1.3,0,0,white,18,false);
    const g=lamp(head,'Airport beacon green',-1.3,0,0,green,18,false);
    for(const flash of [w,g])flash.material.color.multiplyScalar(1.45);
    beacons.push({head,white:w,green:g});
  }
  const housings=new THREE.InstancedMesh(new THREE.BoxGeometry(.65,.25,.65),housingMaterial,fixtures.length),dummy=new THREE.Object3D();
  housings.name='Airport light fixtures';fixtures.forEach((p,i)=>{dummy.position.set(...p);dummy.updateMatrix();housings.setMatrixAt(i,dummy.matrix);});root.add(housings);
  let elapsed=0;
  function setMode(mode){active.visible=AIRPORT_LIGHTING_MODES.includes(mode);}
  function update(dt,view,approachEye=view){
    for(const p of papis){
      const forward=p.end*(view.z-p.threshold),lateral=view.x-p.airport.x;
      const distance=Math.hypot(lateral,p.end*(view.z-p.z));
      const inSector=forward>0&&Math.abs(lateral)<forward*papiSector&&distance<6500;
      const approachDistance=Math.hypot(approachEye.x-p.airport.x,approachEye.z-p.z);
      p.whiteCount=papiWhiteCount(Math.atan2(approachEye.y-p.y,approachDistance)/D);
      p.boxes.forEach((box,i)=>{box.visible=inSector;box.material.color.copy(i<p.whiteCount?white:red);});
    }
    if(!active.visible)return;elapsed+=Math.max(0,dt);
    for(const row of ends){const approach=row.end*(view.z-row.threshold)>0;row.greenRow.visible=approach;row.redRow.visible=!approach;}
    for(const b of beacons){
      b.head.rotation.y=elapsed*Math.PI/2;
      const bearing=Math.atan2(-(view.z-b.head.position.z),view.x-b.head.position.x),alignment=Math.cos(bearing-b.head.rotation.y);
      b.white.material.opacity=Math.pow(Math.max(0,alignment),24);b.green.material.opacity=Math.pow(Math.max(0,-alignment),24);
    }
  }
  setMode('original');
  return {root,active,ends,papis,beacons,batches,setMode,update,get enabled(){return active.visible;}};
}

