import * as THREE from './vendor/three.module.js';

// Geometry-only reshape measured against the supplied three-view drawing.
// Original UVs and material assignments are deliberately retained.
const tailShift=.43;
export const FIN_HEIGHT_SCALE=.91;
export const CABIN_KEEL_BREAK=[-.40,.723125,1.22,-.62625];
const cabinKeelZ=-1.25,cabinKeel=-.265,tailKeelZ=3.887+tailShift,tailKeel=.249;
const bellyFraction=.30;
const stations=[
  [-3.4,-3.4,.49,-.43,.75,-.18,-.18],[-3.05,-3.05,.58,-.56,.80,-.35,-.292],
  [-1.85,-2.70,.65,-.63,.802,-.40,-.287],[-1.70,-2.55,.67,-.632,.803,-.40,-.275],[-.95,-1.80,1.22,-.64,1.22,-.40,cabinKeel],
  [CABIN_KEEL_BREAK[0],cabinKeelZ,CABIN_KEEL_BREAK[2],CABIN_KEEL_BREAK[3],1.213125,-.3965625],
  [.2,-.65,1.22,-.61125,1.205625,-.3928125],
  [.65,-.20,1.22,-.60,1.20,-.39],[1.4,.55,.63,-.44,1.12,-.32],
  [3.8,3.68+tailShift,.20,-.10,.84,.08],
  // End the fixed tailcone ahead of the moving rudder.
  [4.10,tailKeelZ,.172,-.074,.83,.23]
];
// The traced belly eases into a shallower, straight rise from the cabin to the tail.
for(const station of stations){
  if(station[0]>=.2)station[5]=-.3928125+(station[1]+.65)/(5.25*(4.49+tailShift)/4.49)*(.35+.3928125);
  if(station[1]>=cabinKeelZ)station[6]=THREE.MathUtils.lerp(cabinKeel,tailKeel,(station[1]-cabinKeelZ)/(tailKeelZ-cabinKeelZ));
}
function bodyStationAt(z){
  let i=stations.findIndex((s,i)=>i<stations.length-1&&z<=stations[i+1][0]);
  if(i<0)i=stations.length-2;
  const a=stations[i],b=stations[i+1],t=(z-a[0])/(b[0]-a[0]);
  return k=>a[k]+(b[k]-a[k])*t;
}
export function bodyPoint([x,y,z]){
  const mix=bodyStationAt(z);
  const oldTop=mix(2),oldBottom=mix(3),top=mix(4),bottom=mix(5);
  const fraction=(y-oldBottom)/(oldTop-oldBottom);
  const bellyLift=(mix(6)-bottom)*THREE.MathUtils.clamp(1-fraction/bellyFraction,0,1);
  return [x*.9,bottom+fraction*(top-bottom)+bellyLift-1.12,mix(1)];
}
export function bodySourceYAt(z,finishedY){
  const mix=bodyStationAt(z),bottom=mix(5),keel=mix(6),span=mix(4)-bottom;
  const bellyTop=bottom+bellyFraction*span,height=finishedY+1.12;
  let fraction=(height-bottom)/span;
  if(height<=keel)fraction=(height-keel)/span;
  else if(height<bellyTop)fraction=bellyFraction*(height-keel)/(bellyTop-keel);
  return THREE.MathUtils.lerp(mix(3),mix(2),fraction);
}
export function bodySourceZAt(z){
  let i=stations.findIndex((s,i)=>i<stations.length-1&&z<=stations[i+1][1]);
  if(i<0)i=stations.length-2;
  const a=stations[i],b=stations[i+1];
  return THREE.MathUtils.lerp(a[0],b[0],(z-a[1])/(b[1]-a[1]));
}
// Shared centerline, halfway between the previous hub and inlet heights.
export const NOSE_CENTER_HEIGHT=(-.51+bodyPoint([0,.035,-3.4])[1])/2;
const noseZero=bodyPoint([0,0,-3.4])[1],noseScale=bodyPoint([0,1,-3.4])[1]-noseZero;
export const INLET_SOURCE_CENTER=(NOSE_CENTER_HEIGHT-noseZero)/noseScale;
export const CESSNA_PROPELLER_Z=-3.52;
export const CESSNA_PROPELLER_SCALE=.75;

export const CESSNA_WING_CHORD_SCALE=1.12;
export const wingPoint=([x,y,z])=>[x,y-1.12,-1.98+(z+.95)*CESSNA_WING_CHORD_SCALE];
export const stabilizerPoint=([x,y,z])=>[x*.975,y-.67,3.05+(z-3.22)*.92+tailShift+.03];
export const finPoint=([x,y,z])=>[x*.9,-.48+(y-.15)*FIN_HEIGHT_SCALE,2.94+(z-3.05)*.85+tailShift];

