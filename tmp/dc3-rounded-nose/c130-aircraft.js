import * as THREE from './vendor/three.module.js';
import {addAirframeWeathering,addPanelFasteners,addRotorBlur} from './airframe-detail.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addLandingLights} from './landing-lights.js';
import {C130,C130_GEAR,C130_FUEL_TANK_RADIUS} from './c130-flight.js';
import {C130_CABIN_PHOTO} from './assets/c130-cabin-photo.js';
import {C130_FLIGHT_DECK_LINER} from './assets/c130-flight-deck-liner.js';
import {C130_WHEEL_FAIRING_LETTERING} from './assets/c130-wheel-fairing-lettering.js';

const tau=2*Math.PI;
const skinColor='#92979c',wingColor='#9ba0a5',ink='#272c32';
const hullColor='#8a929e';
// Stations read from the side and plan views. The nose points toward negative Z.
// Each ring gives the station, half-width, bottom, and crown.
const fuselage=[
  [-14.76,0,-.52,-.52],[-14.64,.37,-.90,-.16],[-14.44,.64,-1.06,.03],
  [-14.08,.92,-1.24,.21],[-13.54,1.23,-1.47,.43],[-12.92,1.48,-1.63,1.00],
  [-12.30,1.71,-1.79,1.52],[-11.60,1.91,-1.93,1.72],[-10.55,2.07,-1.99,1.9],
  [-9.35,2.16,-2.00,2.00],[-7.4,2.18,-2.00,2.02],[-4,2.18,-2.00,2.02],
  [0,2.18,-2.00,2.02],[1.68,2.18,-1.98,2.02],[2.96,2.18,-1.78,2.02],
  [4.54,2.17,-1.20,1.97],[5.84,2.13,-.56,1.92],[7.44,2.03,.15,1.87],
  [9.42,1.78,.93,1.83],[10.90,1.25,1.28,1.89],[11.55,1.13,1.38,1.93],
  [12.10,1.00,1.47,1.96],[12.55,.92,1.55,1.99],[13.10,.84,1.65,2.02],
  [13.72,.73,1.76,2.06],[14.18,.60,1.81,2.10],[14.57,.46,1.84,2.11],
  [14.86,.31,1.88,2.10],[15.02,.17,1.93,2.05],[15.10,0,1.98,1.98],
];
// Span, section height, leading edge, trailing edge, and half-thickness.
const wing=[
  [0,1.91,-3.55,1.43,.39],[2.20,1.91,-3.54,1.43,.36],[5.10,1.98,-3.49,1.43,.33],
  [5.70,2.03,-3.48,1.39,.31],[10.15,2.22,-3.27,.92,.25],[14.0,2.41,-3.10,.38,.19],
  [18.25,2.64,-2.94,-.17,.13],[19.75,2.72,-2.87,-.31,.088],
  [20.05,2.73,-2.68,-.42,.055],[20.20,2.73,-2.27,-.69,.012],
];
const tail=[
  [.28,1.82,9.15,13.83,.23],[1.35,1.82,9.25,13.78,.23],[2.30,1.86,9.47,13.69,.20],
  [6.45,2.08,10.78,12.93,.12],[7.55,2.14,11.08,12.77,.075],[7.93,2.14,11.50,12.45,.012],
];
// Inner and outer stations, followed by the hinge at each end as a fraction of the chord.
const flapPanel=[5.00,13.20,.72,.72];
const aileronPanel=[13.25,20.02,.735,.76];
// Leave a fixed stabilizer root between each elevator and the tailcone.
const elevatorPanel=[1.16,7.57,.69,.66];
const fin=[
  [1.84,3.00,14.00,.27],[2.25,4.75,14.16,.27],[2.95,7.90,14.08,.24],
  [3.47,8.48,13.99,.23],[5.27,9.47,13.72,.19],[7.35,10.55,13.42,.14],
  [8.55,11.16,13.15,.11],[8.85,11.55,13.01,.07],[8.90,11.84,12.67,.012],
];
const nose=fuselage[0][0],tailEnd=fuselage.at(-1)[0],radomeAftZ=-13.50;
const airForceMarkCenterY=.37;
const sideDoorSill=-1.47,sideDoorHeight=1.60,sideDoorRadius=.065;
const frontSideDoor={z:-10.49,width:.83};
const rearSideDoor={z:2.35,width:1.07};
const mix=THREE.MathUtils.lerp;
const material=(color,metalness=.16,roughness=.48)=>new THREE.MeshStandardMaterial({color,metalness,roughness});

export function part(parent,name,geometry,finish,position=[0,0,0]){
  const mesh=new THREE.Mesh(geometry,finish);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.position.fromArray(position);
  parent.add(mesh);
  return mesh;
}

