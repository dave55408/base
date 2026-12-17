import * as THREE from './vendor/three.module.js';
import {RUNWAYS,AIRPORT_APRONS,withinRunway,cloudrestTaxiwayAt,riverX,riverWidth} from './flight.js';

// Sample the rendered terrain's regular grid, including its triangle split.
// Decorative plants then meet the visible ground rather than floating above it.
function groundSampler(terrain){
  const nx=112,nz=140,dx=14000/nx,dz=17000/nz,heights=new Float32Array((nx+1)*(nz+1)),p=terrain.geometry.attributes.position;
  for(let i=0;i<p.count;i++){const x=Math.round((p.getX(i)+7000)/dx),z=Math.round((p.getZ(i)+9500)/dz);heights[z*(nx+1)+x]=p.getY(i);}
  return (x,z)=>{
    const u=(x+7000)/dx,v=(z+9500)/dz,ix=Math.max(0,Math.min(nx-1,Math.floor(u))),iz=Math.max(0,Math.min(nz-1,Math.floor(v))),a=heights[iz*(nx+1)+ix],b=heights[(iz+1)*(nx+1)+ix],c=heights[(iz+1)*(nx+1)+ix+1],d=heights[iz*(nx+1)+ix+1],fx=u-ix,fz=v-iz;
    return fx+fz<=1?a+(d-a)*fx+(b-a)*fz:c+(b-c)*(1-fx)+(d-c)*(1-fz);
  };
}

export function createAlpineFlowers(terrain,obstacles){
  const group=new THREE.Group();group.name='Alpine wildflowers';
  const ground=groundSampler(terrain),count=14000,positions=[],colors=[];
  function triangle(a,b,c,color){positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(...color);}
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5,b=(i+1)*Math.PI/5,ra=i%2?.075:.17,rb=(i+1)%2?.075:.17;
    triangle([0,.57,0],[Math.cos(a)*ra,.57,Math.sin(a)*ra],[Math.cos(b)*rb,.57,Math.sin(b)*rb],[1,1,1]);
  }
  for(let i=0;i<6;i++){const a=i*Math.PI/3,b=(i+1)*Math.PI/3;triangle([0,.572,0],[Math.cos(a)*.04,.572,Math.sin(a)*.04],[Math.cos(b)*.04,.572,Math.sin(b)*.04],[.54,.38,.12]);}
  const head=new THREE.BufferGeometry();head.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));head.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));head.computeVertexNormals();
  const stems=new THREE.BufferGeometry();stems.setAttribute('position',new THREE.Float32BufferAttribute([-.012,0,0,.012,0,0,-.012,.57,0,.012,0,0,.012,.57,0,-.012,.57,0,0,0,-.012,0,0,.012,0,.57,-.012,0,0,.012,0,.57,.012,0,.57,-.012,0,.16,0,.12,.30,.02,0,.27,.005],3));stems.computeVertexNormals();
  const blooms=new THREE.InstancedMesh(head,new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.9,side:THREE.DoubleSide}),count);
  const stalks=new THREE.InstancedMesh(stems,new THREE.MeshStandardMaterial({color:0x477a2e,roughness:1,side:THREE.DoubleSide}),count);
  blooms.name='Alpine flower heads';stalks.name='Alpine flower stems';group.add(stalks,blooms);
  const patches=[[-235,1010,75],[-365,1050,65],[-230,800,70],[-370,500,70],[-215,300,90],[-180,50,100],[-170,-300,110],[120,-500,130],[400,-1000,145],[-700,-500,130],[850,-1700,160],[1100,-2400,160],[1500,-3300,100],[1535,-4000,90],[1300,-4300,130],[-1400,-1600,180]];
  let seed=193401,accepted=0,attempts=0;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;},dummy=new THREE.Object3D(),color=new THREE.Color();
  while(accepted<count&&attempts++<150000){
    const [cx,cz,radius]=patches[Math.floor(random()*patches.length)],angle=random()*Math.PI*2,r=Math.sqrt(random())*radius,x=cx+Math.cos(angle)*r,z=cz+Math.sin(angle)*r;
    if(RUNWAYS.some(runway=>withinRunway(runway,x,z,-15))||cloudrestTaxiwayAt(x,z,8))continue;
    if(AIRPORT_APRONS.some(a=>Math.abs(x-a.x)<a.w/2+8&&Math.abs(z-a.z)<a.d/2+8||Math.abs(x-a.taxiX)<a.taxiW/2+8&&Math.abs(z-a.taxiZ)<a.taxiD/2+8))continue;
    if(Math.abs(x-riverX(z))<riverWidth(z)+20||obstacles.some(b=>Math.abs(x-b.x)<b.w/2+7&&Math.abs(z-b.z)<b.d/2+7))continue;
    const y=ground(x,z);if(y<18.5||y>680||Math.abs(ground(x+1,z)-y)>.6||Math.abs(ground(x,z+1)-y)>.6)continue;
    const scale=.65+random()*.7;dummy.position.set(x,y+.012,z);dummy.scale.setScalar(scale);dummy.rotation.set((random()-.5)*.15,random()*Math.PI*2,(random()-.5)*.15);dummy.updateMatrix();blooms.setMatrixAt(accepted,dummy.matrix);stalks.setMatrixAt(accepted,dummy.matrix);
    const shade=random();color.set(shade<.72?0xffd43c:shade<.94?0xfff9df:0xbe9ce9);blooms.setColorAt(accepted,color);accepted++;
  }
  for(const mesh of [blooms,stalks]){mesh.count=accepted;mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=false;mesh.receiveShadow=false;mesh.computeBoundingSphere();}
  group.userData.flowerCount=accepted;group.visible=false;return group;
}
