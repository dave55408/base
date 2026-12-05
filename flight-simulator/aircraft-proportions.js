import * as THREE from './vendor/three.module.js';

// Geometry-only reshape measured against the supplied three-view drawing.
// Original UVs and material assignments are deliberately retained.
const stations=[
  [-3.4,-3.4,.49,-.43,.75,-.18],[-3.05,-3.05,.58,-.56,.80,-.35],
  [-1.85,-2.70,.65,-.63,.83,-.40],[-.95,-1.80,1.22,-.64,1.22,-.40],
  [.2,-.65,1.22,-.61125,1.205625,-.3928125],
  [.65,-.20,1.22,-.60,1.20,-.39],[1.4,.55,.63,-.44,1.12,-.32],
  [3.8,3.62,.20,-.10,.84,.08],
  // End the fixed tailcone ahead of the moving rudder, below the stabilizer.
  [4.10,3.84,.172,-.074,.83,.23]
];
// A single rising keel line runs from behind the main gear to the tailcone.
for(const station of stations)if(station[0]>=.2)station[5]=-.3928125+(station[1]+.65)/5.25*(.35+.3928125);
export function bodyPoint([x,y,z]){
  let i=stations.findIndex((s,i)=>i<stations.length-1&&z<=stations[i+1][0]);
  if(i<0)i=stations.length-2;
  const a=stations[i],b=stations[i+1],t=(z-a[0])/(b[0]-a[0]),mix=k=>a[k]+(b[k]-a[k])*t;
  const oldTop=mix(2),oldBottom=mix(3),top=mix(4),bottom=mix(5);
  return [x*.9,bottom+(y-oldBottom)/(oldTop-oldBottom)*(top-bottom)-1.12,mix(1)];
}
// Shared centerline, halfway between the previous hub and inlet heights.
export const NOSE_CENTER_HEIGHT=(-.51+bodyPoint([0,.035,-3.4])[1])/2;
const noseZero=bodyPoint([0,0,-3.4])[1],noseScale=bodyPoint([0,1,-3.4])[1]-noseZero;
export const INLET_SOURCE_CENTER=(NOSE_CENTER_HEIGHT-noseZero)/noseScale;

export const wingPoint=([x,y,z])=>[x,y-1.12,-1.98+(z+.95)*1.12];
export const stabilizerPoint=([x,y,z])=>[x*.92,y-.48,3.05+(z-3.22)*.92];
export const finPoint=([x,y,z])=>[x*.9,-.48+(y-.15)*.96,2.94+(z-3.05)*.85];