export function loft(stations,point,uv,sides=56,reverse=false,capEnds=false,splitFaces=false){
  const positions=[],texcoords=[],indices=[],lowerIndices=[];
  stations.forEach((station,i)=>{
    for(let j=0;j<=sides;j++){
      const turn=j/sides,angle=turn*tau,vertex=point(station,angle);
      positions.push(...vertex);
      texcoords.push(...uv(vertex,turn));
      if(i===stations.length-1||j===sides)continue;
      const a=i*(sides+1)+j,b=a+sides+1;
      const faces=splitFaces&&j>=sides/2?lowerIndices:indices;
      faces.push(...(reverse?[a,b,a+1,b,b+1,a+1]:[a,a+1,b,b,a+1,b+1]));
    }
  });
  const surfaceVertexCount=positions.length/3;
  if(capEnds){
    for(const start of [0,surfaceVertexCount-sides-1]){
      const cap=positions.length/3;
      const center=new THREE.Vector3();
      const vertex=new THREE.Vector3();
      for(let j=0;j<sides;j++){
        center.add(vertex.fromArray(positions,(start+j)*3));
        positions.push(...vertex.toArray());
        texcoords.push(...texcoords.slice((start+j)*2,(start+j)*2+2));
      }
      center.multiplyScalar(1/sides);
      positions.push(...center.toArray());texcoords.push(...uv(center.toArray(),.5));
      for(let j=0;j<sides;j++){
        const a=cap+j,b=cap+(j+1)%sides;
        indices.push(...((start===0)!==reverse?[cap+sides,b,a]:[cap+sides,a,b]));
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(texcoords,2));
  if(splitFaces){
    geometry.addGroup(0,indices.length,0);
    geometry.addGroup(indices.length,lowerIndices.length,1);
  }
  geometry.setIndex(indices.concat(lowerIndices));
  geometry.computeVertexNormals();
  const normals=geometry.attributes.normal,average=new THREE.Vector3(),second=new THREE.Vector3();
  for(let i=0;i<surfaceVertexCount;i+=sides+1){
    average.fromBufferAttribute(normals,i).add(second.fromBufferAttribute(normals,i+sides)).normalize();
    normals.setXYZ(i,average.x,average.y,average.z);
    normals.setXYZ(i+sides,average.x,average.y,average.z);
  }
  return geometry;
}

function stationAt(stations,value){
  const index=stations.findIndex(([station])=>station>=value);
  if(index<=0)return index===0?stations[0]:stations.at(-1);
  const start=stations[index-1],end=stations[index],t=(value-start[0])/(end[0]-start[0]);
  return start.map((coordinate,i)=>mix(coordinate,end[i],t));
}

export function paintTexture(width,height,draw){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  draw(canvas.getContext('2d'));
  const map=new THREE.CanvasTexture(canvas);
  map.flipY=false;map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
  return map;
}

const fuselagePoint=([z,width,bottom,top],angle)=>[
  width*Math.cos(angle),mix(bottom,top,(1+Math.sin(angle))/2),z
];
const bodyUV=([,,z],turn)=>[(z-nose)/(tailEnd-nose),turn];

// Measure the windshield along the curved nose and the side panes in side elevation.
const flightDeckTop=1.12,flightDeckBottom=.69,upperSideWindowTop=1.47;
// Photo-based window contours, spaced in side elevation from the nose toward the tail.
const sideFlightDeckPanes=[
  [[155,132],[184,132],[167,217],[131,217]],
  [[191,132],[252,132],[253,217],[174,217]],
  [[259,132],[319,132],[328,217],[260,217]],
  [[177,81],[200,77],[185,119],[160,119]],
  [[210,69],[250,69],[251,119],[192,119]],
  [[257,69],[299,69],[315,119],[258,119]],
].map((pane,index)=>pane.map(([x,y],corner)=>[
  -12.68+(x-131)*.011,index>=3&&corner<2?upperSideWindowTop:flightDeckBottom+(217-y)*.0053,
]));
// Port-side outlines traced from the annotated view. Intermediate points
// keep the upper window edges straight in that view over the curved skin.
const portUpperSidePanes=[
  [
    [-12.1211,1.4890],[-12.0163,1.4864],[-11.9057,1.4831],[-12.0063,1.3386],
    [-12.0763,1.1953],[-12.2475,1.2020],[-12.3882,1.2028],[-12.2851,1.3473],
  ],
  [
    [-11.8399,1.4799],[-11.6204,1.4718],[-11.3663,1.4661],[-11.3863,1.3247],
    [-11.3795,1.1908],[-11.7102,1.1980],[-12.0020,1.2021],[-11.9345,1.3345],
  ],
];
const portForwardLowerPane=[
  [-13.1513,.5191],[-13.0355,.5221],[-12.9123,.5220],[-13.0165,.3622],
  [-13.1157,.2044],[-13.2494,.2107],[-13.3761,.2137],[-13.2663,.3649],
];
const lowerSidePanes=[
  [[-12.80,.573],[-13.03,.617],[-13.23,.333],[-12.95,.287]],
  [[-12.4849,.15],[-12.1336,.15],[-12.1210,-.41],[-12.4851,-.41]],
  [[-11.9971,.15],[-11.6318,.15],[-11.5932,-.41],[-11.9844,-.41]],
];

function windowSection(body,ray,altitude){
  ray.ray.origin.set(0,altitude,nose-1);
  ray.ray.direction.set(0,0,1);
  const first=ray.intersectObject(body,false)[0].point.z;
  let previousX=0,previousZ=first,distance=0;
  // Sample more closely at the crown of the nose, where the slice turns fastest.
  const section=Array.from({length:161},(_,i)=>{
    const z=mix(first,-9.60,(i/160)**2);
    const [,width,bottom,top]=stationAt(fuselage,z);
    const sine=(2*altitude-top-bottom)/(top-bottom);
    const x=i===0?0:width*Math.sqrt(Math.max(0,1-sine*sine));
    distance+=Math.hypot(x-previousX,z-previousZ);
    previousX=x;previousZ=z;
    return [distance,x,z];
  });
  const locate=along=>stationAt(section,Math.abs(along));
  const fromFront=x=>{
    ray.ray.origin.set(x,altitude,nose-1);
    ray.ray.direction.set(0,0,1);
    return ray.intersectObject(body,false)[0]?.uv;
  };
  const fromSide=(side,z)=>{
    ray.ray.origin.set(side*5,altitude,z);
    ray.ray.direction.set(-side,0,0);
    return ray.intersectObject(body,false)[0]?.uv;
  };
  const point=along=>{
    const [,x,z]=locate(along);
    const side=Math.sign(along);
    return Math.abs(along)<.18?fromFront(side*x):fromSide(side,z);
  };
  return {locate,fromFront,fromSide,point};
}

function paintFlightDeckWindows(ctx,body){
  const ray=new THREE.Raycaster();
  const {width,height}=ctx.canvas;
  const paths=new Path2D(),steps=18;
  const append=points=>{
    const contour=[];
    for(const point of points){
      if(!point)continue;
      const previous=contour.at(-1);
      // Unwrap the contour before painting copies across the fuselage texture seam.
      const turn=previous?point.y+Math.round(previous[1]-point.y):point.y;
      contour.push([point.x,turn]);
    }
    if(contour.length<3)return;
    for(const wrap of [-1,0,1]){
      const [u,v]=contour[0];
      paths.moveTo(u*width,(v+wrap)*height);
      for(const [x,y] of contour.slice(1))paths.lineTo(x*width,(y+wrap)*height);
      paths.closePath();
    }
  };

  const sections=Array.from({length:steps+1},(_,i)=>windowSection(body,ray,mix(flightDeckTop,flightDeckBottom,i/steps)));
  const topSection=sections[0],bottomSection=sections[steps];
  const projectSide=(side,z,y)=>{
    ray.ray.origin.set(side*5,y,z);
    ray.ray.direction.set(-side,0,0);
    return ray.intersectObject(body,false)[0]?.uv;
  };
  const windshieldPane=(topFrom,topTo,bottomFrom,bottomTo,center=false)=>{
    const top=[],outer=[],bottom=[],inner=[];
    const edge=(atTop,atBottom)=>{
      const [,topX,topZ]=topSection.locate(atTop);
      const [,bottomX,bottomZ]=bottomSection.locate(atBottom);
      const side=Math.sign(atTop);
      return (section,t)=>center?section.fromFront(side*mix(topX,bottomX,t))
        :section.fromSide(side,mix(topZ,bottomZ,t));
    };
    const outerEdge=edge(topTo,bottomTo),innerEdge=edge(topFrom,bottomFrom);
    for(let i=0;i<steps;i++){
      const t=i/steps;
      top.push(topSection.point(mix(topFrom,topTo,t)));
      outer.push(outerEdge(sections[i],t));
      bottom.push(bottomSection.point(mix(bottomTo,bottomFrom,t)));
      inner.push(innerEdge(sections[steps-i],1-t));
    }
    append([...top,...outer,...bottom,...inner]);
  };
  windshieldPane(-.384,.384,-.509,.509,true);

  for(const side of [-1,1]){
    windshieldPane(side*.529,side*.956,side*.654,side*1.210);
    const sidePane=pane=>{
      append(pane.flatMap(([z,y],index)=>{
        const [nextZ,nextY]=pane[(index+1)%pane.length];
        return Array.from({length:steps},(_,i)=>{
          const t=i/steps;
          return projectSide(side,mix(z,nextZ,t),mix(y,nextY,t));
        });
      }));
    };
    sideFlightDeckPanes.forEach((pane,index)=>sidePane(side===-1?portUpperSidePanes[index-3]??pane:pane));
    lowerSidePanes.forEach((pane,index)=>sidePane(side===-1&&index===0?portForwardLowerPane:pane));
  }
  ctx.lineJoin='round';
  ctx.strokeStyle='#5e666b';ctx.lineWidth=5;ctx.stroke(paths);
  ctx.strokeStyle='#c2c5c3';ctx.lineWidth=2.5;ctx.stroke(paths);
  ctx.save();
  ctx.globalCompositeOperation='destination-out';
  ctx.fillStyle='#000';
  ctx.fill(paths);
  ctx.restore();
}

// Trace the reference around the center of the disk, with the star pointing up.
const insigniaWidth=578,insigniaDark='#494949',insigniaLight='#fcfcfa';
const insigniaDisk=Array.from({length:64},(_,i)=>{
  const angle=i*tau/64;
  return [149*Math.cos(angle),153*Math.sin(angle)];
});
const insigniaStar=[[0,-132],[30,-40],[126,-40],[48,17],[80,109],
  [0,51],[-79,109],[-47,17],[-125,-40],[-30,-40]];

function paintStarAndBars(ctx,project){
  const fill=(outline,color)=>{
    ctx.beginPath();
    outline.forEach(([x,y],index)=>{
      const [nextX,nextY]=outline[(index+1)%outline.length];
      for(let step=0;step<6;step++){
        const t=step/6;
        const [u,v]=project(mix(x,nextX,t),mix(y,nextY,t));
        if(index===0&&step===0)ctx.moveTo(u,v);
        else ctx.lineTo(u,v);
      }
    });
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
  };
  const bar=(left,top,right,bottom,color)=>fill([[left,top],[right,top],[right,bottom],[left,bottom]],color);
  bar(-289,-64,289,58,insigniaDark);
  bar(-271,-42,271,-16,insigniaLight);
  bar(-271,13,271,41,insigniaLight);
  fill(insigniaDisk,insigniaDark);
  fill(insigniaStar,insigniaLight);
}

function hullPaintTurn(z,altitude,side){
  const [,,bottom,top]=stationAt(fuselage,z);
  return hullTurnAtHeight(altitude,bottom,top,side);
}

function hullTurnAtHeight(altitude,bottom,top,side){
  const angle=Math.asin(THREE.MathUtils.clamp((2*altitude-bottom-top)/(top-bottom),-1,1));
  return (side<0?Math.PI-angle:angle)/tau;
}

function sideDoorOutline(door,inset=0){
  const front=door.z-door.width/2+inset,aft=door.z+door.width/2-inset;
  const sill=sideDoorSill+inset,top=sideDoorSill+sideDoorHeight-inset,r=sideDoorRadius-inset;
  const shape=new THREE.Shape();
  shape.absarc(front+r,sill+r,r,Math.PI,1.5*Math.PI);
  shape.absarc(aft-r,sill+r,r,1.5*Math.PI,tau);
  shape.absarc(aft-r,top-r,r,0,Math.PI/2);
  shape.absarc(front+r,top-r,r,Math.PI/2,Math.PI);
  shape.closePath();
  return shape;
}

function paintSideDoor(ctx,side,door){
  const {width,height}=ctx.canvas;
  const project=(z,y,wrap)=>[(z-nose)/(tailEnd-nose)*width,(hullPaintTurn(z,y,side)+wrap)*height];
  for(const [inset,color,lineWidth] of [[0,'#56595d',3.5],[.025,'#d0cebf9e',1.5]]){
    const outline=sideDoorOutline(door,inset).getPoints(4);
    ctx.beginPath();
    for(const wrap of [-1,0,1]){
      ctx.moveTo(...project(outline[0].x,outline[0].y,wrap));
      for(let i=1;i<outline.length;i++){
        const a=outline[i-1],b=outline[i];
        const steps=Math.max(1,Math.ceil(a.distanceTo(b)/.06));
        for(let step=1;step<=steps;step++){
          const t=step/steps;
          ctx.lineTo(...project(mix(a.x,b.x,t),mix(a.y,b.y,t),wrap));
        }
      }
      ctx.closePath();
    }
    ctx.strokeStyle=color;ctx.lineWidth=lineWidth;ctx.stroke();
  }
  ctx.fillStyle=ink;
  for(const wrap of [-1,0,1]){
    const [u,v]=project(door.z-door.width*.30,sideDoorSill+sideDoorHeight*.55,wrap);
    ctx.fillRect(u-7,v-1.5,14,3);
  }
}

function paintHullInsignia(ctx,side){
  const {width,height}=ctx.canvas;
  const insigniaZ=4.80,scale=1.51/insigniaWidth;
  for(const wrap of [-1,0,1]){
    paintStarAndBars(ctx,(x,y)=>{
      const z=insigniaZ+scale*x,altitude=airForceMarkCenterY-scale*y;
      const v=hullPaintTurn(z,altitude,side)+wrap;
      return [(z-nose)/(tailEnd-nose)*width,v*height];
    });
  }
}

// Letter outlines traced from the supplied U.S. AIR FORCE wordmark.
const airForceWordmark=[
  'M39 26H75V86Q75 108 99 108T123 86V26H159V84Q159 131 99 131T39 84Z',
  'M169 101H202V127H169Z',
  'M326 52L290 55Q287 44 271 44Q256 44 256 52Q256 59 282 64Q328 72 328 97Q328 130 273 130Q223 130 216 97L252 95Q257 108 274 108Q292 108 292 99Q292 91 267 86Q222 78 222 54Q222 22 274 22Q321 22 326 52Z',
  'M340 101H373V127H340Z',
  'M428 127L472 26H513L556 127H518L511 111H474L467 127ZM483 88H502L492 55Z',
  'M570 26H607V127H570Z',
  'M633 26H708Q748 26 748 57Q748 79 724 87L750 127H708L685 91H670V127H633ZM670 49V68H698Q712 68 712 58Q712 49 698 49Z',
  'M804 26H903V50H840V68H898V91H840V127H804Z',
  'M919 76Q919 22 984 22Q1051 22 1051 76Q1051 131 984 131Q919 131 919 76ZM955 76Q955 108 984 108Q1015 108 1015 76Q1015 45 984 45Q955 45 955 76Z',
  'M1071 26H1146Q1186 26 1186 57Q1186 79 1162 87L1188 127H1146L1123 91H1108V127H1071ZM1108 49V68H1136Q1150 68 1150 58Q1150 49 1136 49Z',
  'M1333 55L1298 60Q1290 45 1270 45Q1239 45 1239 76Q1239 108 1270 108Q1290 108 1299 91L1333 96Q1320 131 1270 131Q1203 131 1203 76Q1203 22 1270 22Q1320 22 1333 55Z',
  'M1349 26H1455V49H1385V66H1450V87H1385V104H1457V127H1349Z',
];

function paintAirForceLettering(ctx,side){
  const label=document.createElement('canvas'),baseline=107,inkCenter=(2+111)/2,pixelsPerMeter=285;
  label.width=1424;label.height=116;
  const lettering=label.getContext('2d');
  lettering.translate(-36,-20);
  lettering.fillStyle='#000000';
  for(const outline of airForceWordmark)lettering.fill(new Path2D(outline),'evenodd');

  // Project each column at the same top and baseline heights in the aircraft's side elevation.
  const {width,height}=ctx.canvas;
  const span=tailEnd-nose,centerZ=-8.02,baselineY=airForceMarkCenterY-(baseline-inkCenter)/pixelsPerMeter;
  const columns=Math.round(label.width/pixelsPerMeter/span*width);
  const left=Math.round((centerZ-nose)/span*width-columns/2);
  const sourceWidth=label.width/columns;
  ctx.save();
  for(let column=0;column<columns;column++){
    const u=left+column,z=nose+(u+.5)/width*span;
    const top=hullPaintTurn(z,baselineY+baseline/pixelsPerMeter,side)*height;
    const base=hullPaintTurn(z,baselineY,side)*height;
    const bottom=hullPaintTurn(z,baselineY-(label.height-baseline)/pixelsPerMeter,side)*height;
    const source=side<0?column:columns-1-column;
    ctx.setTransform(side<0?1:-1,0,0,Math.sign(bottom-top),u+(side<0?0:1),top);
    const capHeight=Math.abs(base-top);
    ctx.drawImage(label,source*sourceWidth,0,sourceWidth,baseline,0,0,1,capHeight);
    ctx.drawImage(label,source*sourceWidth,baseline,sourceWidth,label.height-baseline,0,capHeight,1,Math.abs(bottom-base));
  }
  ctx.restore();
}

const bodyPanelStations=[radomeAftZ,-12.18,-11.45,-9.42,-7.45,-5.20,-3.18,-1.05,1.6,2.9,4.55,5.85,7.45,9.35,11.0,12.6,13.85];
const bodyPanelRows=[
  [.10,-11.45,11.0],[.40,-11.45,11.0],[.54,-9.42,9.35],[.91,-9.42,9.35],
  [.63,-8.8,4.55],[.86,-8.8,4.55],[.23,-8.4,12.6],[.28,-8.4,12.6],
];

function paintBodyJoints(ctx,relief=false){
  const {width,height}=ctx.canvas;
  const u=z=>(z-nose)/(tailEnd-nose)*width;
  const weight=width/4096;
  ctx.strokeStyle=relief?'#676767':'#4f53563b';
  ctx.lineWidth=1.6*weight;
  ctx.beginPath();
  for(const z of bodyPanelStations){
    const x=u(z);
    ctx.moveTo(x,0);ctx.lineTo(x,height);
  }
  for(const [turn,start,end] of bodyPanelRows){
    ctx.moveTo(u(start),turn*height);
    ctx.lineTo(u(end),turn*height);
  }
  ctx.stroke();

  ctx.fillStyle=relief?'#999999':'#4d555b44';
  const dot=1.55*weight;
  for(const z of bodyPanelStations.slice(2,-1)){
    const x=u(z)+2.8*weight;
    for(let i=1;i<58;i++)ctx.fillRect(x,i*height/58,dot,dot);
  }
  for(const [turn,start,end] of bodyPanelRows){
    const y=turn*height+2.8*weight;
    for(let z=start+.1;z<end;z+=.23)ctx.fillRect(u(z),y,dot,dot);
  }
}

function paintBodyFinish(ctx){
  const {width,height}=ctx.canvas;
  const u=z=>(z-nose)/(tailEnd-nose)*width;
  const gradient=ctx.createLinearGradient(0,0,0,height);
  for(const [turn,color] of [
    [0,hullColor],[.16,'#959da9'],[.25,'#9ba2ad'],[.34,'#959da9'],[.5,hullColor],
    [.60,'#828c99'],[.75,'#798493'],[.90,'#828c99'],[1,hullColor],
  ])gradient.addColorStop(turn,color);
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,width,height);
  const radome=ctx.createLinearGradient(0,0,u(radomeAftZ),0);
  radome.addColorStop(0,'#7f8895');radome.addColorStop(1,'#88909c');
  ctx.fillStyle=radome;
  ctx.fillRect(0,0,u(radomeAftZ),height);

  // Slightly different gray panels soften the broad side of the fuselage.
  for(const [start,end,turnLow,turnHigh,tint] of [
    [-13.50,-11.45,.028,.10,'#b6beca22'],[-11.45,-9.42,.10,.18,'#afb7c21b'],
    [-9.42,-5.2,.17,.235,'#adb5c119'],[-7.45,-3.18,.07,.112,'#62676e13'],
    [-3.18,1.60,.065,.12,'#68748216'],[2.9,5.85,.11,.177,'#b6bdc923'],
    [5.85,9.35,.06,.113,'#a9b1be16'],[9.35,12.6,.10,.172,'#afb6c21a'],
  ]){
    ctx.fillStyle=tint;
    ctx.fillRect(u(start),height*turnLow,u(end)-u(start),height*(turnHigh-turnLow));
    ctx.fillRect(u(start),height*(.5-turnHigh),u(end)-u(start),height*(turnHigh-turnLow));
  }

  // Low-contrast paint variation under the service panels and behind the wing roots.
  for(const [z,turn,length,depth,opacity] of [
    [-11.5,.04,2.1,.065,.11],[-11.5,.46,2.1,.065,.11],
    [-4.9,.14,2.4,.075,.12],[-4.9,.36,2.4,.075,.12],
    [-.8,.08,3.2,.058,.17],[-.8,.42,3.2,.058,.17],
    [3.1,.62,3.3,.10,.12],[3.1,.88,3.3,.10,.12],
    [7.9,.52,2.2,.052,.09],[7.9,.98,2.2,.052,.09],
  ]){
    for(const wrap of [-1,0,1]){
      ctx.save();ctx.translate(u(z),(turn+wrap)*height);
      ctx.scale(u(z+length)-u(z),height*depth);
      const wear=ctx.createRadialGradient(0,0,0,0,0,1);
      wear.addColorStop(0,'rgba(64,67,68,'+opacity+')');
      wear.addColorStop(1,'rgba(64,67,68,0)');
      ctx.fillStyle=wear;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
  }

  const grain=document.createElement('canvas');grain.width=1536;grain.height=384;
  const grainCtx=grain.getContext('2d'),pixels=grainCtx.createImageData(grain.width,grain.height);
  let state=13071351;
  for(let i=0;i<pixels.data.length;i+=4){
    state=(1664525*state+1013904223)>>>0;
    const value=state>>>24;
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;pixels.data[i+3]=5;
  }
  grainCtx.putImageData(pixels,0,0);
  ctx.drawImage(grain,0,0,width,height);
  paintBodyJoints(ctx);
}

function fuselagePaint(body,fairingSkin){
  return paintTexture(4096,1024,ctx=>{
    const {width,height}=ctx.canvas;
    const u=z=>(z-nose)/(tailEnd-nose)*width;
    paintBodyFinish(ctx);
    fairingSkin.color=readWheelPodSkin(ctx);
    for(const side of [-1,1]){
      const mark=(z,altitude,draw)=>{
        const [, ,bottom,top]=stationAt(fuselage,z);
        const a=Math.asin(THREE.MathUtils.clamp((2*altitude-top-bottom)/(top-bottom),-1,1));
        const v=(side<0?Math.PI-a:a)/tau;
        for(const wrap of [-1,0,1]){
          ctx.save();ctx.translate(u(z),(v+wrap)*height);
          if(side>0)ctx.rotate(Math.PI);
          ctx.scale(width/C130.length,height/(tau*(top-bottom)/2));
          draw();ctx.restore();
        }
      };
      paintAirForceLettering(ctx,side);
      mark(-11.1,-.78,()=>{
        ctx.fillStyle=ink;ctx.font='bold .205px Arial';
        ['1351','175 WG','135 AG'].forEach((label,i)=>ctx.fillText(label,-.33,i*.24));
      });
      paintHullInsignia(ctx,side);
      for(const [z,altitude,w,h] of [[-10.65,.64,.47,.31],[-8.5,-.18,.43,.31],[-6.1,.38,.66,.48],[-3.4,-.25,.52,.36],[5.9,.83,.45,.32],[8.0,1.15,.46,.24]]){
        mark(z,altitude,()=>{
          ctx.fillStyle='#a3a7aa67';ctx.strokeStyle='#59616a84';ctx.lineWidth=.022;
          ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,.045);ctx.fill();ctx.stroke();
          ctx.fillStyle='#39444c89';
          for(const x of [-w*.36,w*.36])for(const y of [-h*.33,h*.33])ctx.fillRect(x,y,.026,.026);
        });
      }
      for(const door of [frontSideDoor,rearSideDoor])paintSideDoor(ctx,side,door);
      mark(.89,-.67,()=>{
        const w=.67,h=.52;
        ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,.10);ctx.strokeStyle='#56595d';ctx.lineWidth=.035;ctx.stroke();
        ctx.beginPath();ctx.roundRect(-w/2+.027,-h/2+.027,w-.054,h-.054,.082);
        ctx.strokeStyle='#d0cebf9e';ctx.lineWidth=.017;ctx.stroke();
        ctx.fillStyle=ink;ctx.fillRect(w*.17,-.065,.15,.041);
      });
      for(const [z,altitude,length] of [[-9.43,-.46,1.10],[3.69,-.82,1.42]]){
        mark(z,altitude,()=>{
          ctx.fillStyle='#55585b';ctx.fillRect(-length/2-.045,-.065,length+.09,.13);
          ctx.fillStyle='#d4d0b9';ctx.fillRect(-length/2,-.031,length,.061);
        });
      }
      for(const [z,altitude] of [[-8.72,-.68],[-7.62,-.68],[-6.55,-.68],[.30,.2],[1.22,.2],[2.05,.2]]){
        mark(z,altitude,()=>{
          ctx.beginPath();ctx.arc(0,0,.115,0,tau);ctx.fillStyle='#343d45';ctx.fill();
          ctx.strokeStyle='#a6adb1';ctx.lineWidth=.025;ctx.stroke();
        });
      }
    }
    paintFlightDeckWindows(ctx,body);
  });
}

