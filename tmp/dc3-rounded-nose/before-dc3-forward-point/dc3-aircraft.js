import * as THREE from './vendor/three.module.js';
import {addAirframeWeathering,addPanelFasteners,addRotorBlur} from './airframe-detail.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addLandingLights} from './landing-lights.js';
import {addFlightDeckBackdrop,applyFlightDeckInterior} from './c130-aircraft.js';
import {DC3_FLIGHT_DECK_LINER} from './assets/dc3-flight-deck-liner.js';
import {airlinerWindowRim,makeAirlinerWindowGlass} from './max8-aircraft.js';
import {DC3,DC3_MAIN_WHEELS,DC3_TAIL_WHEEL,DC3_MAIN_TIRE_RADIUS,DC3_TAIL_TIRE_RADIUS,DC3_MAIN_TIRE_WIDTH,DC3_TAIL_TIRE_WIDTH} from './dc3-flight.js';

// The nose points down -Z. Each station gives the belt line, half-width,
// upper rise and lower depth so the rounded nose and raised flight deck share one skin.
const noseTip=-DC3.length/2-.10,tailTip=10.26,tailCenterY=.67;
const noseCap=[noseTip,.155,0,0,0],forwardBelly=[-5.60,.26,1.27,1.45,1.45];
const fuselageStations=[
  noseCap,[noseTip+.028,.153,.20,.13,.15],
  [-9.87,.144,.39,.28,.30],[-9.71,.126,.58,.42,.47],[-9.45,.098,.77,.51,.63],
  [-9.15,.07,.92,.624,.76],[-8.91,.09,1.02,.617,.88],[-8.78,.10,1.06,.70,.94],
  [-8.70,.105,1.08,.86,.97],[-8.60,.115,1.11,1.12,1.01],[-8.51,.12,1.13,1.30,1.04],
  [-8.30,.14,1.16,1.44,1.12],[-8.02,.17,1.19,1.49,1.20],
  [-7.55,.22,1.22,1.46,1.30],[-6.60,.27,1.25,1.42,1.38],
  forwardBelly,[-2.0,.29,1.27,1.42,1.35],[1,.34,1.26,1.37,1.29],
  [2.8,.43,1.19,1.28,1.21],[4.3,.56,1.02,1.18,1.12],[5.8,.68,.79,1.02,1.01],
  [7.2,.73,.53,.79,.89],[7.84,.73,.40,.63,.78],[8.5,.72,.30,.46,.67],[9.3,.69,.18,.28,.51],
  [9.92,.67,.09,.12,.28],[tailTip,tailCenterY,.012,.012,.012],
];
// The outer divider follows the shoulder where the skin turns toward the
// side. The side panes deepen below the shared front sill.
const windshieldSill=.725,windshieldHeader=1.015;
const cockpitSetback=.42,flightDeckLead=.30;
const dorsalAntennaZ=-6.14,roofStartY=windshieldHeader+.045,roofEndZ=dorsalAntennaZ-.18;
const windshieldShoulder={sillX:.982,headerX:.838};
const frontPane=[
  [.014,windshieldSill],[windshieldShoulder.sillX-.010,windshieldSill],
  [windshieldShoulder.headerX-.010,windshieldHeader],[.014,windshieldHeader],
];
const paneClearance=.006;
const sidePane={sillX:windshieldShoulder.sillX+.010,headerX:windshieldShoulder.headerX+.010,
  kneeZ:-8.43,kneeSill:.59,aftZ:-7.87,aftSill:.62,aftEdgeZ:-7.707,aftRake:.08};
const frontPaneGrid=[32,10],sidePaneGrid=[24,12];
const liveryBlue=0x101e34,liveryIvory=0xb6a995;
const tau=2*Math.PI;
const fuselagePanelStations=[-6.97,-5.45,-3.69,-1.56,.51,2.61,4.89,6.26,7.57];
const cabinFirstWindow=-4.185,cabinWindowSpacing=1.04,cabinWindowCount=7;
const cabinWindowMask=`
  float cabinWindowDistance(float z,float angle){
    float row=clamp(floor((z-(${cabinFirstWindow}))/${cabinWindowSpacing}+.5),0.0,${(cabinWindowCount-1).toFixed(1)});
    float center=${cabinFirstWindow}+row*${cabinWindowSpacing};
    vec2 point=abs(vec2(z-center,(asin(clamp(sin(angle),-1.0,1.0))-.175)*1.46));
    vec2 corner=point-vec2(.205,.120)+.056;
    return length(max(corner,0.0))+min(max(corner.x,corner.y),0.0)-.056;
  }
`;
const rudderBaseY=1.28,rudderBaseZ=8.461,rudderHingeSlope=.051;
const finMergeY=2.17,finMergeZ=6.66;
const finShoulderY=2.95,finShoulderZ=7.28;
// Height, leading edge, trailing edge and half-thickness.
const finStations=[
  [.70,4.35,10.18,.22],[1.20,5.42,10.15,.239],
  [rudderBaseY,5.64,10.14,.236],[1.45,6.06,10.13,.228],
  [1.56,6.24,10.12,.22],[1.73,6.40,10.10,.21],
  [finMergeY,finMergeZ,10.05,.19],[finShoulderY,finShoulderZ,9.96,.16],
  [3.75,7.84,9.87,.12],[4.08,8.08,9.82,.097],[4.24,8.18,9.70,.074],
  [4.36,8.25,9.28,.048],[4.42,8.32,8.96,.025],[4.43,8.33,8.86,.010],
].map(([y,leading,trailing,thickness])=>{
  const seam=y<rudderBaseY?trailing:rudderBaseZ+(y-rudderBaseY)*rudderHingeSlope;
  return [y,leading,seam,trailing,thickness];
});
const rudderStations=finStations.slice(finStations.findIndex(([y])=>y===rudderBaseY)-1);

// Match the fairing's tangents to the nearly level spine and the fin's
// leading edge. It blends into the fuselage around the fin root.
const spineStart=new THREE.Vector2(3.10,1.71),spineToe=new THREE.Vector2(5.38,1.80);
const spineSlope=(spineToe.y-spineStart.y)/(spineToe.x-spineStart.x);
const finSlope=(finShoulderY-finMergeY)/(finShoulderZ-finMergeZ);
const blendZ=(finMergeY-spineToe.y+spineSlope*spineToe.x-finSlope*finMergeZ)/(spineSlope-finSlope);
const spineProfile=new THREE.QuadraticBezierCurve(spineToe,
  new THREE.Vector2(blendZ,spineToe.y+spineSlope*(blendZ-spineToe.x)),
  new THREE.Vector2(finMergeZ,finMergeY)).getPoints(36);

// Span, height, leading edge, trailing edge and maximum section half-thickness.
const mainWing=[
  [.64,-.82,-4.49,.53,.32],[1.40,-.82,-4.52,.53,.31],[3.70,-.82,-4.49,.53,.28],
  [5.60,-.49,-3.94,.54,.24],[7.05,-.25,-3.49,.55,.21],[8.60,.01,-3.02,.56,.17],
  [11.60,.52,-2.04,.57,.12],[13.58,.85,-1.36,.58,.086],[14.03,.93,-1.17,.57,.067],
  [14.30,.975,-.99,.50,.052],[14.43,.996,-.82,.38,.038],[14.54,1.015,-.62,.20,.023],
  [DC3.span/2,1.02,-.27,-.14,.007],
];
const tailplane=[
  [.25,.80,6.77,10.21,.16],[.48,.80,6.86,10.20,.153],[1.05,.80,7.23,10.14,.138],
  [2.07,.80,7.84,10.02,.111],[3.04,.80,8.42,9.90,.078],[3.51,.80,8.69,9.84,.059],
  [3.77,.80,8.91,9.71,.042],[3.92,.80,9.09,9.53,.025],[3.99,.80,9.30,9.39,.009],
];
const landingLightRadius=.121;
const aileronHinge=x=>-.55+.091*(x-7.05);
const elevatorHinge=()=>9.14;

function mesh(parent,name,geometry,material,position=[0,0,0]){
  const part=new THREE.Mesh(geometry,material);
  part.name=name;
  part.position.fromArray(position);
  part.castShadow=part.receiveShadow=true;
  parent.add(part);
  return part;
}