export function applyReferenceProportions(aircraft){
  const {group,propeller,flaps,ailerons,elevators,rudder,wheels}=aircraft;
  const sourceHinge=rudder.position.clone(),sourceAxis=aircraft.rudderAxis.clone();
  const wingRoots=new Set([...flaps,...ailerons]),tailRoots=new Set([...elevators,group.getObjectByName('Horizontal stabilizer')]),records=[];
  group.updateMatrixWorld(true);
  function contains(roots,part){for(let p=part;p&&p!==group;p=p.parent)if(roots.has(p))return true;return false;}
  function around(center,target,scale){return point=>point.map((v,i)=>target[i]+(v-center[i])*scale[i]);}
  function rodMapper(ends,wingStrut){
    const [a,b]=ends.map(v=>new THREE.Vector3(...v));
    const aa=new THREE.Vector3(...bodyPoint(ends[0]));
    const bb=wingStrut?new THREE.Vector3(...wingPoint(ends[1]))
      :new THREE.Vector3(b.x,b.x===0?-1.78:-1.73,b.x===0?-2.87:-1.03);
    const oldDirection=b.clone().sub(a),newDirection=bb.clone().sub(aa),ratio=newDirection.length()/oldDirection.length();
    oldDirection.normalize();newDirection.normalize();const rotation=new THREE.Quaternion().setFromUnitVectors(oldDirection,newDirection);
    const oldMiddle=a.clone().add(b).multiplyScalar(.5),newMiddle=aa.clone().add(bb).multiplyScalar(.5);
    return point=>{const v=new THREE.Vector3(...point).sub(oldMiddle),along=v.dot(oldDirection);return v.addScaledVector(oldDirection,-along).applyQuaternion(rotation).addScaledVector(newDirection,along*ratio).add(newMiddle).toArray();};
  }
  group.traverse(part=>{
    if(part===group)return;
    const center=new THREE.Vector3().setFromMatrixPosition(part.matrixWorld).toArray();let map=bodyPoint;
    if(contains(new Set([propeller]),part)){
      const z=CESSNA_PROPELLER_Z,scale=CESSNA_PROPELLER_SCALE;
      map=around([0,.02,z],[0,NOSE_CENTER_HEIGHT,z],[scale,scale,scale]);
    }
    else if(part.userData.rodEnds)map=rodMapper(part.userData.rodEnds,part.userData.wingStrut);
    else if(contains(wingRoots,part)||['Tapered high wing','Left red wingtip','Right red wingtip','Wingtip light'].includes(part.name))map=wingPoint;
    else if(contains(tailRoots,part))map=stabilizerPoint;
    else if(contains(new Set([rudder]),part)||['Swept vertical tail','Red vertical tail tip'].includes(part.name))map=finPoint;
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
    if(part.geometry.userData.windshieldGrid){
      // Sample wider tangents so the wraparound glass reflects as one continuous pane.
      const {rows,columns}=part.geometry.userData.windshieldGrid,stride=columns+1;
      const normals=part.geometry.attributes.normal;
      const across=new THREE.Vector3(),up=new THREE.Vector3(),sample=new THREE.Vector3();
      for(let row=0;row<=rows;row++)for(let col=0;col<=columns;col++){
        across.fromBufferAttribute(positions,row*stride+Math.min(columns,col+3))
          .sub(sample.fromBufferAttribute(positions,row*stride+Math.max(0,col-3)));
        up.fromBufferAttribute(positions,Math.min(rows,row+3)*stride+col)
          .sub(sample.fromBufferAttribute(positions,Math.max(0,row-3)*stride+col));
        up.cross(across).normalize();
        normals.setXYZ(row*stride+col,up.x,up.y,up.z);
      }
    }
    if(part.userData.windowBezel){
      // The tube duplicates vertices at its seams. Rejoin their normals after reshaping the fuselage.
      const {tubularSegments,radialSegments}=part.geometry.parameters;
      const normals=part.geometry.attributes.normal,stride=radialSegments+1;
      const average=new THREE.Vector3(),neighbor=new THREE.Vector3();
      function join(a,b){
        average.fromBufferAttribute(normals,a).add(neighbor.fromBufferAttribute(normals,b)).normalize();
        normals.setXYZ(a,average.x,average.y,average.z);normals.setXYZ(b,average.x,average.y,average.z);
      }
      for(let row=0;row<=tubularSegments;row++)join(row*stride,row*stride+radialSegments);
      for(let col=0;col<=radialSegments;col++)join(col,tubularSegments*stride+col);
    }
    part.geometry.computeBoundingBox();part.geometry.computeBoundingSphere();
  }
  function smoothRoofEdges(geometry){
    const normals=geometry.attributes.normal,normal=new THREE.Vector3(),side=new THREE.Vector3();
    for(const [a,b] of geometry.userData.roofNormalPairs){
      normal.fromBufferAttribute(normals,a).add(side.fromBufferAttribute(normals,b)).normalize();
      normals.setXYZ(a,normal.x,normal.y,normal.z);normals.setXYZ(b,normal.x,normal.y,normal.z);
    }
  }
  smoothRoofEdges(fuselage.geometry);
  // Fit painted skins to the final hull, rather than offsetting before its warp.
  // This keeps the paint outside every nose facet and avoids gray breakthrough.
  group.updateMatrixWorld(true);
  const hullPositions=fuselage.geometry.attributes.position,hullNormals=fuselage.geometry.attributes.normal;
  group.traverse(part=>{
    if(part.name!=='Red painted hood')return;
    const positions=part.geometry.attributes.position;
    const inverse=part.matrixWorld.clone().invert(),point=new THREE.Vector3(),normal=new THREE.Vector3();
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(hullPositions,i).applyMatrix4(fuselage.matrixWorld);
      normal.fromBufferAttribute(hullNormals,i).transformDirection(fuselage.matrixWorld);
      point.addScaledVector(normal,.003);
      point.applyMatrix4(inverse);positions.setXYZ(i,point.x,point.y,point.z);
    }
    positions.needsUpdate=true;
    part.geometry.computeVertexNormals();
    smoothRoofEdges(part.geometry);
    part.geometry.computeBoundingBox();part.geometry.computeBoundingSphere();
  });
  const hingeA=new THREE.Vector3(...finPoint(sourceHinge.toArray())),hingeB=new THREE.Vector3(...finPoint(sourceHinge.clone().add(sourceAxis).toArray()));
  aircraft.rudderAxis.copy(hingeB.sub(hingeA).normalize());
  aircraft.bodyPoint=bodyPoint;aircraft.reference={wingPoint,stabilizerPoint,finPoint};
  group.updateMatrixWorld(true);
  return aircraft;
}