function wingPaint(side,upper=false){
  return paintTexture(1024,512,ctx=>{
    ctx.fillStyle=wingColor;ctx.fillRect(0,0,1024,512);
    ctx.strokeStyle='#636c736c';ctx.lineWidth=2;
    for(const x of [108,242,354,517,698,824,946]){
      ctx.beginPath();ctx.moveTo(x,10);ctx.lineTo(x,505);ctx.stroke();
    }
    for(const y of [104,366,424]){
      ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1024,y);ctx.stroke();
    }
    if(upper){
      ctx.fillStyle='#30373d';ctx.fillRect(973,34,37,33);
      ctx.save();
      if(side>0)paintWingLettering(ctx);
      else paintWingInsignia(ctx,599,254);
      ctx.restore();
      return;
    }
    ctx.fillStyle='#272c32';ctx.fillRect(970,8,52,30);
    if(side>0){
      ctx.save();ctx.translate(721,243);
      ctx.rotate(-.07);ctx.fillStyle=ink;ctx.font='bold 108px Arial';ctx.textAlign='center';ctx.fillText('USAF',0,38);
      ctx.restore();
    }else paintWingInsignia(ctx,721,243);
  });
}

function paintWingLettering(ctx){
  // The reference centers the narrow lettering just outboard of the outer nacelle.
  const letters=[
    'M0 0H.16V.72Q.16 .86 .39 .86Q.61 .86 .61 .72V0H.77V.72Q.77 1 .39 1Q0 1 0 .72Z',
    'M.76 .13 .66 .25Q.53 .13 .37 .13Q.16 .13 .16 .26Q.16 .35 .4 .42Q.79 .51 .79 .73Q.79 1 .39 1Q.14 1 0 .84L.105 .725Q.25 .86 .41 .86Q.63 .86 .63 .73Q.63 .63 .36 .56Q0 .46 0 .26Q0 0 .37 0Q.62 0 .76 .13Z',
    'M.32 0H.49L.83 1H.66L.577 .746H.229L.145 1H-.02ZM.274 .606H.532L.405 .178Z',
    'M0 0H.73V.146H.16V.45H.65V.592H.16V1H0Z',
  ];
  ctx.translate(598,254);
  ctx.scale(58,114);
  ctx.translate(-1.88,-.5);
  ctx.fillStyle='#30373d';
  for(const letter of letters){
    ctx.fill(new Path2D(letter),'evenodd');
    ctx.translate(.99,0);
  }
}