export function applyReferenceProportions(aircraft){
  const {group,propeller,flaps,ailerons,elevators,rudder,wheels}=aircraft;
  const sourceHinge=rudder.position.clone(),sourceAxis=aircraft.rudderAxis.clone();
  const wingRoots=new Set([...flaps,...ailerons]),tailRoots=new Set(elevators),records=[];
  group.updateMatrixWorld(true);
  function contains(roots,part){for(let p=part;p&&p!==group;p=p.parent)if(roots.has(p))return true;return false;}
  function around(center,target,scale){return point=>point.map((v,i)=>target[i]+(v-center[i])*scale[i]);}
  function rodMapper(ends){
    const [a,b]=ends.map(v=>new THREE.Vector3(...v));let aa,bb;
    if(ends[0][1]===-.46){aa=bodyPoint(ends[0]);bb=wingPoint(ends[1]);bb[2]=ends[1][2]<0?-.58:-.49;}
    else{aa=bodyPoint(ends[0]);bb=[ends[1][0],ends[1][0]===0?-1.78:-1.73,ends[1][0]===0?-2.87:-1.03];}
    aa=new THREE.Vector3(...aa);bb=new THREE.Vector3(...bb);
    const oldDirection=b.clone().sub(a),newDirection=bb.clone().sub(aa),ratio=newDirection.length()/oldDirection.length();
    oldDirection.normalize();newDirection.normalize();const rotation=new THREE.Quaternion().setFromUnitVectors(oldDirection,newDirection);
    const oldMiddle=a.clone().add(b).multiplyScalar(.5),newMiddle=aa.clone().add(bb).multiplyScalar(.5);
    return point=>{const v=new THREE.Vector3(...point).sub(oldMiddle),along=v.dot(oldDirection);return v.addScaledVector(oldDirection,-along).applyQuaternion(rotation).addScaledVector(newDirection,along*ratio).add(newMiddle).toArray();};
  }
  group.traverse(part=>{
    if(part===group)return;
    const center=new THREE.Vector3().setFromMatrixPosition(part.matrixWorld).toArray();let map=bodyPoint;
    if(contains(new Set([propeller]),part))map=around([0,.02,-3.52],[0,NOSE_CENTER_HEIGHT,-3.52],[.75,.75,.75]);
    else if(part.userData.rodEnds&&[-.46,-.48].includes(part.userData.rodEnds[0][1]))map=rodMapper(part.userData.rodEnds);
    else if(contains(wingRoots,part)||['Tapered high wing','Left red wingtip','Right red wingtip','Wingtip light'].includes(part.name))map=wingPoint;
    else if(contains(tailRoots,part)||part.name==='Horizontal stabilizer')map=stabilizerPoint;
    else if(contains(new Set([rudder]),part)||['Swept vertical tail','Red vertical tail tip','Rudder hinge seam'].includes(part.name))map=finPoint;
    else if(wheels.includes(part)||part.name==='Wheel hub')map=around(center,[center[0],center[2]<0?-1.85:-1.80,center[2]<0?-2.87:-1.03],[.60,.53,.53]);
    else if(/wheel fairing/i.test(part.name))map=around(center,[center[0],center[2]<0?-1.76:-1.69,center[2]<0?-2.87:-1.03],[.60,.60,.60]);
    else if(part.name==='Metal panel seams')map=p=>Math.abs(p[0])>.75&&p[1]>1.25?wingPoint(p):p[2]>3.6&&p[1]>.3?finPoint(p):bodyPoint(p);
    records.push({part,map,oldMatrix:part.matrixWorld.clone(),center});
  });
  const fuselage=group.getObjectByName('Tapered fuselage');
  fuselage.geometry.setAttribute('originalCabinPosition',fuselage.geometry.attributes.position.clone());
  // Move pivots first, then bake the new shapes back into each part's own frame.
  // This keeps moving surfaces attached to their existing animated hinges.
  for(const {part,map,center} of records){
    const target=new THREE.Vector3(...map(center));part.parent.worldToLocal(target);part.position.copy(target);part.updateMatrixWorld(true);
  }
  for(const {part,map,oldMatrix} of records){
    if(!part.geometry)continue;
    const positions=part.geometry.attributes.position,inverse=part.matrixWorld.clone().invert(),point=new THREE.Vector3();
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i).applyMatrix4(oldMatrix);point.set(...map(point.toArray())).applyMatrix4(inverse);positions.setXYZ(i,point.x,point.y,point.z);
    }
    positions.needsUpdate=true;
    if(part.isMesh)part.geometry.computeVertexNormals();
    part.geometry.computeBoundingBox();part.geometry.computeBoundingSphere();
  }
  // Fit painted skins to the final hull, rather than offsetting before its warp.
  // This keeps the paint outside every nose facet and avoids gray breakthrough.
  group.updateMatrixWorld(true);
  const hullPositions=fuselage.geometry.attributes.position,hullNormals=fuselage.geometry.attributes.normal;
  group.traverse(part=>{
    const hood=part.name==='Red painted hood',stripe=part.name==='Swept red side stripe',inset=part.name==='Metal inset in side stripe';
    if(!hood&&!stripe&&!inset)return;
    const positions=part.geometry.attributes.position,inverse=part.matrixWorld.clone().invert(),point=new THREE.Vector3(),normal=new THREE.Vector3();
    for(let i=0;i<positions.count;i++){
      if(hood){
        point.fromBufferAttribute(hullPositions,i).applyMatrix4(fuselage.matrixWorld);
        normal.fromBufferAttribute(hullNormals,i).transformDirection(fuselage.matrixWorld);
        point.addScaledVector(normal,.003);
      }else{
        point.fromBufferAttribute(positions,i).applyMatrix4(part.matrixWorld);
        const side=Math.sign(point.x)||1,ray=new THREE.Raycaster(new THREE.Vector3(side*3,point.y,point.z),new THREE.Vector3(-side,0,0)),hit=ray.intersectObject(fuselage,false)[0];
        if(!hit)throw new Error('Paint no longer fits the finished fuselage');
        normal.copy(hit.face.normal).transformDirection(fuselage.matrixWorld);
        point.copy(hit.point).addScaledVector(normal,inset?.008:.002);
      }
      point.applyMatrix4(inverse);positions.setXYZ(i,point.x,point.y,point.z);
    }
    positions.needsUpdate=true;part.geometry.computeVertexNormals();part.geometry.computeBoundingBox();part.geometry.computeBoundingSphere();
  });
  const hingeA=new THREE.Vector3(...finPoint(sourceHinge.toArray())),hingeB=new THREE.Vector3(...finPoint(sourceHinge.clone().add(sourceAxis).toArray()));
  aircraft.rudderAxis.copy(hingeB.sub(hingeA).normalize());
  aircraft.bodyPoint=bodyPoint;aircraft.reference={wingPoint,stabilizerPoint,finPoint};
  group.updateMatrixWorld(true);
  return aircraft;
}