function surface(rows,columns,point){
  const positions=[],uv=[],indices=[];
  for(let i=0;i<=rows;i++){
    for(let j=0;j<=columns;j++){
      positions.push(...point(i/rows,j/columns));
      uv.push(i/rows,j/columns);
      if(i<rows&&j<columns){
        const a=i*(columns+1)+j,b=a+columns+1;
        indices.push(a,a+1,b,b,a+1,b+1);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function loft(stations,point){
  return surface(stations.length-1,48,(u,v)=>point(stations[Math.round(u*(stations.length-1))],v*tau));
}

function sectionPoint([z,y,width,height],angle,offset=0){
  return [(width+offset)*Math.cos(angle),y+(height+offset)*Math.sin(angle),z];
}

function stationSlope(left,right,column){
  return (right[column]-left[column])/(right[0]-left[0]);
}

function tangent(before,after){
  return before*after>0?2*before*after/(before+after):0;
}

function dorsalRise(z,x,crown){
  if(z<spineStart.x||z>=7.83)return 0;
  const span=Math.abs(x);
  const fade=1-THREE.MathUtils.smoothstep(z,finMergeZ,7.83);
  const width=THREE.MathUtils.lerp(.07,.20,THREE.MathUtils.smoothstep(z,spineStart.x,finMergeZ))
    *THREE.MathUtils.lerp(.70,1,fade);
  if(span>=width)return 0;
  let height=finMergeY;
  if(z<spineToe.x)height=spineStart.y+(z-spineStart.x)*spineSlope;
  else if(z<finMergeZ){
    const index=spineProfile.findIndex(point=>point.x>=z);
    const a=spineProfile[Math.max(0,index-1)],b=spineProfile[index];
    height=index===0?a.y:THREE.MathUtils.lerp(a.y,b.y,(z-a.x)/(b.x-a.x));
  }
  const lateral=1-THREE.MathUtils.smoothstep(span,0,width);
  return Math.max(0,height-crown)*lateral*fade;
}

function skinPoint(z,angle,offset=0){
  const index=Math.max(1,fuselageStations.findIndex(station=>station[0]>=z-1e-10));
  const a=fuselageStations[index-1],b=fuselageStations[index];
  const prev=fuselageStations[index-2],next=fuselageStations[index+1];
  const length=b[0]-a[0],t=THREE.MathUtils.clamp((z-a[0])/length,0,1);
  const t2=t*t,t3=t2*t;
  const [y,stationWidth,upper,lower]=[1,2,3,4].map(column=>{
    const slope=stationSlope(a,b,column);
    const start=prev?tangent(stationSlope(prev,a,column),slope):slope;
    const end=next?tangent(slope,stationSlope(b,next,column)):slope;
    return (2*t3-3*t2+1)*a[column]+(t3-2*t2+t)*length*start+
      (-2*t3+3*t2)*b[column]+(t3-t2)*length*end;
  });
  const sin=Math.sin(angle);
  const crown=THREE.MathUtils.smoothstep(z,-9.12,-8.80)*(1-THREE.MathUtils.smoothstep(z,-7.55,-6.3));
  // Give the cap a broader radius at the belt line and blend it into the original taper.
  const noseRun=z-noseTip;
  const roundedRun=noseRun*(1.30-.30*THREE.MathUtils.smootherstep(noseRun,.12,.92));
  const tipArc=ellipseProgress(roundedRun,1.12);
  const width=THREE.MathUtils.lerp(noseCap[2]+.96*tipArc,stationWidth,THREE.MathUtils.smootherstep(z,-9.65,-9.15));
  const capTop=noseCap[1]+noseCap[3]+.565*ellipseProgress(roundedRun,1.40,.47);
  const upperRise=THREE.MathUtils.lerp(capTop-y,upper,THREE.MathUtils.smootherstep(z,-9.14,-8.91));
  const bellyLength=forwardBelly[0]-noseTip;
  const bellyRun=THREE.MathUtils.clamp(roundedRun,0,bellyLength);
  const fullerRun=bellyRun+.25*bellyRun*(1-bellyRun/bellyLength);
  const keel=THREE.MathUtils.lerp(noseCap[1]-noseCap[4],forwardBelly[1]-forwardBelly[4],
    ellipseProgress(fullerRun,bellyLength,.44));
  const lowerDepth=z<forwardBelly[0]?y-keel:lower;
  const rise=sin>=0?(upperRise+offset)*Math.pow(sin,1-.28*crown):(lowerDepth+offset)*sin;
  const x=(width+offset)*Math.cos(angle);
  return [x,y+rise+(sin>0?dorsalRise(z,x,y+upper):0),z];
}

function ellipseProgress(distance,length,power=.5){
  const t=THREE.MathUtils.clamp(distance/length,0,1);
  return Math.pow(t*(2-t),power);
}

function cockpitNoseZ(x,y,z){
  const smooth=THREE.MathUtils.smoothstep,ease=THREE.MathUtils.smootherstep;
  if(z<=-9.79||z>=-6.45||y<=.25)return z;
  const span=Math.hypot(x,.025)-.025;
  const noseBlend=ease(z,-9.79,-8.88);
  const aftLimit=THREE.MathUtils.lerp(-7.02,-6.45,smooth(y,.90,1.50));
  const rake=(.45*span-.31)*(1-smooth(span,.96,1.24));
  const roofBlend=1-ease(y,1.075,1.72);
  const roofAft=THREE.MathUtils.lerp(-7.56,-6.90,1-roofBlend);
  const sweep=rake*(1-smooth(z,-8.10,roofAft))*smooth(y,.25,.67)*roofBlend;
  const setback=cockpitSetback*(1-smooth(z,-7.85,aftLimit))*smooth(y,.25,.59);
  // Recline the windshield above the hood and carry the same slope into the forehead.
  const browHeight=ease(y,windshieldSill,windshieldHeader);
  const browAft=THREE.MathUtils.lerp(-7.96,-6.65,ease(y,1.07,1.57));
  const frontShift=(.11+.045*browHeight)*smooth(y,.48,.70)*(1-ease(y,1.25,1.73));
  const browBlend=ease(z,-9.48,-8.83)*(1-ease(z,-8.27,browAft));
  // The hood uses one smooth sweep ahead of the windshield rather than separate nose and roof bends.
  const hoodShift=(.22+.075*x*x)*noseBlend*ease(y,.25,.70);
  const hoodMask=(1-ease(z,-8.94,-8.72))*(1-ease(y,.65,.72));
  const cockpitShift=noseBlend*(sweep+setback)+frontShift*browBlend;
  // Move the glass and its surrounding skin together and keep the lower nose fixed.
  const deckLead=flightDeckLead*smooth(y,.25,.70)*smooth(z,-9.74,-8.96)*(1-ease(z,-8.03,-6.45));
  return z+THREE.MathUtils.lerp(cockpitShift,hoodShift,hoodMask)-deckLead;
}

function roofCenter(station){
  const [x,y,z]=skinPoint(station,Math.PI/2);
  return new THREE.Vector2(cockpitNoseZ(x,y,z),y);
}

function makeCockpitRoof(startStation){
  const start=roofCenter(startStation),end=roofCenter(roofEndZ);
  const startTangent=roofCenter(startStation+.005).sub(roofCenter(startStation-.005));
  const endTangent=roofCenter(roofEndZ+.005).sub(roofCenter(roofEndZ-.005));
  // Match both tangents so the forehead and the cabin roof share one curve.
  return new THREE.CubicBezierCurve(start,
    start.clone().addScaledVector(startTangent,.105/startTangent.x),
    end.clone().addScaledVector(endTangent,-.80/endTangent.x),end);
}

const roofStartStation=windshieldPoint(0,roofStartY,0)[2];
const cockpitRoof=makeCockpitRoof(roofStartStation);

function roofHeightAt(roof,z){
  let lo=0,hi=1;
  for(let i=0;i<21;i++){
    const middle=(lo+hi)/2;
    if(roof.getPoint(middle).x<z)lo=middle;
    else hi=middle;
  }
  return roof.getPoint((lo+hi)/2).y;
}

function sweepCockpitNose(geometry,keepStations=false){
  const positions=geometry.attributes.position;
  const stations=keepStations?new Float32Array(positions.count):null;
  const offsets=new Map();
  for(let i=0;i<positions.count;i++){
    const y=positions.getY(i),z=positions.getZ(i);
    if(stations)stations[i]=z;
    positions.setZ(i,cockpitNoseZ(positions.getX(i),y,z));
    if(keepStations&&y>roofStartY&&z>roofStartStation&&z<roofEndZ){
      if(!offsets.has(z)){
        const center=roofCenter(z);
        offsets.set(z,{height:center.y,delta:roofHeightAt(cockpitRoof,center.x)-center.y});
      }
      const {height,delta}=offsets.get(z);
      const crown=THREE.MathUtils.smoothstep(y,roofStartY,height);
      positions.setY(i,y+delta*crown);
    }
  }
  if(stations)geometry.setAttribute('dc3SkinZ',new THREE.BufferAttribute(stations,1));
  geometry.computeVertexNormals();
  return geometry;
}

function addPassengerCabin(group,body,cabinView){
  const glass=makeAirlinerWindowGlass();
  glass.onBeforeCompile=shader=>{
    shader.uniforms.dc3PassengerCabinView=cabinView;
    shader.vertexShader='varying vec2 dc3CabinWindow;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      dc3CabinWindow=vec2(position.z,uv.y*${tau});
    `);
    shader.fragmentShader='uniform float dc3PassengerCabinView; varying vec2 dc3CabinWindow;\n'+cabinWindowMask+
      shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        if(cabinWindowDistance(dc3CabinWindow.x,dc3CabinWindow.y)>=0.0)discard;
      `).replace('#include <opaque_fragment>',`
        ${airlinerWindowRim}
        if(dc3PassengerCabinView>.5)diffuseColor.a*=.32;
        outgoingLight+=rim*vec3(.21,.32,.39);
        diffuseColor.a=mix(diffuseColor.a,dc3PassengerCabinView>.5?.29:.78,rim);
        #include <opaque_fragment>
      `);
  };
  const windows=mesh(group,'DC-3 passenger glazing',body,glass);
  windows.castShadow=windows.receiveShadow=false;
  const seats=new THREE.InstancedMesh(new THREE.BoxGeometry(.32,.80,.12),new THREE.MeshStandardMaterial({color:0x394e62,roughness:.84}),cabinWindowCount*3);
  seats.name='DC-3 passenger seat backs';
  const transform=new THREE.Matrix4();
  let index=0;
  for(let row=0;row<cabinWindowCount;row++){
    for(const x of [-.79,.39,.79])seats.setMatrixAt(index++,transform.makeTranslation(x,.12,
      cabinFirstWindow+row*cabinWindowSpacing+.20));
  }
  group.add(seats);
  const floorHeight=-.45;
  const floor=surface(24,1,(u,v)=>{
    const z=THREE.MathUtils.lerp(-4.75,2.40,u);
    const [width]=skinPoint(z,angleAtHeight(z,floorHeight));
    return [width*.93*(2*v-1),floorHeight,z];
  });
  const floorFinish=new THREE.MeshStandardMaterial({color:0x626c73,roughness:.8,side:THREE.DoubleSide});
  mesh(group,'DC-3 cabin floor',floor,floorFinish).castShadow=false;
}

function angleAtHeight(z,height){
  let low=-Math.PI/2,high=Math.PI/2;
  for(let i=0;i<16;i++){
    const mid=(low+high)/2;
    if(skinPoint(z,mid)[1]<height)low=mid;
    else high=mid;
  }
  return (low+high)/2;
}

function windshieldPoint(x,height,offset){
  const angle=(z,width=skinPoint(z,0)[0])=>Math.acos(THREE.MathUtils.clamp(x/width,-1,1));
  let near=-9.15,far=-7.65;
  for(let i=0;i<15;i++){
    const z=(near+far)/2,width=skinPoint(z,0)[0];
    if(width<Math.abs(x)||skinPoint(z,angle(z,width))[1]<height)near=z;
    else far=z;
  }
  const z=(near+far)/2;
  return skinPoint(z,angle(z),offset);
}

function windshieldGeometry([a,b,c,d],side,offset,rim=0,verticalRim=rim){
  return surface(...frontPaneGrid,(u,v)=>{
    const width=side>0?u:1-u;
    const left=THREE.MathUtils.lerp(a[0],d[0],v)-rim;
    const right=THREE.MathUtils.lerp(b[0],c[0],v)+rim;
    const x=side*THREE.MathUtils.lerp(left,right,width);
    const height=THREE.MathUtils.lerp(windshieldSill-verticalRim,windshieldHeader+verticalRim,v);
    return windshieldPoint(x,height,offset);
  });
}

function sideWindshieldGeometry(side,offset,rim=0,verticalRim=rim){
  const [steps,rows]=sidePaneGrid,bend=.25;
  const stations=Array.from({length:rows+1},(_,i)=>{
    const v=i/rows,height=THREE.MathUtils.lerp(windshieldSill-verticalRim,windshieldHeader+verticalRim,v);
    const x=THREE.MathUtils.lerp(sidePane.sillX,sidePane.headerX,v)-rim;
    const aftHeight=THREE.MathUtils.lerp(sidePane.aftSill-verticalRim,windshieldHeader+verticalRim,v);
    // Find the skin station where the swept glass meets the straight aft frame.
    let fore=sidePane.aftZ-.12,aft=sidePane.aftZ+.12;
    for(let j=0;j<16;j++){
      const z=(fore+aft)/2;
      const point=skinPoint(z,angleAtHeight(z,aftHeight),offset);
      const edge=sidePane.aftEdgeZ+sidePane.aftRake*(point[1]-sidePane.aftSill)+rim;
      if(cockpitNoseZ(...point)<edge)fore=z;
      else aft=z;
    }
    return {
      height,frontZ:windshieldPoint(x,height,0)[2],
      kneeHeight:THREE.MathUtils.lerp(sidePane.kneeSill-verticalRim,windshieldHeader+verticalRim,v),
      aftHeight,aftZ:(fore+aft)/2,
    };
  });
  return surface(steps,rows,(u,v)=>{
    const {height,frontZ,kneeHeight,aftHeight,aftZ}=stations[Math.round(v*rows)];
    const span=side>0?u:1-u;
    const outboard=span>bend,t=outboard?(span-bend)/(1-bend):span/bend;
    const z=outboard?THREE.MathUtils.lerp(sidePane.kneeZ,aftZ,t):
      THREE.MathUtils.lerp(frontZ,sidePane.kneeZ,t);
    const y=outboard?THREE.MathUtils.lerp(kneeHeight,aftHeight,t):THREE.MathUtils.lerp(height,kneeHeight,t);
    const angle=angleAtHeight(z,y);
    return skinPoint(z,side>0?angle:Math.PI-angle,offset);
  });
}

function windshieldBezel(inner,outer,[steps,rows]){
  const stride=rows+1,perimeter=[];
  for(let v=0;v<rows;v++)perimeter.push(v);
  for(let u=0;u<steps;u++)perimeter.push(u*stride+rows);
  for(let v=rows;v>0;v--)perimeter.push(steps*stride+v);
  for(let u=steps;u>0;u--)perimeter.push(u*stride);
  const vertices=[],indices=[];
  const outerPosition=outer.attributes.position,innerPosition=inner.attributes.position;
  for(const [i,index] of perimeter.entries()){
    vertices.push(outerPosition.getX(index),outerPosition.getY(index),outerPosition.getZ(index),
      innerPosition.getX(index),innerPosition.getY(index),innerPosition.getZ(index));
    const a=i*2,b=((i+1)%perimeter.length)*2;
    indices.push(a,b,a+1,a+1,b,b+1);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function windshieldMask(corners){
  const vector=point=>`vec2(${point.map(value=>value.toFixed(7)).join(',')})`;
  const edges=corners.map((point,index)=>{
    const end=corners[(index+1)%corners.length];
    return `windowEdge(${vector(point)},${vector(end)},panePoint) > ${paneClearance}`;
  });
  return '('+edges.join(' && ')+')';
}

function fuselageMarkingMaterial(width,height,draw){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  draw(canvas.getContext('2d'));
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:THREE.DoubleSide});
}

function rod(parent,name,material,start,end,radius){
  const a=new THREE.Vector3(...start),b=new THREE.Vector3(...end),axis=b.clone().sub(a);
  const part=mesh(parent,name,new THREE.CylinderGeometry(radius,radius,axis.length(),12),material,a.addScaledVector(axis,.5).toArray());
  part.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
  return part;
}

function sectionHeight([,,leading,trailing,thickness],z){
  const u=THREE.MathUtils.clamp((z-leading)/(trailing-leading),0,1);
  const cos=1-2*u;
  return thickness*Math.sqrt(Math.max(0,1-cos*cos))*(1+.30*cos);
}

function sectionAt(stations,x){
  const index=Math.max(1,stations.findIndex(station=>station[0]>=x));
  const a=stations[index-1],b=stations[index];
  const t=(x-a[0])/(b[0]-a[0]);
  return a.map((value,i)=>THREE.MathUtils.lerp(value,b[i],t));
}

function wingLandingLamp(side,wingMesh){
  const span=6.50,chordOffset=.085;
  const [,,leading]=sectionAt(mainWing,span);
  wingMesh.updateWorldMatrix(true,false);
  const ray=new THREE.Raycaster(new THREE.Vector3(side*span,-5,leading+chordOffset),new THREE.Vector3(0,1,0));
  const hit=ray.intersectObject(wingMesh,false)[0];
  const facing=hit.normal.clone().transformDirection(wingMesh.matrixWorld);
  const point=hit.point.clone().addScaledVector(facing,.008);
  return {
    name:(side<0?'Left':'Right')+' wing landing light',point:point.toArray(),facing,
    radius:landingLightRadius,down:14,yaw:side*3,power:6500,
  };
}

function wing(parent,name,material,stations,{hinge,part,origin=[0,0,0]}={}){
  const geometry=loft(stations,(station,angle)=>{
    const [x,y,leading,trailing]=station;
    const u=(1-Math.cos(angle))*.5;
    const split=hinge?.(x);
    const start=part==='control'?split+.011:leading,end=part==='fixed'?split-.011:trailing;
    const z=THREE.MathUtils.lerp(start,end,u);
    const edge=part==='control'?u:part==='fixed'?1-u:1;
    const depth=sectionHeight(station,z)*THREE.MathUtils.smoothstep(edge,0,.017);
    return [x-origin[0],y+Math.sign(Math.sin(angle))*depth-origin[1],z-origin[2]];
  });
  if(material.userData.blueLeadingEdge){
    const uv=geometry.attributes.uv,position=geometry.attributes.position;
    const chordFraction=new Float32Array(uv.count);
    for(let i=0;i<uv.count;i++){
      const [,,leading,trailing]=stations[Math.round(uv.getX(i)*(stations.length-1))];
      chordFraction[i]=(position.getZ(i)+origin[2]-leading)/(trailing-leading);
    }
    geometry.setAttribute('dc3WingChord',new THREE.BufferAttribute(chordFraction,1));
  }
  return mesh(parent,name,geometry,material);
}

function hingeControl(parent,name,material,stations,hinge){
  const control=new THREE.Group();
  control.name=name+' hinge';
  const [startX,startY]=stations[0],[endX,endY]=stations.at(-1);
  const origin=[startX,startY,hinge(startX)];
  control.position.fromArray(origin);
  control.userData.hingeAxis=new THREE.Vector3(endX-startX,endY-startY,hinge(endX)-hinge(startX)).normalize();
  parent.add(control);
  wing(control,name,material,stations,{hinge,part:'control',origin});
  return control;
}

function panelMaterial(base,paths,{origin=[0,0],topOnly=false,vertical=false}={}){
  const points=paths.flat();
  const u=points.map(point=>point[0]),v=points.map(point=>point[1]);
  const minU=Math.min(...u)-.05,minV=Math.min(...v)-.05;
  const width=Math.max(...u)-minU+.05,height=Math.max(...v)-minV+.05;
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(width*128);
  canvas.height=Math.ceil(height*128);
  const ctx=canvas.getContext('2d');
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.scale(canvas.width/width,canvas.height/height);
  ctx.translate(-minU,-minV);
  ctx.lineWidth=.016;
  for(const [index,path] of paths.entries()){
    ctx.strokeStyle=index%3===1?'#00ff00':'#ff0000';
    ctx.beginPath();
    ctx.moveTo(...path[0]);
    for(const point of path.slice(1))ctx.lineTo(...point);
    ctx.stroke();
  }
  const mask=new THREE.CanvasTexture(canvas);
  mask.flipY=false;
  mask.anisotropy=4;

  const material=base.clone();
  material.onBeforeCompile=shader=>{
    shader.uniforms.dc3PanelMask={value:mask};
    shader.uniforms.dc3PanelBounds={value:new THREE.Vector4(minU-origin[0],minV-origin[1],width,height)};
    shader.vertexShader='varying vec3 dc3PanelPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      dc3PanelPosition=vec3(position.${vertical?'yz':'xz'},uv.y);`);
    shader.fragmentShader=`uniform sampler2D dc3PanelMask;
      uniform vec4 dc3PanelBounds;
      varying vec3 dc3PanelPosition;\n`+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 panelUV=(dc3PanelPosition.xy-dc3PanelBounds.xy)/dc3PanelBounds.zw;
      vec2 panelSeams=texture2D(dc3PanelMask,panelUV).rg${topOnly?'*step(dc3PanelPosition.z,.5)':''};
      outgoingLight*=1.0-.19*panelSeams.r+.16*panelSeams.g;
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=>`dc3-panel-${vertical}-${topOnly}`;
  return material;
}

function paintBlueLeadingEdge(material){
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  const blue={value:new THREE.Color(liveryBlue)};
  material.userData.blueLeadingEdge=true;
  material.customProgramCacheKey=()=>key+'|dc3-blue-leading-edge';
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.uniforms.dc3LeadingBlue=blue;
    shader.vertexShader='attribute float dc3WingChord; varying float dc3Chord;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ndc3Chord=dc3WingChord;');
    shader.fragmentShader='uniform vec3 dc3LeadingBlue; varying float dc3Chord;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`#include <map_fragment>
      float paintEdge=max(fwidth(dc3Chord)*.5,.001);
      float blueEdge=1.0-smoothstep(.083-paintEdge,.083+paintEdge,dc3Chord);
      diffuseColor.rgb=mix(diffuseColor.rgb,dc3LeadingBlue,blueEdge);`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.30,blueEdge);')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.56,blueEdge);');
  };
  return material;
}

export function addDC3Propeller(parent,name,position,finishes){
  const {bright,dark,yellow}=finishes??{
    bright:new THREE.MeshStandardMaterial({color:0xe6e8e7,metalness:.65,roughness:.27}),
    dark:new THREE.MeshStandardMaterial({color:0x252c33,metalness:.20,roughness:.65}),
    yellow:new THREE.MeshStandardMaterial({color:0xe2b632,metalness:.10,roughness:.38}),
  };
  const propeller=new THREE.Group();
  propeller.name=name;
  propeller.position.fromArray(position);
  parent.add(propeller);
  mesh(propeller,'Propeller hub',new THREE.SphereGeometry(.163,24,16),bright).scale.z=1.48;
  const bladeShape=new THREE.Shape();
  bladeShape.moveTo(-.07,.11);
  bladeShape.bezierCurveTo(-.065,.60,-.185,1.31,-.085,1.71);
  bladeShape.quadraticCurveTo(0,1.82,.095,1.67);
  bladeShape.bezierCurveTo(.18,1.28,.11,.54,.065,.11);
  bladeShape.closePath();
  for(let i=0;i<3;i++){
    const blade=new THREE.Group();
    blade.rotation.z=i*tau/3;
    propeller.add(blade);
    mesh(blade,'Propeller blade',new THREE.ExtrudeGeometry(bladeShape,{depth:.025,bevelEnabled:false,curveSegments:10}),dark);
    mesh(blade,'Yellow propeller tip',new THREE.SphereGeometry(1,16,10),yellow,[.003,1.682,.014]).scale.set(.085,.076,.025);
  }
  return propeller;
}

export function makeDC3Aircraft(){
  const group=new THREE.Group();
  group.name='Douglas DC-3';
  group.userData.livery='dc3';
  const paint=(color,metalness=.0,roughness=.45)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
  const aluminum=new THREE.MeshStandardMaterial({
    color:0xdde0e2,metalness:.97,roughness:.32,envMapIntensity:1.76,
    userData:{cessnaEnvironment:true,cessnaCoat:.16},
  });
  aluminum.name='Satin aluminum';
  const controlMetal=aluminum.clone();
  controlMetal.metalness=.85;
  controlMetal.roughness=.36;
  controlMetal.envMapIntensity=1.42;
  controlMetal.userData.cessnaCoat=.10;
  const bright=paint(0xe6e8e7,.65,.27);
  const blueCowling=aluminum.clone();
  blueCowling.color.setHex(liveryBlue);
  blueCowling.metalness=.56;
  blueCowling.roughness=.30;
  const rubber=paint(0x181b20,0,.89);
  const steel=paint(0x68727c,.65,.35),dark=paint(0x252c33,.20,.65);
  const exteriorOpacity=.42;
  const glass=new THREE.MeshPhysicalMaterial({
    color:0x2c4353,roughness:.15,metalness:0,clearcoat:.76,
    transparent:true,opacity:exteriorOpacity,depthWrite:false,side:THREE.DoubleSide,
  });
  glass.userData.exteriorOpacity=exteriorOpacity;
  const windowFrame=paint(0xa9b4bd,.48,.33);
  const panelBase=mesh(group,'Flight deck lower panel',new THREE.BoxGeometry(1.72,.46,.17),dark,[0,-.31,-8.46+cockpitSetback]);
  panelBase.castShadow=false;
  const yellow=paint(0xe2b632,.10,.38);
  const shell=aluminum.clone();
  const cabinView={value:0};
  shell.side=THREE.DoubleSide;
  shell.userData.cabinView=cabinView;
  shell.userData.exteriorDoubleSided=true;
  const cabinProfile=fuselageStations.map(([z,center,width,upper,lower])=>{
    const roof=z>cockpitRoof.v0.x&&z<roofEndZ?roofHeightAt(cockpitRoof,z):center+upper;
    return [z,width,center-lower,Math.min(roof,center+upper)];
  });
  const deck=addFlightDeckBackdrop(group,cabinProfile,{
    name:'DC-3 flight deck backdrop',forward:-9.73+cockpitSetback,aft:-7.70+cockpitSetback,
    floorY:-.51,ceilingY:1.34,liner:DC3_FLIGHT_DECK_LINER,
  });
  const windshieldOpening=windshieldMask(frontPane);
  const sideSillStart=windshieldPoint(sidePane.sillX,windshieldSill,0)[2];
  const hoodSill=[0,.36,.60,.78,.90,windshieldShoulder.sillX].map(x=>[x,windshieldPoint(x,windshieldSill,0)[2]]);
  const hoodEdgeSteps=hoodSill.slice(1).map(([x,z],i)=>{
    const [startX,startZ]=hoodSill[i];
    return `hoodBack+=${(z-startZ).toFixed(6)}*clamp((hoodSpan-${startX.toFixed(3)})/${(x-startX).toFixed(3)},0.0,1.0);`;
  }).join('\n');
  const panelDistances=fuselagePanelStations.map((z,i)=>{
    const distance=i%3===1?'lightPanelDistance':'darkPanelDistance';
    return `${distance}=min(${distance},abs(dc3Window.z-(${z.toFixed(2)})));`;
  }).join('\n');
  shell.onBeforeCompile=shader=>{
    applyFlightDeckInterior(shader,deck,cabinView,{insideColor:'.22,.25,.26'});
    shader.uniforms.dc3CheatlineColor={value:new THREE.Color(liveryBlue)};
    shader.uniforms.dc3UpperPaintColor={value:new THREE.Color(liveryIvory)};
    shader.uniforms.dc3CabinRimColor={value:new THREE.Color(0x2a3c49)};
    shader.vertexShader='attribute float dc3SkinZ; varying vec3 dc3Window; varying float dc3SkinAngle;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>\ndc3Window=vec3(position.xy,dc3SkinZ);\ndc3SkinAngle=uv.y*${tau};`);
    shader.fragmentShader=cabinWindowMask+`
      uniform vec3 dc3CheatlineColor,dc3CabinRimColor,dc3UpperPaintColor;
      varying vec3 dc3Window;
      varying float dc3SkinAngle;
      float windowEdge(vec2 a, vec2 b, vec2 p) {
        vec2 edge = b - a, point = p - a;
        return (edge.x * point.y - edge.y * point.x) / length(edge);
      }
      float paintBand(float distanceY,float halfWidth,float edge) {
        return 1.0-smoothstep(halfWidth-edge,halfWidth+edge,abs(distanceY));
      }
      float seamCoverage(float distanceToLine,float halfWidth,float pixelWidth) {
        float pixel=max(pixelWidth,.0005);
        float overlap=min(distanceToLine+pixel*.5,halfWidth)-max(distanceToLine-pixel*.5,-halfWidth);
        return clamp(overlap/pixel,0.0,1.0);
      }
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      diffuseColor.rgb=mix(diffuseColor.rgb,dc3UpperPaintColor,dc3White);
      diffuseColor.rgb=mix(diffuseColor.rgb,dc3CheatlineColor,dc3Stripe);
      diffuseColor.rgb=mix(diffuseColor.rgb,dc3CabinRimColor,dc3CabinRim);
      if(!gl_FrontFacing && dc3Window.z>-5.10 && dc3Window.z<3.0)diffuseColor.rgb=vec3(.10,.13,.16);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.38,dc3White);
      roughnessFactor=mix(mix(roughnessFactor,.30,dc3Stripe),.35,dc3CabinRim);
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      metalnessFactor=mix(metalnessFactor,.16,dc3White);
      metalnessFactor=mix(mix(metalnessFactor,.56,dc3Stripe),.21,dc3CabinRim);
    `).replace('#include <opaque_fragment>',`
      // Alternate bright panel edges and shadowed joins without hiding the reflections.
      if(gl_FrontFacing)outgoingLight*=mix(1.06,.89,dc3Stripe)+.22*dc3LightSeam
        -mix(.19,.24,dc3White)*dc3DarkSeam-.13*dc3WhiteSeam;
      #include <opaque_fragment>
    `).replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
      float passengerOpening=cabinWindowDistance(dc3Window.z,dc3SkinAngle);
      if(passengerOpening<0.0)discard;
      float dc3CabinRim=gl_FrontFacing?1.0-smoothstep(.017,.026,passengerOpening):0.0;
      vec2 panePoint=vec2(abs(dc3Window.x),dc3Window.y);
      float paneHeight=clamp((panePoint.y-${windshieldSill})/${(windshieldHeader-windshieldSill).toFixed(4)},0.0,1.0);
      float returnEdge=mix(${sidePane.sillX},${sidePane.headerX},paneHeight)+${paneClearance};
      float frontSillBlend=clamp((dc3Window.z-(${sideSillStart.toFixed(5)}))/${(sidePane.kneeZ-sideSillStart).toFixed(5)},0.0,1.0);
      float aftSillBlend=clamp((dc3Window.z-(${sidePane.kneeZ}))/${(sidePane.aftZ-sidePane.kneeZ).toFixed(5)},0.0,1.0);
      float sideSill=mix(mix(${windshieldSill},${sidePane.kneeSill},frontSillBlend),${sidePane.aftSill},aftSillBlend);
      float sideAftEdge=${sidePane.aftEdgeZ}+${sidePane.aftRake}*(panePoint.y-${sidePane.aftSill});
      bool sideOpening=flightDeckPosition.z < sideAftEdge-${paneClearance}
        && panePoint.y > sideSill+${paneClearance} && panePoint.y < ${windshieldHeader-paneClearance}
        && panePoint.x > returnEdge;
      if (dc3Window.z < -7.65 && (sideOpening || ${windshieldOpening})) discard;
      // The band runs through the cabin windows and joins the wraparound nose paint.
      float stripeHeight=dc3Window.y-.565;
      float stripeEdge=max(fwidth(stripeHeight)*.55,.0008);
      const float stripeHalfWidth=.195;
      float dc3White=gl_FrontFacing?smoothstep(stripeHalfWidth-stripeEdge,stripeHalfWidth+stripeEdge,stripeHeight):0.0;
      float stripeRun=smoothstep(-9.15,-8.92,dc3Window.z);
      // Follow the windshield sill before rolling the lower paint edge down around the cap.
      float hoodSpan=abs(dc3Window.x);
      float hoodBack=${(hoodSill[0][1]+.012).toFixed(6)};
      ${hoodEdgeSteps}
      float hoodDistance=hoodBack-dc3Window.z;
      float hoodEdge=max(fwidth(hoodDistance)*.55,.001);
      float hoodProgress=clamp((dc3Window.z+9.55)/.89,0.0,1.0);
      float lowerHood=mix(-.59,.370,smoothstep(0.0,1.0,pow(hoodProgress,.78)));
      float dropDistance=dc3Window.y-lowerHood;
      float dropEdge=max(fwidth(dropDistance)*.55,.001);
      float nosePaint=smoothstep(-hoodEdge,hoodEdge,hoodDistance)*smoothstep(-dropEdge,dropEdge,dropDistance);
      float dc3Stripe=gl_FrontFacing?max(paintBand(stripeHeight,stripeHalfWidth,stripeEdge)*stripeRun,nosePaint):0.0;
      // Panel joins are shaded on the skin, including at oblique viewing angles.
      float darkPanelDistance=100.0,lightPanelDistance=100.0;
      ${panelDistances}
      float darkRing=seamCoverage(darkPanelDistance,.005,fwidth(dc3Window.z));
      float lightRing=seamCoverage(lightPanelDistance,.006,fwidth(dc3Window.z));
      float skinHeight=sin(dc3SkinAngle);
      float rowDistance=min(abs(skinHeight-.48),min(abs(skinHeight-.87),abs(skinHeight+.61)));
      float seamRun=smoothstep(-7.1,-6.9,dc3Window.z)*(1.0-smoothstep(7.58,7.8,dc3Window.z));
      float rowSeam=.78*seamRun*seamCoverage(rowDistance,.0035,fwidth(skinHeight));
      float dc3DarkSeam=mix(1.0,.65,dc3Stripe)*darkRing;
      float dc3LightSeam=max(lightRing,rowSeam);
      float dc3WhiteSeam=dc3White*seamRun*seamCoverage(abs(skinHeight-.92),.0035,fwidth(skinHeight));`,
    );
  };
  group.userData.cockpitShell=shell;
  group.userData.cockpitGlass=[glass];
  const bodyZ=fuselageStations.slice(0,-1).flatMap(([start],i)=>{
    const end=fuselageStations[i+1][0];
    const acrossSpine=end>spineStart.x&&start<7.83;
    const resolution=start<-9.65 ? .006 : (start<-7.55 ? .014 : (acrossSpine ? .03 : .085));
    const count=Math.ceil((end-start)/resolution);
    return Array.from({length:count},(_,j)=>THREE.MathUtils.lerp(start,end,j/count));
  });
  bodyZ.push(tailTip);
  const bodyRows=bodyZ.length-1,bodyColumns=128,ringSize=bodyColumns+1;
  const body=sweepCockpitNose(surface(bodyRows,bodyColumns,(u,v)=>skinPoint(bodyZ[Math.round(u*bodyRows)],v*tau)),true);
  const normals=body.attributes.normal;
  const normal=new THREE.Vector3(),other=new THREE.Vector3();
  for(let column=0;column<ringSize;column++)normals.setXYZ(column,0,0,-1);
  for(let row=1;row<=bodyRows;row++){
    const a=row*ringSize,b=a+bodyColumns;
    normal.fromBufferAttribute(normals,a).add(other.fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,normal.x,normal.y,normal.z);
    normals.setXYZ(b,normal.x,normal.y,normal.z);
  }
  const fuselage=mesh(group,'Tapered fuselage',body,shell);
  addAirframeWeathering(shell,[
    [[1.06,-.25,-7.48],[.31,.10,.44],.18],
    [[1.28,.25,4.33],[.28,.12,.51],.19],
  ]);
  const seams=paint(0x929ba5,.48,.50);
  const doorSeams=paint(0xa9afb4,.25,.61);
  const addWindshieldPane=(project,grid)=>{
    const glazing=project(.024,0,0);
    const rim=project(.024,.009,.016);
    const frame=sweepCockpitNose(windshieldBezel(glazing,rim,grid));
    mesh(group,'Windshield frame',frame,windowFrame).castShadow=false;
    mesh(group,'Cockpit windshield',sweepCockpitNose(glazing),glass).castShadow=false;
  };
  for(const side of [1,-1]){
    addWindshieldPane((offset,rim,verticalRim)=>windshieldGeometry(frontPane,side,offset,rim,verticalRim),frontPaneGrid);
    addWindshieldPane((offset,rim,verticalRim)=>sideWindshieldGeometry(side,offset,rim,verticalRim),sidePaneGrid);
  }
  // Project the door by height so its semicircular arch survives the compound skin curve.
  const pilotDoorPoint=(z,y,offset)=>{
    // Project onto the reshaped skin at the door's original side-elevation station.
    const pointAt=station=>skinPoint(station,Math.PI-angleAtHeight(station,y),offset);
    let fore=z-cockpitSetback,aft=z+flightDeckLead;
    for(let i=0;i<16;i++){
      const mid=(fore+aft)/2;
      if(cockpitNoseZ(...pointAt(mid))>z)aft=mid;
      else fore=mid;
    }
    const [x,height]=pointAt((fore+aft)/2);
    return [x,height,z];
  };
  const doorZ=-7.50,doorBottom=-.29,doorSpring=.30,doorRadius=.27;
  const doorOutline=new THREE.Path();
  doorOutline.moveTo(doorZ-doorRadius,doorBottom);
  doorOutline.lineTo(doorZ-doorRadius,doorSpring);
  doorOutline.absarc(doorZ,doorSpring,doorRadius,Math.PI,0,true);
  doorOutline.lineTo(doorZ+doorRadius,doorBottom);
  doorOutline.closePath();
  const doorPoints=doorOutline.getSpacedPoints(64).map(({x:z,y})=>
    new THREE.Vector3(...pilotDoorPoint(z,y,.012)));
  mesh(group,'Forward crew door seam',new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(doorPoints.slice(0,-1),true),72,.010,6,true),doorSeams).castShadow=false;
  const handleA=pilotDoorPoint(doorZ+.09,.10,.028),handleB=pilotDoorPoint(doorZ+.20,.10,.028);
  rod(group,'Forward crew door handle',steel,handleA,handleB,.018);
  addPassengerCabin(group,body,cabinView);
  // Trace the square in side elevation before projecting it onto the tailcone.
  const hatch=new THREE.Path(),radius=.05;
  const fore=3.98,aft=4.70,bottom=.24,top=.96;
  hatch.moveTo(fore+radius,bottom);
  hatch.lineTo(aft-radius,bottom);
  hatch.quadraticCurveTo(aft,bottom,aft,bottom+radius);
  hatch.lineTo(aft,top-radius);
  hatch.quadraticCurveTo(aft,top,aft-radius,top);
  hatch.lineTo(fore+radius,top);
  hatch.quadraticCurveTo(fore,top,fore,top-radius);
  hatch.lineTo(fore,bottom+radius);
  hatch.quadraticCurveTo(fore,bottom,fore+radius,bottom);
  const hatchPoints=hatch.getSpacedPoints(56).slice(0,-1).map(({x:z,y})=>
    new THREE.Vector3(...skinPoint(z,Math.PI-angleAtHeight(z,y),.016)));
  mesh(group,'Aft fuselage access hatch',new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(hatchPoints,true),56,.012,6,true),doorSeams).castShadow=false;
  rod(group,'Dorsal antenna mast',steel,[0,1.69,dorsalAntennaZ],[0,1.96,dorsalAntennaZ],.034);
  mesh(group,'Dorsal loop antenna',new THREE.TorusGeometry(.14,.026,8,24),steel,[0,2.04,dorsalAntennaZ]).rotation.y=Math.PI/2;
  const flaps=[],ailerons=[],elevators=[],propellers=[],mainGear=[],wheelGear=[],wheels=[],centerWings=[];
  const propellerBlurUpdates=[];
  const nacelleFinish=addAirframeWeathering(aluminum.clone(),[
    [[.60,-.34,-4.70],[.41,.24,1.13],.48],
  ]);
  const outerWing=mainWing.slice(4,-2),elevatorStations=tailplane.slice(1,-2);
  const wingSkin=paintBlueLeadingEdge(panelMaterial(aluminum,[
    ...[.22,.47,.67].map(fraction=>mainWing.slice(1,-2).map(([x,,le,te])=>
      [x,THREE.MathUtils.lerp(le,te,fraction)])),
    ...[3.71,5.62,8.61,11.62,13.59].map(x=>{
      const [,,le,te]=sectionAt(mainWing,x);
      const aft=x<7.05?te:aileronHinge(x)-.045;
      return [[x,le+.036],[x,aft-.056]];
    }),
  ]));
  const wingtipSkin=paintBlueLeadingEdge(aluminum.clone());
  const aileronSkin=panelMaterial(controlMetal,Array.from({length:15},(_,i)=>{
    const x=7.26+i*.48,te=sectionAt(mainWing,x)[3];
    return [[x,aileronHinge(x)+.07],[x,te-.07]];
  }),{origin:[outerWing[0][0],aileronHinge(outerWing[0][0])]});
  const tailSkin=panelMaterial(aluminum,[.23,.48,.72].map(fraction=>elevatorStations.map(([x,,le])=>
    [x,THREE.MathUtils.lerp(le,elevatorHinge(x),fraction)])),{topOnly:true});
  const elevatorSkin=panelMaterial(controlMetal,Array.from({length:9},(_,i)=>{
    const x=.62+i*.36,te=sectionAt(tailplane,x)[3];
    return [[x,9.23],[x,te-.07]];
  }),{origin:[elevatorStations[0][0],elevatorHinge(elevatorStations[0][0])],topOnly:true});
  const gearHingeY=-.82;
  for(const side of [-1,1]){
    const sideName=side<0?'Left':'Right',mirror=new THREE.Group();
    mirror.name=sideName+' airframe';
    mirror.scale.x=side;
    group.add(mirror);
    const centerWing=wing(mirror,sideName+' center wing',wingSkin,mainWing.slice(0,5));
    centerWings.push({side,centerWing});
    wing(mirror,sideName+' outer wing',wingSkin,outerWing,{hinge:aileronHinge,part:'fixed'});
    wing(mirror,sideName+' rounded wingtip',wingtipSkin,mainWing.slice(-3));
    wing(mirror,sideName+' wing root fillet',aluminum,[
      [.72,-.65,-4.48,1.13,.19],[1.17,-.69,-4.55,1.06,.22],[1.45,-.76,-4.54,.81,.19],
      [1.78,-.80,-4.52,.53,.14],
    ]);
    const flap=new THREE.Group();
    flap.position.set(0,-.59,.08);
    mirror.add(flap);
    flaps.push(flap);
    wing(flap,sideName+' split flap',controlMetal,[[2.07,-.42,-.33,.44,.024],[3.7,-.39,-.22,.45,.027],[5.6,-.09,-.17,.46,.027],[7.02,.21,-.11,.46,.021]]);
    const aileron=hingeControl(mirror,sideName+' aileron',aileronSkin,outerWing,aileronHinge);
    aileron.userData.side=side;
    ailerons.push(aileron);
    wing(mirror,sideName+' horizontal stabilizer',tailSkin,tailplane.slice(0,-2),{hinge:elevatorHinge,part:'fixed'});
    wing(mirror,sideName+' stabilizer tip',aluminum,tailplane.slice(-3));
    const elevator=hingeControl(mirror,sideName+' elevator',elevatorSkin,elevatorStations,elevatorHinge);
    elevators.push(elevator);

    const wingtip=mesh(group,'Wingtip light',new THREE.SphereGeometry(.055,16,8),bright,[side*14.565,1.02,-.23]);
    wingtip.scale.z=1.30;
    const [engineX]=DC3_MAIN_WHEELS.find(point=>Math.sign(point[0])===side);
    const engine=new THREE.Group();
    engine.position.set(Math.abs(engineX),-.80,.13);
    mirror.add(engine);
    const cowling=[[-6.48,0,.60,.55],[-6.43,0,.71,.65],[-6.32,0,.77,.70],[-6.22,0,.781,.707],[-6.02,0,.786,.709],[-5.80,0,.79,.71],
      [-5.11,0,.76,.68],[-4.47,.01,.66,.62],[-3.68,.06,.51,.51],[-2.95,.11,.32,.35],[-2.55,.12,.04,.10]];
    const ringEnd=4;
    const nacelle=mesh(engine,sideName+' radial engine nacelle',loft(cowling.slice(ringEnd),sectionPoint),nacelleFinish);
    for(const face of [-1,1]){
      addPanelFasteners(nacelle,'Cowling attachment fasteners',
        [-5.76,-5.54,-5.32,-5.10].map(z=>[0,-.23,z]),[face,0,0],.024);
    }
    mesh(engine,sideName+' blue cowl ring',loft(cowling.slice(0,ringEnd+1),sectionPoint),blueCowling);
    mesh(engine,sideName+' cowl band',loft([[-5.89,0,.795,.717],[-5.85,0,.795,.717]],sectionPoint),seams);
    const backing=mesh(engine,sideName+' opaque radial engine backing',new THREE.CircleGeometry(1,48),dark,[0,0,-6.19]);
    backing.scale.set(.783,.709,1);
    backing.rotation.y=Math.PI;
    const face=mesh(engine,sideName+' radial engine face',new THREE.CircleGeometry(.55,40),dark,[0,0,-6.47]);
    face.rotation.y=Math.PI;
    for(let i=0;i<14;i++){
      const angle=i/14*tau,x=Math.cos(angle),y=Math.sin(angle);
      rod(engine,'Radial cylinder fins',steel,[x*.22,y*.22,-6.49],[x*.46,y*.46,-6.49],.050);
    }
    const propeller=addDC3Propeller(engine,sideName+' three-blade propeller',[0,0,-6.67],{bright,dark,yellow});
    propellers.push(propeller);
    propellerBlurUpdates.push(addRotorBlur(propeller,propeller.children.filter(part=>part.isGroup),{
      radius:1.80,from:980,to:2050,tipBands:[[.93,'rgba(226,182,50,.20)'],[.98,'rgba(226,182,50,.12)']],
    }));

    const gear=new THREE.Group();
    gear.name=sideName+' retractable main gear';
    gear.position.set(Math.abs(engineX),gearHingeY,-3.94);
    mirror.add(gear);
    mainGear.push(gear);
    wheelGear.push(gear);
    const [,wheelY,wheelZ]=DC3_MAIN_WHEELS[0];
    const wheel=[0,wheelY-gear.position.y,wheelZ-gear.position.z];
    for(const x of [-.22,.22]){
      rod(gear,'Main oleo housing',steel,[x,-.10,0],[x,wheel[1]*.69,wheel[2]*.69],.072);
      rod(gear,'Exposed oleo piston',bright,[x,wheel[1]*.62,wheel[2]*.62],[x,wheel[1],wheel[2]],.048);
      rod(gear,'Main gear drag brace',steel,[x,-.07,1.54],[x,wheel[1],wheel[2]],.055);
    }
    const tire=mesh(gear,'Main tire',new THREE.CylinderGeometry(DC3_MAIN_TIRE_RADIUS,DC3_MAIN_TIRE_RADIUS,DC3_MAIN_TIRE_WIDTH,40),rubber,wheel);
    tire.rotation.z=Math.PI/2;
    wheels.push(tire);
    const hub=mesh(gear,'Main wheel hub',new THREE.CylinderGeometry(.33,.33,.40,32),steel,wheel);
    hub.rotation.z=Math.PI/2;
    for(const face of [-1,1]){
      const flange=mesh(gear,'Main wheel flange',new THREE.TorusGeometry(.285,.025,8,32),bright,[face*.204,wheel[1],wheel[2]]);
      flange.rotation.y=Math.PI/2;
    }
  }
  const finSection=(leading,trailing,thickness,z)=>{
    const t=THREE.MathUtils.clamp((z-leading)/(trailing-leading),0,1);
    return thickness*Math.pow(Math.sin(t*Math.PI),.7)*(1.13-.40*t);
  };
  const finPoint=(station,angle,movable)=>{
    const [y,leading,seam,trailing,thickness]=station;
    const u=(1-Math.cos(angle))*.5;
    const gap=Math.min(.012,(trailing-seam)*.30);
    const edge=seam+(movable ? gap : -gap);
    const z=movable?THREE.MathUtils.lerp(edge,trailing,u):THREE.MathUtils.lerp(leading,edge,u);
    const bevel=THREE.MathUtils.smoothstep(Math.abs(z-edge),0,.055);
    const x=-Math.sign(Math.sin(angle))*finSection(leading,trailing,thickness,z)*bevel;
    return movable?[x,y-rudderBaseY,z-rudderBaseZ]:[x,y,z];
  };
  const finSlice=y=>{
    const index=finStations.findIndex(([height])=>height>=y);
    const a=finStations[index-1],b=finStations[index];
    return [a,b,(y-a[0])/(b[0]-a[0])];
  };
  const finGeometry=loft(finStations,(station,angle)=>finPoint(station,angle,false));
  const finUV=finGeometry.attributes.uv;
  const finLeading=new Float32Array(finUV.count);
  for(let i=0;i<finLeading.length;i++){
    finLeading[i]=finStations[Math.round(finUV.getX(i)*(finStations.length-1))][1];
  }
  finGeometry.setAttribute('finLeading',new THREE.BufferAttribute(finLeading,1));
  const finSkin=aluminum.clone();
  finSkin.color.setHex(liveryIvory);
  finSkin.metalness=.16;
  finSkin.roughness=.38;
  finSkin.onBeforeCompile=shader=>{
    shader.uniforms.finStripeColor={value:blueCowling.color};
    shader.vertexShader='attribute float finLeading; varying vec2 finStripePoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nfinStripePoint=vec2(position.z-finLeading,position.y);');
    shader.fragmentShader='uniform vec3 finStripeColor; varying vec2 finStripePoint;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`#include <map_fragment>
      float stripeDistance=min(.145-finStripePoint.x,min(finStripePoint.y-2.19,4.12-finStripePoint.y));
      float stripeEdge=max(.5*fwidth(stripeDistance),.001);
      float finStripe=smoothstep(-stripeEdge,stripeEdge,stripeDistance);
      diffuseColor.rgb=mix(diffuseColor.rgb,finStripeColor,finStripe);`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.30,finStripe);')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.56,finStripe);');
  };
  mesh(group,'Rounded vertical fin',finGeometry,finSkin);
  const seamLiner=loft(rudderStations,([y,,seam,trailing],angle)=>{
    const radius=Math.min(.016,(trailing-seam)*.38);
    return [-radius*Math.cos(angle),y,seam+radius*Math.sin(angle)];
  });
  mesh(group,'Recessed rudder seam',seamLiner,dark).castShadow=false;
  const rudder=new THREE.Group();
  rudder.position.set(0,rudderBaseY,rudderBaseZ);
  group.add(rudder);
  const rudderRibs=[1.61,1.92,2.23,2.54,2.85,3.16,3.47,3.78,4.09,4.34].map(y=>{
    const [a,b,t]=finSlice(y);
    return [.045,.965].map(chord=>{
      const angle=Math.acos(1-2*chord);
      return [y-rudderBaseY,THREE.MathUtils.lerp(finPoint(a,angle,true)[2],finPoint(b,angle,true)[2],t)];
    });
  });
  const rudderSkin=panelMaterial(controlMetal,rudderRibs,{vertical:true});
  const compileRudder=rudderSkin.onBeforeCompile;
  rudderSkin.customProgramCacheKey=()=> 'dc3-striped-rudder';
  rudderSkin.roughness=.37;
  rudderSkin.metalness=.39;
  rudderSkin.onBeforeCompile=function(shader,renderer){
    compileRudder.call(this,shader,renderer);
    shader.uniforms.dc3RudderRed={value:new THREE.Color(0x74191c)};
    shader.uniforms.dc3RudderIvory={value:new THREE.Color(liveryIvory)};
    shader.uniforms.dc3RudderBlue={value:new THREE.Color(liveryBlue)};
    shader.fragmentShader='uniform vec3 dc3RudderRed,dc3RudderIvory,dc3RudderBlue;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`#include <map_fragment>
      float rudderBand=mod(floor(max(0.0,dc3PanelPosition.x)/.263),2.0);
      float fromHinge=dc3PanelPosition.y-dc3PanelPosition.x*${rudderHingeSlope};
      vec3 stripes=mix(dc3RudderRed,dc3RudderIvory,rudderBand);
      diffuseColor.rgb=mix(dc3RudderBlue,stripes,smoothstep(.23,.24,fromHinge));`);
  };
  mesh(rudder,'Rudder',loft(rudderStations,(station,angle)=>finPoint(station,angle,true)),rudderSkin);
  const tail=[...DC3_TAIL_WHEEL],tailGear=new THREE.Group();
  tailGear.name='DC-3 tailwheel assembly';
  group.add(tailGear);
  wheelGear.push(tailGear);
  rod(tailGear,'Tailwheel oleo',steel,[0,.04,7.30],[0,-.57,7.55],.074);
  for(const x of [-.09,.09]){
    rod(tailGear,'Tailwheel fork',steel,[x,-.57,7.55],[x,tail[1],tail[2]],.040);
  }
  const tailTire=mesh(tailGear,'Tailwheel',new THREE.CylinderGeometry(DC3_TAIL_TIRE_RADIUS,DC3_TAIL_TIRE_RADIUS,DC3_TAIL_TIRE_WIDTH,24),rubber,tail);
  tailTire.rotation.z=Math.PI/2;
  wheels.push(tailTire);
  const tailHub=mesh(tailGear,'Tailwheel hub',new THREE.CylinderGeometry(.113,.113,.184,20),bright,tail);
  tailHub.rotation.z=Math.PI/2;
  const registrationFinish=fuselageMarkingMaterial(320,112,ctx=>{
    ctx.font='bold 87px Arial';ctx.fillStyle='#bfc3c2';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText('N341A',160,58,308);
  });
  const flagFinish=fuselageMarkingMaterial(130,68,ctx=>{
    ctx.fillStyle='#f2eee4';ctx.fillRect(0,0,130,68);
    ctx.fillStyle='#a22e29';
    for(let row=0;row<13;row+=2)ctx.fillRect(0,row*68/13,130,68/13);
    ctx.fillStyle='#253b60';ctx.fillRect(0,0,54,68*7/13);
    ctx.fillStyle='#f2eee4';
    for(let row=0;row<9;row++)for(let col=0;col<6-row%2;col++){
      ctx.fillRect(4+col*9+row%2*4.5,3+row*3.8,1.8,1.8);
    }
  });
  for(const side of [-1,1]){
    const paintMark=(name,finish,front,aft,low,high,mirror=false)=>{
      const decal=surface(24,6,(u,v)=>{
        const z=THREE.MathUtils.lerp(front,aft,side<0?u:1-u);
        const angle=angleAtHeight(z,THREE.MathUtils.lerp(low,high,v));
        return skinPoint(z,side<0?Math.PI-angle:angle,.010);
      });
      if(mirror){
        const uv=decal.attributes.uv;
        for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i));
      }
      mesh(group,name,decal,finish).castShadow=false;
    };
    paintMark('N341A fuselage registration',registrationFinish,5.98,7.18,.40,.72);
    paintMark('Forward fuselage US flag',flagFinish,-6.48,-5.97,.77,1.03,side>0);
  }
  const identity=point=>point.slice();
  const aircraft={group,flaps,ailerons,elevators,rudder,rudderAxis:new THREE.Vector3(0,1,rudderHingeSlope).normalize(),
    propeller:propellers[0],propellers,wheels,wheelGear,bodyPoint:identity,
    updatePropellerBlur:rpm=>{for(const update of propellerBlurUpdates)update(rpm);},
    floatFinish:{skin:paint(0x929292,.36,.54),hardware:paint(0x808080,.32,.54)},
    pilotEye:[-.35,.95,-8.77+cockpitSetback],cockpitEye:[-.34,.865,-7.28+cockpitSetback],cockpitPitch:.075,cockpitFov:74,
    dashboardPose:{position:[0,-.32,-7.44+cockpitSetback],scale:[1.37,1.14,.77]},
    cameraSpan:DC3.span,chaseTargetHeight:-.85,chaseTargetZ:.75,chaseFrameRadius:14,
  };
  addAircraftLights(aircraft,{tailLights:false,rearStrobeZ:9.24,
    wingStrobeMounts:[[-14.54,1.02,-.15],[14.54,1.02,-.15]]});
  const wingLamps=centerWings.map(({side,centerWing})=>wingLandingLamp(side,centerWing));
  const noseRay=new THREE.Raycaster(new THREE.Vector3(0,-.53,noseTip-1),new THREE.Vector3(0,0,1));
  const noseHit=noseRay.intersectObject(fuselage,false)[0];
  const noseFacing=new THREE.Vector3(0,noseHit.normal.y,noseHit.normal.z).normalize();
  const nosePoint=noseHit.point.clone().addScaledVector(noseFacing,.008);
  addLandingLights(aircraft,'DC-3 landing light beams',[
    ...wingLamps,
    {name:'Nose landing light',point:nosePoint.toArray(),facing:noseFacing,radius:landingLightRadius,down:17,power:6800},
  ]);
  let target=0;
  const automaticExtension=(onGround,height,verticalSpeed,airborneTime,kias,autoApproach)=>
    onGround||autoApproach&&kias<110;
  aircraft.gearPosition=0;
  aircraft.gearControl=(...conditions)=>{
    const direction=target===0?'up':'down';
    return {direction,enabled:!automaticExtension(...conditions)&&conditions[4]<=DC3.gearLimitKias};
  };
  aircraft.toggleGear=(...conditions)=>{
    if(aircraft.gearControl(...conditions).enabled)target=1-target;
  };
  aircraft.updateGear=(dt,...conditions)=>{
    if(automaticExtension(...conditions))target=0;
    aircraft.gearPosition=conditions[0]?0:THREE.MathUtils.damp(aircraft.gearPosition,target,2.6,dt);
    if(Math.abs(aircraft.gearPosition-target)<.003)aircraft.gearPosition=target;
    for(const leg of mainGear){
      leg.rotation.x=-1.38*aircraft.gearPosition;
      leg.position.y=gearHingeY+.39*aircraft.gearPosition;
    }
  };
  return aircraft;
}