function paintWingInsignia(ctx,u,v){
  const {width,height}=ctx.canvas;
  const halfSpan=C130.span/2,centerX=u/width*halfSpan,scale=3.25/insigniaWidth;
  const [,,leading,trailing]=stationAt(wing,centerX);
  const centerZ=mix(leading,trailing,v/height);
  paintStarAndBars(ctx,(x,y)=>{
    const [s,t]=foilUV(wing,[centerX+x*scale,0,centerZ+y*scale]);
    return [s*width,t*height];
  });
}

function paintTailFlag(ctx,centerX,centerY,side){
  const width=92,height=51;
  const left=centerX-width/2,top=centerY-height/2,stripeHeight=height/13;
  const cantonWidth=width*.40,cantonHeight=stripeHeight*7;
  const cantonX=side<0?left:left+width-cantonWidth;
  const white='#fffdfb';
  ctx.fillStyle=white;ctx.fillRect(left,top,width,height);
  ctx.fillStyle='#b31942';
  for(let stripe=0;stripe<13;stripe+=2){
    ctx.fillRect(left,top+stripe*stripeHeight,width,stripeHeight);
  }
  ctx.fillStyle='#0a3161';ctx.fillRect(cantonX,top,cantonWidth,cantonHeight);
  ctx.fillStyle=white;
  ctx.beginPath();
  for(let row=0;row<9;row++){
    const stagger=row%2,y=top+(row+1)*cantonHeight/10;
    for(let column=0;column<6-stagger;column++){
      const x=cantonX+(2*column+1+stagger)*cantonWidth/12;
      for(let point=0;point<10;point++){
        const angle=point*Math.PI/5-Math.PI/2,radius=point%2?.382:1;
        const starX=x+1.43*radius*Math.cos(angle),starY=y+1.50*radius*Math.sin(angle);
        if(point===0)ctx.moveTo(starX,starY);
        else ctx.lineTo(starX,starY);
      }
      ctx.closePath();
    }
  }
  ctx.fill();
}

function tailPaint(side){
  return paintTexture(768,512,ctx=>{
    ctx.fillStyle=skinColor;ctx.fillRect(0,0,768,512);
    // Dark patch at the leading-edge root, traced in the fin's side elevation.
    const patch=[[7.10,2.53],[7.17,2.78],[7.88,2.95],[8.70,3.92],[9.78,3.48],[9.18,2.69]];
    ctx.beginPath();
    for(const [z,y] of patch){
      const u=(z-3)/11.3;
      ctx.lineTo(768*(side<0?u:1-u),512*(8.90-y)/7.06);
    }
    ctx.closePath();
    ctx.fillStyle='#232528';ctx.fill();
    const stripeY=295;
    ctx.fillStyle='#242629';ctx.fillRect(0,stripeY,768,27);
    for(let row=0;row<3;row++)for(let column=0;column<13;column++){
      const start=side<0?418:207;
      ctx.fillStyle=(row+column)%2?'#272224':'#f2bf40';
      ctx.fillRect(start+column*11,row*9+stripeY,11,9);
    }
    ctx.textAlign='center';ctx.fillStyle='#eec451';ctx.font='italic bold 21px Georgia';
    ctx.fillText('Baltimore',side<0?607:161,stripeY+21);
    ctx.fillStyle=ink;ctx.font='bold 25px Arial';
    const center=side<0?588:180;
    ctx.fillText('ANG',center,stripeY-15);
    ctx.font='25px Arial';ctx.fillText('71351',center,stripeY+58);
    paintTailFlag(ctx,center,197,side);
  });
}

