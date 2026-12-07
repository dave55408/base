import * as THREE from './vendor/three.module.js';
import {glowTexture} from './aircraft-lights.js';

const D=Math.PI/180;
export const AIRPORT_LIGHTING_MODES=['sunrise','sunset','night'];
// FAA-style four-box PAPI, with a nominal three-degree approach.
export const PAPI_THRESHOLD_INSET = 170;
export function papiWhiteCount(angle){return [2.5,2+50/60,3+10/60,3.5].filter(a=>angle>=a).length;}

export function createAirportLighting(scene,airports,taxiwayExclusions=[]){
  const root=new THREE.Group();root.name='Airport lighting';scene.add(root);
  const active=new THREE.Group();active.name='Illuminated airport lamps';root.add(active);
  const texture=glowTexture(),fixtures=[],ends=[],papis=[],beacons=[],batches=[];
  const housingMaterial=new THREE.MeshStandardMaterial({color:0x72736a,roughness:.85});
  const white=new THREE.Color(0xfff4df),red=new THREE.Color(0xff1810),green=new THREE.Color(0x18ff50);
  function batch(name,positions,color){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    for(const [size,opacity] of [[4.5,.95],[.75,1]]){
      const points=new THREE.Points(geometry,new THREE.PointsMaterial({color,map:texture,size,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}));points.name=name;active.add(points);batches.push(points);
    }
  }
  function lamp(parent,name,x,y,z,color,size=5){
    const light=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,color,transparent:true,opacity:1,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,fog:false}));
    light.name=name;light.position.set(x,y,z);light.scale.setScalar(size);parent.add(light);return light;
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
      for(let i=0;i<4;i++){
        const px=x-end*(width/2+16+i*7);fixture(px,y,pz);
        boxes.push(lamp(active,'PAPI approach light',px,y,pz,red,6));
      }
      papis.push({airport,end,threshold,z:pz,y,boxes,whiteCount:0});
    }
    const bx=home?-458:x+190,bz=z+(home?50:-15),by=elevation+(home?33.1:30.1);
    const pedestal=new THREE.Mesh(new THREE.CylinderGeometry(.45,.6,1.8,8),housingMaterial);pedestal.position.set(bx,by+.9,bz);root.add(pedestal);
    const head=new THREE.Group();head.name=airport.name+' rotating beacon';head.position.set(bx,by+2,bz);active.add(head);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(2.5,.5,.65),housingMaterial);head.add(arm);
    const w=lamp(head,'Airport beacon white',1.3,0,0,white,18);
    const g=lamp(head,'Airport beacon green',-1.3,0,0,green,18);
    for(const flash of [w,g])flash.material.color.multiplyScalar(1.45);
    beacons.push({head,white:w,green:g});
  }
  const housings=new THREE.InstancedMesh(new THREE.BoxGeometry(.65,.25,.65),housingMaterial,fixtures.length),dummy=new THREE.Object3D();
  housings.name='Airport light fixtures';fixtures.forEach((p,i)=>{dummy.position.set(...p);dummy.updateMatrix();housings.setMatrixAt(i,dummy.matrix);});root.add(housings);
  let elapsed=0;
  function setMode(mode){active.visible=AIRPORT_LIGHTING_MODES.includes(mode);}
  function update(dt,view){
    if(!active.visible)return;elapsed+=Math.max(0,dt);
    for(const row of ends){const approach=row.end*(view.z-row.threshold)>0;row.greenRow.visible=approach;row.redRow.visible=!approach;}
    for(const p of papis){
      const forward=p.end*(view.z-p.z),distance=Math.hypot(view.x-p.airport.x,forward);
      const inSector=p.end*(view.z-p.threshold)>0&&Math.abs(view.x-p.airport.x)<forward*Math.tan(12*D)&&distance<6500;
      p.whiteCount=papiWhiteCount(Math.atan2(view.y-p.y,distance)/D);
      p.boxes.forEach((box,i)=>{box.visible=inSector;box.material.color.copy(i<p.whiteCount?white:red);});
    }
    for(const b of beacons){
      b.head.rotation.y=elapsed*Math.PI/2;
      const bearing=Math.atan2(-(view.z-b.head.position.z),view.x-b.head.position.x),alignment=Math.cos(bearing-b.head.rotation.y);
      b.white.material.opacity=Math.pow(Math.max(0,alignment),24);b.green.material.opacity=Math.pow(Math.max(0,-alignment),24);
    }
  }
  setMode('original');
  return {root,active,ends,papis,beacons,batches,setMode,update,get enabled(){return active.visible;}};
}