export function spanSection(profile,start,end){
  return [stationAt(profile,start),...profile.filter(([x])=>x>start&&x<end),stationAt(profile,end)];
}

export function symmetricFoilSection(chord,depth){
  const half=depth*Math.sqrt(Math.max(0,4*chord*(1-chord)));
  return [half,-half];
}

function foilSectionAt(section,leading,trailing,depth,z){
  return section((z-leading)/(trailing-leading),depth);
}

function foilUV(profile,[x,,z]){
  const [,,leading,trailing]=stationAt(profile,x);
  return [x/(C130.span/2),(z-leading)/(trailing-leading)];
}

export function fixedFoil(parent,name,profile,stations,finish,hingeZ,section=symmetricFoilSection){
  const geometry=loft(stations,([x,y,leading,trailing,depth],angle)=>{
    const end=hingeZ?hingeZ(x)+.014:trailing;
    const z=mix(leading,end,(1-Math.cos(angle))/2);
    const [upper,lower]=foilSectionAt(section,leading,trailing,depth,z);
    return [x,y+Math.sign(Math.sin(angle))*(Math.sin(angle)>=0?upper:-lower),z];
  },vertex=>foilUV(profile,vertex),80,false,true,Array.isArray(finish));
  return part(parent,name,geometry,finish);
}

function addHingeSeam(parent,name,stations,hinge,finish,section){
  const positions=[],indices=[];
  for(const [side,offsets] of [[1,[.065,.020]],[-1,[.020,.065]]]){
    const start=positions.length/3;
    stations.forEach(([x,y,leading,trailing,depth],index)=>{
      const hingeZ=hinge(x).z;
      for(const offset of offsets){
        const z=hingeZ-offset;
        const [upper,lower]=foilSectionAt(section,leading,trailing,depth,z);
        positions.push(x,y+(side>0?upper:lower)+side*.004,z);
      }
      if(index>0){
        const a=start+(index-1)*2,b=a+2;
        indices.push(a,a+1,b,b,a+1,b+1);
      }
    });
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  part(parent,name+' hinge seam',geometry,finish).castShadow=false;
}

export function control(parent,name,profile,panel,finish,side,fixedName,seamFinish,section=symmetricFoilSection){
  const [start,end,innerChord,outerChord]=panel;
  const stations=spanSection(profile,start,end);
  const hingePoint=([x,y,leading,trailing,depth],chord)=>{
    const [upper,lower]=section(chord,depth);
    return new THREE.Vector3(x,y+(upper+lower)/2,mix(leading,trailing,chord));
  };
  const pivot=hingePoint(stations[0],innerChord);
  const tip=hingePoint(stations.at(-1),outerChord);
  const axis=tip.clone().sub(pivot).normalize();
  const hinge=x=>pivot.clone().lerp(tip,(x-start)/(end-start));
  const up=new THREE.Vector3(0,1,0).addScaledVector(axis,-axis.y).normalize();
  const rear=axis.clone().cross(up);
  const vertical=new THREE.Vector3(0,1,0);

  fixedFoil(parent,fixedName,profile,stations,finish,x=>hinge(x).z,section);
  if(seamFinish)addHingeSeam(parent,name,stations,hinge,seamFinish,section);
  const geometry=loft(stations,([x,y,leading,trailing,depth],angle)=>{
    const center=hinge(x);
    const [hingeUpper,hingeLower]=foilSectionAt(section,leading,trailing,depth,center.z);
    const radius=(hingeUpper-hingeLower)*.45;
    const z=mix(center.z-radius,trailing,(1-Math.cos(angle))/2);
    const offset=z-center.z,sign=Math.sign(Math.sin(angle));
    // The rounded nose is centered on the actual swept hinge and overlaps the fixed skin.
    if(offset<0){
      const height=Math.sqrt(Math.max(0,radius*radius-offset*offset));
      return center.addScaledVector(rear,offset).addScaledVector(up,sign*height).sub(pivot).toArray();
    }
    const progress=offset/(trailing-center.z);
    const [upper,lower]=foilSectionAt(section,leading,trailing,depth,z);
    const camber=(upper+lower)/2;
    const height=(upper-lower)/2*mix(.90,1,progress);
    const normal=up.clone().lerp(vertical,progress);
    center.set(x,mix(center.y,y+camber,progress),z).addScaledVector(normal,sign*height);
    return center.sub(pivot).toArray();
  },vertex=>foilUV(profile,[vertex[0]+pivot.x,vertex[1]+pivot.y,vertex[2]+pivot.z]),80,false,true,Array.isArray(finish));
  const surface=part(parent,name,geometry,finish,pivot.toArray());
  surface.userData.hingeAxis=axis;
  surface.userData.side=side;
  return surface;
}

function pod(parent,name,stations,finish,position,uv=(_vertex,turn)=>[0,turn]){
  return part(parent,name,loft(stations,([z,x,y,center],a)=>[x*Math.cos(a),center+y*Math.sin(a),z],
    uv,48),finish,position);
}

const fuelTankStations=[
  [-4.96,0,0,.04],[-4.89,.20,.21,.05],[-4.76,.37,.36,.045],
  [-4.52,.52,.49,.035],[-4.20,.60,.57,.015],[-3.77,.64,.615,0],
  [-3.06,C130_FUEL_TANK_RADIUS,.64,0],[-1.78,C130_FUEL_TANK_RADIUS,.64,0],[-.60,.645,.625,0],
  [.34,.61,.575,.01],[1.07,.52,.49,.025],[1.76,.39,.35,.04],
  [2.34,.265,.23,.055],[2.78,.164,.132,.07],[3.09,.087,.071,.079],
  [3.19,.062,.056,.08],[3.25,0,0,.08],
];
const fuelTankU=z=>(z-fuelTankStations[0][0])/(fuelTankStations.at(-1)[0]-fuelTankStations[0][0]);

export function fuelTankFinish(paintTrim,baseColor){
  const finish=material(baseColor??'#96979a',.15,.49);
  finish.map=paintTexture(1024,256,ctx=>{
    const {width,height}=ctx.canvas;
    if(baseColor)ctx.fillStyle=baseColor;
    else{
      const paint=ctx.createLinearGradient(0,0,0,height);
      for(const [turn,color] of [[0,'#969797'],[.25,'#a3a3a1'],[.5,'#969797'],[.75,'#85898b'],[1,'#969797']])paint.addColorStop(turn,color);
      ctx.fillStyle=paint;
    }
    ctx.fillRect(0,0,width,height);

    paintTrim?.(ctx);
    ctx.lineWidth=1.4;ctx.strokeStyle='#555a6155';
    for(const z of [-4.2,-2.39,.34,1.76,3.09]){
      const x=fuelTankU(z)*width;
      ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,height);ctx.stroke();
    }
    ctx.fillStyle=baseColor??'#777b80';ctx.fillRect(fuelTankU(3.09)*width,0,width-fuelTankU(3.09)*width,height);
  });
  if(finish.map)finish.color.set(0xffffff);
  return finish;
}

export function addWingFuelTank(parent,tankFinish,pylonFinish,span=7.55,{tankLift=0,pylonProfileFor}={}){
  const tankCenter=.56+tankLift;
  pod(parent,'External wing fuel tank',fuelTankStations,tankFinish,[span,tankCenter,0],
    ([,,z],turn)=>[fuelTankU(z),turn]);
  const tankRoof=z=>{
    const [,,height,y]=stationAt(fuelTankStations,z);
    return tankCenter+y+height;
  };
  const pylonStations=pylonProfileFor?pylonProfileFor(tankRoof):[
    [-3.66,0,0,1.42],[-3.46,.13,.24,1.55],[-3.18,.22,.39,1.60],
    [-2.57,.27,.46,1.60],[-1.64,.27,.46,1.60],[-.94,.21,.37,1.54],
    [-.46,.07,.17,1.35],[-.36,0,0,1.20],
  ];
  const roundedSide=value=>Math.sign(value)*Math.abs(value)**.55;
  const pylon=loft(pylonStations,([z,width,height,center],angle)=>[
    width*roundedSide(Math.cos(angle)),center+height*roundedSide(Math.sin(angle)),z,
  ],(_vertex,turn)=>[0,turn],48,false,Boolean(pylonProfileFor));
  return part(parent,'External fuel tank pylon',pylon,pylonFinish,[span,0,0]);
}

const propellerRadius=2.09;

function propellerBladeFinish(){
  const map=paintTexture(192,512,ctx=>{
    const {width,height}=ctx.canvas;
    const tipEnd=height*.065,rootStart=height*.66;
    ctx.fillStyle='#22272b';
    ctx.fillRect(0,0,width,height);
    const silver=ctx.createLinearGradient(0,0,width,0);
    for(const [stop,color] of [[0,'#777c7f'],[.24,'#a2a5a5'],[.43,'#c5c5bf'],[.74,'#b3b5b5'],[1,'#878d90']]){
      silver.addColorStop(stop,color);
    }
    ctx.fillStyle=silver;
    ctx.fillRect(0,tipEnd,width,rootStart-tipEnd);
    ctx.fillStyle='#e3e1d539';
    ctx.fillRect(0,rootStart-14,width,14);

    let grain=1351;
    for(let i=0;i<1200;i++){
      grain=(Math.imul(1664525,grain)+1013904223)>>>0;
      const x=(grain&255)*width/256;
      const y=tipEnd+(grain>>>16)*(rootStart-tipEnd)/65536;
      ctx.fillStyle=grain&256?'#ecebe527':'#363e451c';
      ctx.fillRect(x,y,1,1+(grain>>>10&3));
    }
    ctx.fillStyle='#c5a457';
    ctx.beginPath();ctx.ellipse(104,287,8,15,0,0,tau);ctx.fill();
    ctx.fillStyle='#8f2628';
    ctx.beginPath();ctx.ellipse(104,287,6,12,0,0,tau);ctx.fill();
    ctx.strokeStyle='#eee5cf';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(101,296);ctx.lineTo(107,278);ctx.stroke();

    ctx.fillStyle='#d2d4d2';ctx.font='bold 7px sans-serif';
    ctx.fillText('NO STEP',120,360);
    ctx.fillText('BLADE ASSY',51,381);
    ctx.fillText('PROPELLER',51,390);
  });
  const finish=material(map?0xffffff:0xb5b6b3,.34,.45);
  finish.map=map;
  return finish;
}

function makePropeller(parent,bladeFinish,spinnerFinish,x,y,z){
  const prop=new THREE.Group();
  prop.name='Four-blade propeller';prop.position.set(x,y,z);parent.add(prop);
  const blade=new THREE.Shape();
  blade.moveTo(-.082,.19);blade.lineTo(-.25,.42);
  blade.quadraticCurveTo(-.29,.53,-.248,.68);
  blade.quadraticCurveTo(-.247,1.39,-.214,2.012);
  blade.quadraticCurveTo(-.212,2.054,-.169,2.056);
  blade.lineTo(.193,2.056);blade.quadraticCurveTo(.236,2.051,.238,2.013);
  blade.quadraticCurveTo(.276,1.41,.226,.78);
  blade.quadraticCurveTo(.214,.68,.283,.60);blade.lineTo(.237,.42);
  blade.lineTo(.082,.19);blade.closePath();
  const shape=new THREE.ExtrudeGeometry(blade,{
    depth:.043,bevelEnabled:true,bevelSegments:2,bevelSize:.012,bevelThickness:.012,curveSegments:8,
  });
  const positions=shape.attributes.position,uv=shape.attributes.uv;
  for(let i=0;i<positions.count;i++){
    const bx=positions.getX(i),by=positions.getY(i),bz=positions.getZ(i);
    // Read the blade markings from either face and pitch the blade about its span.
    const paintX=bz<.0215?-bx:bx;
    uv.setXY(i,(paintX+.32)/.64,(2.068-by)/1.90);
    positions.setZ(i,bz+bx*.13);
  }
  shape.computeVertexNormals();
  for(let i=0;i<4;i++){
    const group=new THREE.Group();group.rotation.z=i*tau/4;prop.add(group);
    part(group,'Broad propeller blade',shape,bladeFinish);
  }
  pod(prop,'Propeller spinner',[
    [-.427,0,0,0],[-.449,.042,.042,0],[-.532,.058,.058,0],[-.545,.079,.079,0],
    [-.529,.111,.111,0],[-.455,.214,.214,0],[-.335,.309,.309,0],
    [-.190,.370,.370,0],[-.046,.391,.391,0],[.096,.382,.382,0],[.174,.351,.351,0],
  ],spinnerFinish,[0,0,0]);
  return prop;
}

const wheelPodStations=[
  [-5.55,0,0,-1.31],[-5.22,.29,.26,-1.37],[-4.35,.52,.54,-1.42],
  [-3.30,.62,.58,-1.43],[-1.20,.63,.57,-1.42],[.85,.55,.49,-1.38],
  [1.36,.42,.37,-1.32],[1.49,.39,.34,-1.30],[1.57,0,0,-1.28],
];
const wheelPodU=z=>(z-wheelPodStations[0][0])/(wheelPodStations.at(-1)[0]-wheelPodStations[0][0]);

function readWheelPodSkin(ctx){
  const {width,height}=ctx.canvas;
  const pixelsPerMeter=width/(tailEnd-nose);
  const start=Math.floor((wheelPodStations[0][0]-nose)*pixelsPerMeter);
  const end=Math.ceil((wheelPodStations.at(-1)[0]-nose)*pixelsPerMeter);
  return {start,pixelsPerMeter,image:ctx.getImageData(start,0,end-start,height)};
}

function paintWheelPodSkin(ctx,side,source){
  const {width,height}=ctx.canvas;
  const {start,pixelsPerMeter,image}=source;
  const projected=ctx.createImageData(width,height);
  const sin=Array.from({length:height},(_,row)=>Math.sin(tau*(row+.5)/height));
  const front=wheelPodStations[0][0],aft=wheelPodStations.at(-1)[0];
  for(let column=0;column<width;column++){
    const z=mix(front,aft,(column+.5)/width);
    const [,,radius,center]=stationAt(wheelPodStations,z);
    const [,,bottom,top]=stationAt(fuselage,z);
    const hullColumn=Math.floor((z-nose)*pixelsPerMeter)-start;
    for(let row=0;row<height;row++){
      // Sample the hull at the same height as this point on the fairing.
      const turn=hullTurnAtHeight(center+radius*sin[row],bottom,top,side);
      const hullRow=Math.floor((turn+1)%1*image.height);
      const from=(hullRow*image.width+hullColumn)*4,to=(row*width+column)*4;
      for(let channel=0;channel<4;channel++)projected.data[to+channel]=image.data[from+channel];
    }
  }
  ctx.putImageData(projected,0,0);
}

let wheelPodLettering;
function wheelPodPaint(side,skin){
  const map=paintTexture(1024,256,ctx=>paintWheelPodSkin(ctx,side,skin));
  if(!map)return null;
  wheelPodLettering??=new Promise(resolve=>{
    const image=new Image();
    image.onload=()=>resolve(image);
    image.onerror=()=>resolve(null);
    image.src=C130_WHEEL_FAIRING_LETTERING;
  });
  wheelPodLettering.then(image=>{
    if(!image)return;
    const {width,height}=map.image,ctx=map.image.getContext('2d');
    const scale=28/72;
    // The lettering crosses the texture seam along the outboard center of the pod.
    for(const y of [0,height]){
      ctx.save();ctx.translate(wheelPodU(-1.62)*width,y);ctx.scale(-side*scale,-scale);
      ctx.drawImage(image,-image.width/2,-image.height/2);
      ctx.restore();
    }
    map.needsUpdate=true;
  });
  return map;
}

function addRearSideDoor(parent,side,finish){
  const aft=rearSideDoor.z+rearSideDoor.width/2;
  const skinWidth=(z,y)=>{
    const [,width,bottom,top]=stationAt(fuselage,z);
    const sine=(2*y-bottom-top)/(top-bottom);
    return width*Math.sqrt(Math.max(0,1-sine*sine));
  };
  const hingeX=skinWidth(aft,sideDoorSill+sideDoorHeight/2);
  const hinge=new THREE.Group();hinge.name='Rear side door hinge';
  hinge.position.set(side*hingeX,sideDoorSill,aft);hinge.visible=false;parent.add(hinge);
  const panel=new THREE.ShapeGeometry(sideDoorOutline(rearSideDoor),10);
  const vertices=panel.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const z=vertices.getX(i),y=vertices.getY(i);
    vertices.setXYZ(i,side*(skinWidth(z,y)-hingeX),y-sideDoorSill,z-aft);
  }
  panel.computeVertexNormals();
  const doorFinish=finish.clone();doorFinish.color.set(hullColor);doorFinish.side=THREE.DoubleSide;
  part(hinge,'Rear side door panel',panel,doorFinish);
  const handleY=sideDoorSill+sideDoorHeight*.55,handleZ=rearSideDoor.z-rearSideDoor.width*.30;
  part(hinge,'Rear side door handle',new THREE.BoxGeometry(.025,.045,.13),
    new THREE.MeshStandardMaterial({color:ink}),
    [side*(skinWidth(handleZ,handleY)-hingeX+.020),handleY-sideDoorSill,handleZ-aft]);
  return hinge;
}

function addCockpitBulkhead(parent){
  const z=-9.98;
  const [,halfWidth,bottom,top]=stationAt(fuselage,z);
  const center=(top+bottom)/2;
  const width=halfWidth-.04,radius=(top-bottom)/2-.04;
  const outline=new THREE.Shape();
  outline.absellipse(0,center,width,radius,0,tau);
  outline.closePath();
  const wall=part(parent,'Hercules cockpit bulkhead',new THREE.ShapeGeometry(outline,56),
    new THREE.MeshBasicMaterial({color:0x272b2b,toneMapped:false}),[0,0,z]);
  wall.rotation.y=Math.PI;
  wall.castShadow=wall.receiveShadow=false;

  if(typeof document==='undefined')return wall;
  new THREE.TextureLoader().load(C130_CABIN_PHOTO,map=>{
    map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=8;
    // Fill the bulkhead without stretching the proportions of the cargo cabin.
    const aspect=map.image.width/map.image.height;
    const photoWidth=Math.max(width*2,radius*2*aspect);
    const photoHeight=photoWidth/aspect;
    const position=wall.geometry.attributes.position,uv=wall.geometry.attributes.uv;
    for(let i=0;i<position.count;i++){
      uv.setXY(i,.5+position.getX(i)/photoWidth,.5+(position.getY(i)-center)/photoHeight);
    }
    uv.needsUpdate=true;
    wall.material.color.setHex(0xffffff);
    wall.material.map=map;
    wall.material.needsUpdate=true;
  });
  return wall;
}

export function addFlightDeckBackdrop(parent,profile,{name,forward,aft,floorY,ceilingY,liner=C130_FLIGHT_DECK_LINER},rearGeometry){
  const room=new THREE.Group();room.name=name;parent.add(room);
  const photoMap={value:null},photoReady={value:false};
  const stations=spanSection(profile,forward,aft);
  const photo=new THREE.MeshBasicMaterial({color:0x293136,toneMapped:false});
  const photoU=(panel,u)=>(panel+mix(.018,.982,THREE.MathUtils.clamp(u,0,1)))/3;
  const photoV=y=>THREE.MathUtils.clamp((y-floorY)/(ceilingY-floorY),0,1);
  const wallWidth=([,width,bottom,top],y)=>{
    const sine=(2*y-top-bottom)/(top-bottom);
    return .92*width*Math.sqrt(Math.max(0,1-sine*sine));
  };
  const rearStation=stations.at(-1);
  if(!rearGeometry){
    const [,width,bottom,top]=rearStation;
    const outline=new THREE.Shape();
    outline.absellipse(0,(top+bottom)/2,width-.04,(top-bottom)/2-.04,0,tau);
    rearGeometry=new THREE.ShapeGeometry(outline,56);
  }else rearGeometry=rearGeometry.clone();
  const rearWall=part(room,'Flight deck rear photo',rearGeometry,photo,[0,0,aft]);
  rearWall.rotation.y=Math.PI;
  rearWall.castShadow=rearWall.receiveShadow=false;
  const {position,uv}=rearWall.geometry.attributes;
  const rearHalfWidth=wallWidth(rearStation,(floorY+ceilingY)/2);
  for(let i=0;i<position.count;i++){
    uv.setXY(i,photoU(1,.5+position.getX(i)/(2*rearHalfWidth)),photoV(position.getY(i)));
  }

  const floorOutline=new THREE.Shape();
  for(const side of [-1,1]){
    const edge=side<0?stations:[...stations].reverse();
    edge.forEach((station,i)=>{
      const x=side*wallWidth(station,floorY),z=station[0];
      if(side<0&&i===0)floorOutline.moveTo(x,-z);
      else floorOutline.lineTo(x,-z);
    });
  }
  floorOutline.closePath();
  const floor=part(room,'Flight deck floor',new THREE.ShapeGeometry(floorOutline),
    new THREE.MeshBasicMaterial({color:0x22282c,side:THREE.DoubleSide}),[0,floorY,0]);
  floor.rotation.x=-Math.PI/2;
  floor.castShadow=floor.receiveShadow=false;

  if(typeof document!=='undefined')new THREE.TextureLoader().load(liner,map=>{
    map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=8;
    photo.color.setHex(0xffffff);
    photo.map=map;
    photo.needsUpdate=true;
    photoMap.value=map;
    photoReady.value=true;
  });
  return {room,photoMap,photoReady,forward,aft,floorY,ceilingY};
}

export function applyFlightDeckInterior(shader,deck,cabinView,{insideColor='.090,.099,.094',limitExteriorToDeck=false}={}){
  shader.uniforms.flightDeckCabinView=cabinView;
  shader.uniforms.flightDeckMap=deck.photoMap;
  shader.uniforms.flightDeckReady=deck.photoReady;
  shader.vertexShader='varying vec3 flightDeckPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    flightDeckPosition=position;
  `);
  shader.fragmentShader=`
    uniform float flightDeckCabinView;
    uniform sampler2D flightDeckMap;
    uniform bool flightDeckReady;
    varying vec3 flightDeckPosition;
  `+shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    bool flightDeckWall=flightDeckPosition.z>=${deck.forward.toFixed(3)} &&
      flightDeckPosition.z<=${deck.aft.toFixed(3)} && flightDeckPosition.y>=${deck.floorY.toFixed(3)};
    ${limitExteriorToDeck?'if(!gl_FrontFacing && flightDeckCabinView<.5 && !flightDeckWall)discard;':''}
    if(!gl_FrontFacing && (flightDeckCabinView>.5 || flightDeckWall))diffuseColor.rgb=vec3(${insideColor});
  `).replace('#include <opaque_fragment>',`
    if(!gl_FrontFacing && flightDeckWall && flightDeckReady){
      float along=(flightDeckPosition.z-(${deck.forward.toFixed(3)}))/(${(deck.aft-deck.forward).toFixed(3)});
      float across=flightDeckPosition.x>0.0?mix(.018,.982,along):2.0+mix(.018,.982,1.0-along);
      float height=clamp((flightDeckPosition.y-(${deck.floorY.toFixed(3)}))/(${(deck.ceilingY-deck.floorY).toFixed(3)}),0.0,1.0);
      outgoingLight=texture2D(flightDeckMap,vec2(across/3.0,height)).rgb;
    }
    #include <opaque_fragment>
  `);
}

export function makeC130Aircraft(){
  const group=new THREE.Group();group.name='C-130 Hercules';group.userData.livery='c130';
  const gray=material(skinColor,.10,.52),metal=material('#a5adb2',.52,.36),
    dark=material('#292f36',.10,.40),rubber=material('#23272b',0,.90);
  const bladeFinish=propellerBladeFinish();
  const tankFinish=fuelTankFinish();
  const nacelleFinish=addAirframeWeathering(gray.clone(),[
    [[.43,-.11,-3.40],[.23,.20,.56],.54],
  ],{mirror:false});
  const exhaustFinish=addAirframeWeathering(metal.clone(),[
    [[0,-.08,0],[.22,.20,.22],.40],
  ]);
  const shell=material(0xffffff,.14,.48);
  const body=part(group,'Tapered fuselage',loft(fuselage,fuselagePoint,bodyUV),shell);
  const rearDoorsOpen={value:false};
  const rearDoors=[-1,1].map(side=>addRearSideDoor(group,side,gray));
  const bulkhead=addCockpitBulkhead(group);
  const deck=addFlightDeckBackdrop(group,fuselage,{
    name:'Hercules flight deck backdrop',forward:-14.08,aft:bulkhead.position.z-.03,floorY:-.65,ceilingY:1.80,
  },bulkhead.geometry);
  const fairingSkin={};
  shell.map=fuselagePaint(body,fairingSkin);
  shell.side=THREE.DoubleSide;
  shell.bumpMap=paintTexture(2048,512,ctx=>{
    ctx.fillStyle='#808080';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    paintBodyJoints(ctx,true);
    fairingSkin.bump=readWheelPodSkin(ctx);
  });
  if(shell.bumpMap){
    shell.bumpMap.colorSpace=THREE.NoColorSpace;
    shell.bumpScale=.011;
  }
  const cabinView={value:0};shell.userData.cabinView=cabinView;
  shell.alphaTest=.5;
  shell.onBeforeCompile=shader=>{
    applyFlightDeckInterior(shader,deck,cabinView);
    shader.uniforms.c130RearDoorsOpen=rearDoorsOpen;
    shader.fragmentShader='uniform bool c130RearDoorsOpen;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      if(c130RearDoorsOpen){
        vec2 door=abs(flightDeckPosition.zy-vec2(${rearSideDoor.z.toFixed(3)},${(sideDoorSill+sideDoorHeight/2).toFixed(3)}));
        vec2 rounded=door-vec2(${(rearSideDoor.width/2-sideDoorRadius).toFixed(3)},${(sideDoorHeight/2-sideDoorRadius).toFixed(3)});
        if(length(max(rounded,0.0))<${sideDoorRadius.toFixed(3)})discard;
      }
    `);
  };
  addAirframeWeathering(shell,[
    [[1.61,-.72,-10.20],[.38,.17,.76],.20],
    [[1.11,-.90,10.77],[.50,.25,1.14],.24],
  ]);
  group.userData.cockpitShell=shell;group.userData.cockpitGlass=[];
  if(shell.map){
    const exteriorOpacity=.42;
    const glazing=new THREE.MeshPhysicalMaterial({map:shell.map,color:0x2c4353,roughness:.15,
      metalness:0,clearcoat:.76,transparent:true,opacity:exteriorOpacity,depthWrite:false,side:THREE.DoubleSide});
    glazing.userData.exteriorOpacity=exteriorOpacity;
    glazing.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
        'if(texture2D(map,vMapUv).a>=.5)discard;');
    };
    const panes=part(group,'Hercules flight deck glazing',body.geometry,glazing);
    panes.castShadow=panes.receiveShadow=false;
    group.userData.cockpitGlass.push(glazing);
  }
  const flaps=[],ailerons=[],elevators=[],propellers=[],wheels=[],gearLegs=[];
  const propellerBlurUpdates=[];
  const finFinishes=[-1,1].map(side=>{
    const finish=material(0xffffff);finish.map=tailPaint(side);return finish.map?finish:gray;
  });
  const rudderPivotY=2.25,rudderPivotZ=12.91,rudderSweep=-.072;
  const rudderHinge=y=>rudderPivotZ+(y-rudderPivotY)*rudderSweep;
  const rudder=new THREE.Group();rudder.position.set(0,rudderPivotY,rudderPivotZ);group.add(rudder);
  for(const moving of [false,true]){
    const originY=moving?rudderPivotY:0,originZ=moving?rudderPivotZ:0;
    const sections=moving?fin.slice(1):fin;
    const skin=loft(sections,([y,leading,trailing,width],angle)=>{
      const hinge=rudderHinge(y);
      const front=moving?hinge+.014:leading;
      const back=moving?trailing:y<rudderPivotY?trailing:hinge-.014;
      return [width*Math.sin(angle)*(moving?.43:1),y-originY,mix(front,back,(1-Math.cos(angle))/2)-originZ];
    },([x,y,z])=>{
      const u=(z+originZ-3)/11.3;
      return [x<0?u:1-u,(8.90-y-originY)/7.06];
    },64,true);
    const indices=skin.index.array,faces=[[],[]];
    for(let i=0;i<indices.length;i+=6){
      faces[Math.floor(i/6)%64<32?1:0].push(...indices.subarray(i,i+6));
    }
    skin.setIndex([...faces[0],...faces[1]]);
    skin.addGroup(0,faces[0].length,0);
    skin.addGroup(faces[0].length,faces[1].length,1);
    part(moving?rudder:group,moving?'Rudder':'Swept vertical tail',skin,finFinishes);
  }
  for(const side of [-1,1]){
    const mirror=new THREE.Group();mirror.scale.x=side;group.add(mirror);
    part(group,'Wingtip light',new THREE.SphereGeometry(.09,12,8),gray,[side*20.11,2.73,-1.13]);
    const wingFinish=[true,false].map(upper=>{
      const finish=material(0xffffff);finish.map=wingPaint(side,upper);
      if(!finish.map)finish.color.set(wingColor);
      return finish;
    });
    for(const [name,start,end] of [
      ['Fixed inner wing',wing[0][0],flapPanel[0]],
      ['Fixed wingtip',aileronPanel[1],wing.at(-1)[0]],
    ])fixedFoil(mirror,name,wing,spanSection(wing,start,end),wingFinish);
    const joint=spanSection(wing,flapPanel[1],aileronPanel[0]);
    fixedFoil(mirror,'Fixed skin between flap and aileron',wing,joint,wingFinish,x=>{
      const [,,leading,trailing]=stationAt(joint,x);
      const t=(x-flapPanel[1])/(aileronPanel[0]-flapPanel[1]);
      return mix(leading,trailing,mix(flapPanel[3],aileronPanel[2],t));
    });
    flaps.push(control(mirror,'Inboard flap',wing,flapPanel,wingFinish,side,'High-mounted wing ahead of flaps'));
    ailerons.push(control(mirror,'Outboard aileron',wing,aileronPanel,wingFinish,side,'High-mounted wing ahead of aileron'));
    fixedFoil(mirror,'Fixed stabilizer root',tail,spanSection(tail,tail[0][0],elevatorPanel[0]),gray);
    fixedFoil(mirror,'Fixed stabilizer tip',tail,spanSection(tail,elevatorPanel[1],tail.at(-1)[0]),gray);
    elevators.push(control(mirror,'Elevator',tail,elevatorPanel,gray,side,'Horizontal stabilizer'));
    const wheelPodFinish=material(hullColor,shell.metalness,shell.roughness);
    wheelPodFinish.map=wheelPodPaint(side,fairingSkin.color);
    if(wheelPodFinish.map)wheelPodFinish.color.set(0xffffff);
    wheelPodFinish.bumpMap=paintTexture(512,128,ctx=>paintWheelPodSkin(ctx,side,fairingSkin.bump));
    if(wheelPodFinish.bumpMap){
      wheelPodFinish.bumpMap.colorSpace=shell.bumpMap.colorSpace;
      wheelPodFinish.bumpScale=shell.bumpScale;
    }
    pod(mirror,'Main gear sponson',wheelPodStations,wheelPodFinish,[1.93,0,0],
      ([,,z],turn)=>[wheelPodU(z),turn]);
    const tankPylon=addWingFuelTank(mirror,tankFinish,gray);
    for(const face of [-1,1]){
      addPanelFasteners(tankPylon,'Fuel tank pylon fasteners',
        [-3.12,-2.86,-2.60,-2.34,-2.08,-1.82].map(z=>[0,1.54,z]),[face,0,0],.022);
    }
    for(const [x,y] of [[5.10,1.46],[10.15,1.70]]){
      const engine=pod(mirror,'Turboprop nacelle',[
        [-5.72,.39,.37,0],[-5.41,.48,.47,0],[-4.92,.50,.49,.015],[-4.05,.50,.48,.08],
        [-3.37,.47,.43,.13],[-2.82,.40,.37,.20],[-2.45,.22,.20,.23],[-2.33,.02,.02,.26]
      ],nacelleFinish,[x,y,0]);
      for(const face of [-1,1]){
        addPanelFasteners(engine,'Turboprop nacelle access fasteners',
          [-5.14,-4.91,-4.68,-4.45,-4.22].map(z=>[0,.18,z]),[face,0,0],.024);
      }
      const intake=part(engine,'Turboprop intake',new THREE.SphereGeometry(1,24,16),dark,[0,-.31,-5.38]);
      intake.scale.set(.26,.145,.35);
      const exhaust=part(engine,'Turboprop exhaust',new THREE.CylinderGeometry(.15,.19,.25,18),exhaustFinish,[.39,-.11,-3.86]);
      exhaust.rotation.z=Math.PI/2;
      const propeller=makePropeller(mirror,bladeFinish,dark,x,y,-5.79);
      propellers.push(propeller);
      propellerBlurUpdates.push(addRotorBlur(propeller,propeller.children.filter(part=>part.isGroup),{
        radius:propellerRadius,from:1170,to:2020,sweepColor:'147,150,150',
        tipBands:[[.91,'rgba(147,150,150,.12)'],[.945,'rgba(34,39,43,.16)']],
      }));
    }
  }
  for(const [index,{x,z,radius,width,track}] of C130_GEAR.entries()){
    const leg=new THREE.Group();
    leg.position.set(x,radius-C130.groundClearance,z);group.add(leg);gearLegs.push(leg);
    const offsets=track?[-track/2,track/2]:[0];
    for(const offset of offsets){
      const tire=part(leg,'Landing gear tire',new THREE.CylinderGeometry(radius,radius,width,32),rubber,[offset,0,0]);
      tire.rotation.z=Math.PI/2;wheels.push(tire);
      const rim=part(leg,'Wheel hub',new THREE.CylinderGeometry(radius*.60,radius*.60,width+.018,24),metal,[offset,0,0]);
      rim.rotation.z=Math.PI/2;
    }
    part(leg,'Landing gear strut',new THREE.CylinderGeometry(.085,.105,index===0?1.21:.72,16),metal,[0,.58,0]);
  }
  const aircraft={group,cockpitBackdrop:deck.room,
    get rearDoorsOpen(){return rearDoorsOpen.value;},
    setRearDoors(open){
      rearDoorsOpen.value=open;
      for(const [i,hinge] of rearDoors.entries()){
        hinge.rotation.y=open?(i===0?1:-1)*THREE.MathUtils.degToRad(95):0;
        hinge.visible=open;
      }
    },
    flaps,ailerons,elevators,rudder,rudderAxis:new THREE.Vector3(0,1,rudderSweep).normalize(),wheels,
    propeller:propellers[0],propellers,bodyPoint:point=>point.slice(),
    updatePropellerBlur:rpm=>{for(const update of propellerBlurUpdates)update(rpm);},
    pilotEye:[-.68,1.01,-12.39],cockpitEye:[-.68,1.01,-12.12],cockpitFov:73,
    dashboardPose:{position:[0,.0,-12.54],scale:[1.88,.95,1.02]},
    cameraSpan:C130.span,chaseTargetHeight:.22,chaseTargetZ:0,chaseFrameRadius:20.2,
  };
  addAircraftLights(aircraft,{tailLights:false,rearStrobeZ:15.02,wingStrobeMounts:[[-20.12,2.73,-1.08],[20.12,2.73,-1.08]]});
  addLandingLights(aircraft,'Hercules landing lights',[-1,1].map(side=>({
    name:'Wing landing light',point:[side*2.8,1.94,-3.51],facing:[0,0,-1],radius:.17,down:6,power:5300,
  })));
  let gearTarget=0;
  aircraft.gearPosition=0;
  aircraft.gearControl=(onGround,_height,_verticalSpeed,_airborneTime,kias)=>({
    direction:gearTarget===0?'up':'down',enabled:!onGround&&kias<=C130.gearLimitKias,
  });
  aircraft.toggleGear=(...conditions)=>{if(aircraft.gearControl(...conditions).enabled)gearTarget=1-gearTarget;};
  aircraft.updateGear=(dt,onGround)=>{
    if(onGround)gearTarget=0;
    const position=onGround?0:THREE.MathUtils.damp(aircraft.gearPosition,gearTarget,3,dt);
    aircraft.gearPosition=Math.abs(position-gearTarget)<.003?gearTarget:position;
    gearLegs.forEach((leg,i)=>{
      const {x,z,radius}=C130_GEAR[i];
      leg.position.set(x+(x===0?0:-Math.sign(x)*.26*position),radius-C130.groundClearance+1.55*position,z+(i===0?1.32*position:0));
      leg.rotation.x=i===0?-.85*position:0;
      leg.visible=aircraft.gearPosition<.99;
    });
  };
  return aircraft;
}
