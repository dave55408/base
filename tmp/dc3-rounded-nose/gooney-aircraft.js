import * as THREE from './vendor/three.module.js';
import {addRotorBlur} from './airframe-detail.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addLandingLights} from './landing-lights.js';
import {addWingFlex} from './max8-wing-flex.js';
import {addMax8UpperWinglet,addMax8SplitWinglets,MAX8_WINGTIP_STATION,MAX8_WINGTIP_LIGHT,MAX8_WINGTIP_STROBE} from './max8-aircraft.js';
import {part,loft,paintTexture,spanSection,fixedFoil,control,symmetricFoilSection,fuelTankFinish,addWingFuelTank,
  addFlightDeckBackdrop,applyFlightDeckInterior} from './c130-aircraft.js';
import {cessnaSection} from './rounded-wing.js';
import {createJetNozzleGeometry,createJetCoreMaterial,createJetCoreGlow,JET_NOZZLE_RADIUS,JET_NOZZLE_HALF_LENGTH} from './jet-aircraft.js';
import {GOONEY,GOONEY_GEAR} from './gooney-flight.js';

const tau=2*Math.PI,mix=THREE.MathUtils.lerp;
const nose=-GOONEY.length/2,tailTip=GOONEY.length/2;
const tailJetAxialScale=.5;
const tailNozzleRadius=JET_NOZZLE_RADIUS,tailNozzleUpperEdge=1.315;
const tailNozzleHalfLength=JET_NOZZLE_HALF_LENGTH*tailJetAxialScale;

const aftScoopStation=4.55,aftScoopAngle=.20,aftScoopPanelStation=5.90;
const passengerWindowStations=Array.from({length:13},(_,index)=>-3.85+.58*index);
const aftHatchStation=passengerWindowStations.at(-2),aftHatchAngle=.26,aftHatchHeight=1.12;
const liveryTextureHeight=1024,hatchHalfHeightPixels=49;
const observationDomes=[
  {name:'Upper wing observation dome',station:-7.42},
  {name:'Rear cargo observation dome',station:aftHatchStation},
];
const {observationDomeSize}=GOONEY;
const glazingFinish={color:0x344a53,roughness:.12,metalness:0,clearcoat:.8,clearcoatRoughness:.08,side:THREE.DoubleSide};
const alloy='#d7d4c8',upperFuselage='#e6e2d6',navy='#173a4c',green='#3e675a',red='#973f35',gold='#c9a16a';
const material=(color,metalness=.15,roughness=.44)=>new THREE.MeshStandardMaterial({color,metalness,roughness});

// Sample the aft fairing in half-width, crown height, and keel height.
const tailShoulderZ=5.89,tailEndZ=tailTip-2*tailNozzleHalfLength;
const tailContour=new THREE.CubicBezierCurve3(
  new THREE.Vector3(1,1.40,-.64),
  new THREE.Vector3(.79,1.32,-.20),
  new THREE.Vector3(.65,tailNozzleUpperEdge,.12),
  new THREE.Vector3(tailNozzleRadius,tailNozzleUpperEdge,tailNozzleUpperEdge-2*tailNozzleRadius),
);
const tailStations=Array.from({length:21},(_,index)=>{
  const t=index/20;
  const {x:width,y:top,z:bottom}=tailContour.getPoint(t);
  return [mix(tailShoulderZ,tailEndZ,t),width,(top-bottom)/2,(top+bottom)/2];
});

// A tapered radome, rounded transport cabin, and upswept tail.
const fuselage=[
  [nose,0,0,-.38],[-10.95,.21,.16,-.37],[-10.75,.40,.29,-.32],[-10.43,.61,.47,-.23],
  [-10.06,.80,.64,-.15],[-9.62,.97,.85,-.07],[-9.11,1.10,1.12,.01],[-8.50,1.21,1.35,.03],
  [-7.78,1.30,1.48,.04],[-6.50,1.36,1.51,.04],[-3.8,1.39,1.51,.04],[.0,1.39,1.51,.04],
  [2.65,1.36,1.47,.05],[4.42,1.20,1.28,.21],...tailStations,
];
const {span:wingSpan,referenceWingSpan,wingSpanScale}=GOONEY,engineStation=4.05;
const upperSpanScale=GOONEY.upperSpan/referenceWingSpan,upperChordScale=GOONEY.upperChordScale,upperGap=2.62,upperSectionScale=.60;
const interplaneBraceX=6.65;
const referenceWingX=x=>wingSpanScale*(x<=engineStation?x
  :mix(engineStation,referenceWingSpan/(2*wingSpanScale),(x-engineStation)/(GOONEY.baseSpan/2-engineStation)));
// Stretch the outer primary panel without moving the tanks, braces, or their upper-wing counterparts.
const outerPanelRoot=referenceWingX(8.8);
const stretchPrimarySpan=x=>x<=outerPanelRoot?x:
  mix(outerPanelRoot,wingSpan/2,(x-outerPanelRoot)/(referenceWingSpan/2-outerPanelRoot));
const braceStation=referenceWingX(6.08);
const wingBraceRoot=[1.18,-.61,-.50],wingBraceTip=[braceStation,1.35,.25];
const engineBraceTip=[engineStation-.50,.85,-2.58];
const engineBraceRun=(engineBraceTip[0]-wingBraceRoot[0])/(braceStation-wingBraceRoot[0]);
const engineBraceRoot=engineBraceTip.map((coordinate,axis)=>coordinate-engineBraceRun*(wingBraceTip[axis]-wingBraceRoot[axis]));
const wingProfile=[
  [0,1.36,-3.70,1.70,.33],[1.45,1.36,-3.67,1.75,.32],[4.05,1.40,-3.33,1.77,.29],
  [6.50,1.51,-2.48,1.93,.22],[8.8,1.69,-1.62,2.37,.15],
  [11.90,1.91,-.41,2.79,.081],[12.23,1.96,-.13,2.77,.053],[GOONEY.baseSpan/2,2.0,.10,2.65,.017],
].map(([x,...section])=>[referenceWingX(x),...section]);
const referenceWing=wingProfile.flatMap((station,i)=>{
  const next=wingProfile[i+1];
  if(!next)return [station];
  const steps=Math.ceil((next[0]-station[0])/.55);
  return Array.from({length:steps},(_,step)=>station.map((value,axis)=>mix(value,next[axis],step/steps)));
});
const mainWing=referenceWing.map(([x,...station])=>[stretchPrimarySpan(x),...station]);
const [primaryTipX]=mainWing.at(-1);
const wingSection=(profile,x)=>spanSection(profile,x,x)[0];
// Include the lower wing's sweep breakpoints to keep the setback consistent between stations.
const upperStations=[...new Set([
  ...referenceWing.map(([x])=>x*upperSpanScale),
  ...wingProfile.filter(([x])=>x>0&&x<GOONEY.upperSpan/2).map(([x])=>x),
])].sort((a,b)=>a-b);
const upperWing=upperStations.map(x=>{
  const [,y,front,back,depth]=wingSection(referenceWing,x/upperSpanScale);
  const [,,lowerLeading,lowerTrailing]=wingSection(referenceWing,x);
  const trailing=lowerTrailing+GOONEY.upperWingSetback*(lowerTrailing-lowerLeading);
  return [x,upperGap+y*upperSectionScale,trailing-(back-front)*upperChordScale,trailing,depth*upperSectionScale];
});

function wingletFit([tipX,tipY,leading,trailing]){
  const [jetTipX,jetTipY,jetLeading,jetTrailing]=MAX8_WINGTIP_STATION;
  const scale=(trailing-leading)/(jetTrailing-jetLeading);
  const origin=[tipX-jetTipX*scale,tipY-jetTipY*scale,leading-jetLeading*scale];
  return {origin,scale};
}
const primaryWingletFit=wingletFit(mainWing.at(-1)),upperWingletFit=wingletFit(upperWing.at(-1));
function mountWinglets(parent,{origin,scale}){
  const mount=new THREE.Group();
  mount.name='Winglet mount';
  mount.position.fromArray(origin);
  mount.scale.setScalar(scale);
  parent.add(mount);
  return mount;
}
function primaryWingletLight([x,y,z],side){
  const {origin,scale}=primaryWingletFit;
  return [side*(origin[0]+x*scale),origin[1]+y*scale,origin[2]+z*scale-GOONEY.wingForwardOffset];
}

function addTopPanelLines(parent,profile,lines,finish){
  parent.updateWorldMatrix(true,true);
  const skin=parent.children.filter(child=>child.isMesh);
  const localMatrix=parent.matrixWorld.clone().invert();
  const ray=new THREE.Raycaster();
  ray.ray.direction.set(0,-1,0).transformDirection(parent.matrixWorld);
  const halfWidth=.009;
  const points=[],indices=[];
  for(const [startX,endX,startChord,endChord] of lines){
    const alongSpan=startX!==endX;
    const steps=alongSpan?Math.ceil(Math.abs(endX-startX)/.12):16;
    const start=points.length/3;
    for(let i=0;i<=steps;i++){
      const fraction=i/steps;
      for(const side of [-1,1]){
        const x=mix(startX,endX,fraction)+(alongSpan?0:side*halfWidth);
        const [,,leading,trailing]=wingSection(profile,x);
        const z=mix(leading,trailing,mix(startChord,endChord,fraction))+(alongSpan?side*halfWidth:0);
        ray.ray.origin.set(x,8,z).applyMatrix4(parent.matrixWorld);
        const hit=ray.intersectObjects(skin,false)[0];
        const y=hit.point.applyMatrix4(localMatrix).y;
        points.push(x,y+.006,z);
      }
      if(i>0){
        const a=start+2*(i-1);
        indices.push(a,a+1,a+2,a+1,a+3,a+2);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  part(parent,'Upper surface panel lines',geometry,finish).castShadow=false;
}

const wingSectionSamples=256,wingBlend=GOONEY.wingSectionBlend;
const cessnaWingSections=Array.from({length:wingSectionSamples+1},(_,i)=>cessnaSection(i/wingSectionSamples,1));
const cessnaNoseCenter=cessnaWingSections[0].reduce((a,b)=>a+b)/2;
const cessnaTailCenter=cessnaWingSections.at(-1).reduce((a,b)=>a+b)/2;
const cessnaHalfDepth=Math.max(...cessnaWingSections.map(([top,bottom])=>(top-bottom)/2));

function blendedWingSection(chord,depth){
  const t=THREE.MathUtils.clamp(chord,0,1);
  const station=t*wingSectionSamples,index=Math.min(Math.floor(station),wingSectionSamples-1);
  const [top,bottom]=cessnaWingSections[index].map((value,side)=>
    mix(value,cessnaWingSections[index+1][side],station-index));
  const chordCenter=mix(cessnaNoseCenter,cessnaTailCenter,t);
  const scale=depth/cessnaHalfDepth;
  const [oldTop,oldBottom]=symmetricFoilSection(t,depth);
  // Blend normalized ordinates to preserve the local chord and wing incidence.
  return [mix(oldTop,(top-chordCenter)*scale,wingBlend),mix(oldBottom,(bottom-chordCenter)*scale,wingBlend)];
}

function wingBracePoint(x,z,upper=false){
  const [,y,leading,trailing,depth]=wingSection(upper?upperWing:mainWing,x);
  const chord=(z-leading)/(trailing-leading);
  const [top,bottom]=blendedWingSection(chord,depth);
  return [x,y+(upper?bottom:top),z];
}

const tankScale=GOONEY.fuelTankScale;
const [,tankReferenceY,tankReferenceLeading,,tankReferenceDepth]=wingSection(mainWing,8.20);
function fuelPylonProfile(tankRoof,{x,y:tankMountY,z:tankMountZ}){
  const [,wingY,leading,trailing,depth]=wingSection(mainWing,x);
  return Array.from({length:25},(_,index)=>{
    const fraction=index/24,z=mix(-3.66,-.36,fraction);
    const chord=(tankMountZ+z*tankScale-leading)/(trailing-leading);
    const wingBottom=wingY+blendedWingSection(chord,depth)[1];
    const top=(wingBottom+.032-tankMountY)/tankScale,bottom=tankRoof(z)-.045;
    const width=.024+.081*Math.sin(Math.PI*fraction);
    return [z,width,(top-bottom)/2,(top+bottom)/2];
  });
}

const stabilizerSpanScale=1.20**2,stabilizerHalfSpan=6.42*stabilizerSpanScale;
const [,,mainWingRootLeading,mainWingRootTrailing]=mainWing[0];
const tailRootLeading=6.62,tailChordScale=2.85/(mainWingRootTrailing-mainWingRootLeading);
const tailplane=referenceWing.map(([station,,leading,trailing,depth])=>{
  const x=station*stabilizerHalfSpan/(referenceWingSpan/2);
  const referenceX=x*wingSpanScale;
  const y=mix(wingSection(referenceWing,referenceX)[1],wingSection(upperWing,referenceX)[1],.5);
  return [
    x,y,
    tailRootLeading+(leading-mainWingRootLeading)*tailChordScale,
    tailRootLeading+(trailing-mainWingRootLeading)*tailChordScale,
    depth*.50,
  ];
});
const tailControl=[1.35*stabilizerSpanScale,6.12*stabilizerSpanScale,.73,.74];
const [,stabilizerRootY,stabilizerLeading]=tailplane[0];
const finTipY=5.49,finTipLeading=9.50;
const finSweep=(finTipLeading-stabilizerLeading)/(finTipY-stabilizerRootY);
const fin=[
  [1.04,.23],[1.62,.24],[stabilizerRootY,.24],[3.55,.20],
  [4.59,.147],[5.33,.093],[finTipY,.025],
].map(([y,width])=>[y,stabilizerLeading+(y-stabilizerRootY)*finSweep,width]);
const bodyUV=([,,z],turn)=>[(z-nose)/(tailTip-nose),turn];

function windowOutline(paths,outline,project,width,height){
  const contour=[];
  outline.forEach(([x,y],i)=>{
    const [nextX,nextY]=outline[(i+1)%outline.length];
    for(let step=0;step<12;step++){
      const t=step/12,uv=project(mix(x,nextX,t),mix(y,nextY,t));
      if(!uv)continue;
      const previous=contour.at(-1);
      contour.push([uv.x,previous?uv.y+Math.round(previous[1]-uv.y):uv.y]);
    }
  });
  if(contour.length<3)return;
  for(const wrap of [-1,0,1]){
    const [u,v]=contour[0];
    paths.moveTo(u*width,(v+wrap)*height);
    for(const [x,y] of contour.slice(1))paths.lineTo(x*width,(y+wrap)*height);
    paths.closePath();
  }
}

function paintBelt(ctx,fillBelly=false,gapScale=1){
  const {width,height}=ctx.canvas;
  const wraps=gapScale===1?[0]:[-1,0,1];
  const ribbon=(low,high,color)=>{
    ctx.fillStyle=color;
    for(const wrap of wraps){
      ctx.beginPath();
      for(let i=0;i<=72;i++)ctx.lineTo(width*i/72,height*(low(i/72)+wrap));
      for(let i=72;i>=0;i--)ctx.lineTo(width*i/72,height*(high(i/72)+wrap));
      ctx.closePath();ctx.fill();
    }
  };
  const belt=fraction=>{
    const z=mix(nose,tailTip,fraction);
    return .55+.020*Math.exp(-((z/5)**2))-.035*THREE.MathUtils.smoothstep(z,3,tailTip);
  };
  if(fillBelly)ribbon(belt,fraction=>1.5-belt(fraction),navy);
  const greenOffset=.026,greenWidth=.016,goldWidth=.006;
  const stripes=[
    [greenOffset,greenWidth,green],
    [greenOffset-goldWidth-.012*gapScale,goldWidth,gold],
    [greenOffset+greenWidth+.006*gapScale,.009,red],
  ];
  for(const [offset,thickness,color] of stripes){
    ribbon(fraction=>belt(fraction)-offset-thickness,fraction=>belt(fraction)-offset,color);
    ribbon(fraction=>1.5-belt(fraction)+offset,fraction=>1.5-belt(fraction)+offset+thickness,color);
  }
}

function livery(body){
  return paintTexture(3072,liveryTextureHeight,ctx=>{
    const {width,height}=ctx.canvas;
    const x=z=>width*(z-nose)/(tailTip-nose);
    const gradient=ctx.createLinearGradient(0,0,0,height);
    for(const [turn,color] of [[0,alloy],[.25,upperFuselage],[.5,alloy],[.75,'#c1beb6'],[1,alloy]])gradient.addColorStop(turn,color);
    ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
    ctx.fillStyle='#666a64';ctx.fillRect(0,0,x(-10.05),height);
    paintBelt(ctx,true);
    // Heat discoloration gathers close to the auxiliary jet's nozzle.
    const heat=ctx.createLinearGradient(x(tailEndZ-.95),0,x(tailEndZ),0);
    heat.addColorStop(0,'rgba(96,74,58,0)');
    heat.addColorStop(.70,'rgba(106,78,56,.12)');
    heat.addColorStop(1,'rgba(66,62,62,.37)');
    ctx.fillStyle=heat;
    ctx.fillRect(x(tailEndZ-.95),0,x(tailEndZ)-x(tailEndZ-.95),height);

    ctx.strokeStyle='#4a505348';ctx.lineWidth=1.7;
    for(const z of [-10.05,-7.47,-5.5,-3.7,-1.7,.55,2.57,4.30,aftScoopPanelStation,7.36,8.7,9.65]){
      ctx.beginPath();ctx.moveTo(x(z),0);ctx.lineTo(x(z),height);ctx.stroke();
    }

    const ray=new THREE.Raycaster();
    const panes=new Path2D(),cockpitWindowTop=.94;
    for(const side of [-1,1]){
      const flightDeck=[
        [[.035,.48],[.47,.53],[.43,cockpitWindowTop],[.035,cockpitWindowTop]],
        [[.51,.53],[.85,.59],[.73,cockpitWindowTop],[.47,cockpitWindowTop]],
      ];
      for(const outline of flightDeck)windowOutline(panes,outline,(lateral,y)=>{
        ray.ray.origin.set(side*lateral,y,nose-1);
        ray.ray.direction.set(0,0,1);
        return ray.intersectObject(body,false)[0]?.uv;
      },width,height);
      for(const outline of [
        [[-9.22,.54],[-8.59,.56],[-8.48,cockpitWindowTop],[-8.79,cockpitWindowTop]],
        [[-8.49,.54],[-8.02,.56],[-7.97,cockpitWindowTop],[-8.43,cockpitWindowTop]],
        [[-7.91,.56],[-7.51,.59],[-7.49,cockpitWindowTop],[-7.87,cockpitWindowTop]],
      ])windowOutline(panes,outline,(z,y)=>{
        ray.ray.origin.set(side*4,y,z);
        ray.ray.direction.set(-side,0,0);
        return ray.intersectObject(body,false)[0]?.uv;
      },width,height);
      const mark=(z,angle,draw)=>{
        const turn=(side>0?angle:Math.PI-angle)/tau;
        ctx.save();ctx.translate(x(z),turn*height);
        if(side>0)ctx.rotate(Math.PI);
        draw();ctx.restore();
      };
      mark(-5.85,.53,()=>{
        ctx.fillStyle=navy;ctx.font='bold 52px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText('GOONEY BIRD',0,0);
      });
      for(const z of passengerWindowStations.slice(0,-3))mark(z,.26,()=>{
        ctx.fillStyle='#46575b';ctx.strokeStyle='#8b9691';ctx.lineWidth=2;
        ctx.beginPath();ctx.roundRect(-9,-10,18,20,4);ctx.fill();ctx.stroke();
      });
      for(const [z,angle,w,h] of [[-6.99,.20,.92,1.47],[aftHatchStation,aftHatchAngle,1.36,aftHatchHeight]])mark(z,angle,()=>{
        const doorWidth=w*width/(tailTip-nose),halfHeight=h*hatchHalfHeightPixels;
        ctx.strokeStyle='#5a615b';ctx.lineWidth=3;
        ctx.beginPath();ctx.roundRect(-doorWidth/2,-halfHeight,doorWidth,2*halfHeight,8);ctx.stroke();
        ctx.strokeStyle='rgba(237,230,208,.42)';ctx.lineWidth=1.2;
        ctx.beginPath();
        ctx.moveTo(-doorWidth*.26,halfHeight-2);ctx.lineTo(doorWidth*.31,halfHeight-2);
        for(const [offset,length] of [[-5,13],[1,18],[5,9]]){
          ctx.moveTo(-11,offset);ctx.lineTo(-11-length,offset+1.5);
        }
        ctx.stroke();
        ctx.fillStyle=gold;ctx.fillRect(-9,-2,18,4);
      });
    }
    ctx.lineJoin='round';ctx.strokeStyle='#666b65';ctx.lineWidth=6;ctx.stroke(panes);
    ctx.strokeStyle='#c1beb3';ctx.lineWidth=2.5;ctx.stroke(panes);
    const roofOpenings=new Path2D();
    const {halfWidth,halfLength}=observationDomeSize;
    for(const {station} of observationDomes){
      const opening=Array.from({length:24},(_,index)=>{
        const angle=index*tau/24;
        return [.88*halfWidth*Math.cos(angle),station+.88*halfLength*Math.sin(angle)];
      });
      windowOutline(roofOpenings,opening,(x,z)=>{
        ray.ray.origin.set(x,4,z);
        ray.ray.direction.set(0,-1,0);
        return ray.intersectObject(body,false)[0]?.uv;
      },width,height);
    }

    ctx.save();
    ctx.globalCompositeOperation='destination-out';
    ctx.fillStyle='#000';
    ctx.fill(panes);
    ctx.fill(roofOpenings);
    ctx.restore();
  });
}

function axial(parent,name,stations,finish,position,uv=(_point,turn)=>[0,turn]){
  const geometry=loft(stations,([z,rx,ry],angle)=>[rx*Math.cos(angle),ry*Math.sin(angle),z],uv,56);
  return part(parent,name,geometry,finish,position);
}

function addSideAirScoop(parent,finish,dark){
  const mount=[0,0,aftScoopStation];
  const [,,hatchSkinHeight]=spanSection(fuselage,aftHatchStation,aftHatchStation)[0];
  const hatchHalfAngle=aftHatchHeight*hatchHalfHeightPixels/liveryTextureHeight*tau;
  const intakeHalfHeight=hatchSkinHeight*Math.cos(aftHatchAngle)*Math.sin(hatchHalfAngle);
  const back=aftScoopPanelStation-aftScoopStation;
  const stations=[
    [-.68,.21,.72],[-.90,.24,.86],[-.93,.27,1],[-.89,.30,1],
    [-.70,.32,.97],[-.30,.30,.88],[.40,.25,.74],
    [back-.30,.20,.64,.18],[back-.10,.18,.58,.66],[back,0,.56,1],
  ].map(([offset,rx,heightFraction,blend=0])=>{
    const z=aftScoopStation+offset;
    const [,width,height,center]=spanSection(fuselage,z,z)[0];
    return [offset,rx,intakeHalfHeight*heightFraction,width*Math.cos(aftScoopAngle)-.035,
      center+height*Math.sin(aftScoopAngle),blend,width,height,center];
  });
  const scoopPoint=([z,rx,ry,x,y,blend,hullWidth,hullHeight,hullCenter],angle)=>{
    const pointY=y+ry*Math.sin(angle);
    const hullY=(pointY-hullCenter)/hullHeight;
    // The last ring follows the hull across the height of the intake at the panel seam.
    const hullX=hullWidth*Math.sqrt(Math.max(0,1-hullY*hullY))-.005;
    return [mix(x+rx*Math.cos(angle),hullX,blend),pointY,z];
  };
  const geometry=loft(stations,scoopPoint,([,y,offset])=>{
      const z=aftScoopStation+offset;
      const [,,height,center]=spanSection(fuselage,z,z)[0];
      // Project the fuselage paint straight out onto the intake at the same height.
      const angle=Math.asin(THREE.MathUtils.clamp((y-center)/height,-1,1));
      return bodyUV([0,y,z],1+angle/tau);
    },56);
  part(parent,'Fuselage air scoop',geometry,finish,mount);
  const [offset,,,x,y]=stations[0];
  const recess=part(parent,'Air scoop recess',new THREE.CircleGeometry(1,48),dark,[x,y,aftScoopStation+offset]);
  recess.scale.set(.212,intakeHalfHeight*.725,1);
  recess.rotation.y=Math.PI;
}

function addObservationDome(parent,frameFinish,{name,station}){
  const {halfWidth,halfLength,rise}=observationDomeSize;
  const [,,roofHeight,roofCenter]=spanSection(fuselage,station,station)[0];
  const base=roofCenter+roofHeight-.065;
  const mount=new THREE.Group();
  mount.name=name;
  mount.position.set(0,base,station);
  parent.add(mount);

  const glass=new THREE.MeshPhysicalMaterial(glazingFinish);
  const dome=new THREE.SphereGeometry(1,48,24,0,tau,0,Math.PI/2);
  dome.scale(halfWidth,rise,halfLength);
  const pane=part(mount,'Observation dome glazing',dome,glass);
  pane.castShadow=pane.receiveShadow=false;
  parent.userData.cockpitGlass.push(glass);

  const ring=Array.from({length:48},(_,index)=>{
    const angle=index*tau/48;
    return new THREE.Vector3(halfWidth*Math.cos(angle),.018,halfLength*Math.sin(angle));
  });
  part(mount,'Observation dome base frame',
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring,true),64,.041,8,true),frameFinish);
  for(const foreAft of [false,true]){
    const arch=Array.from({length:17},(_,index)=>{
      const angle=index*Math.PI/16;
      const offset=Math.cos(angle)*((foreAft?halfLength:halfWidth)+.006);
      return new THREE.Vector3(foreAft?0:offset,(rise+.009)*Math.sin(angle),foreAft?offset:0);
    });
    part(mount,'Observation dome window frame',
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch),32,.019,8,false),frameFinish);
  }
}

function addTailJetEngine(parent,metal,dark){
  const [station,,,center]=fuselage.at(-1);
  const mount=new THREE.Group();
  mount.name='Tail jet engine';
  mount.position.set(0,center,station+tailNozzleHalfLength);
  mount.scale.z=tailJetAxialScale;
  parent.add(mount);

  part(mount,'Jet exhaust nozzle',createJetNozzleGeometry(),metal);
  part(mount,'Jet exhaust interior',new THREE.CircleGeometry(.42,56),dark,[0,0,-.13]);
  const core=part(mount,'Jet engine core',new THREE.CircleGeometry(.27,48),createJetCoreMaterial(),[0,0,-.08]);
  core.castShadow=core.receiveShadow=false;
  const glow=createJetCoreGlow();
  glow.position.z=-.035;
  mount.add(glow);
}

function strut(parent,name,start,end,width,finish){
  const from=new THREE.Vector3(...start),to=new THREE.Vector3(...end),axis=to.clone().sub(from);
  const link=part(parent,name,new THREE.CylinderGeometry(width*.65,width,axis.length(),12),finish,
    from.lerp(to,.5).toArray());
  link.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize());
  return link;
}

const bladeCount=8,bladeTip=1.69,darkBlade='#232426',bladeYellow='#edb229';

function scimitarBladeGeometry(){
  // Radius, sweep, half-width, half-thickness, and blade pitch.
  const stations=[
    [.18,0,.072,.052,.73],[.29,.003,.085,.055,.66],[.45,.015,.118,.052,.58],
    [.63,.040,.152,.045,.50],[.82,.089,.184,.039,.43],[1.02,.168,.209,.034,.37],
    [1.20,.268,.218,.028,.32],[1.36,.381,.212,.023,.28],[1.48,.491,.192,.019,.25],
    [1.57,.583,.166,.015,.23],[1.63,.655,.130,.012,.21],[1.67,.712,.088,.008,.19],
    [1.685,.743,.045,.005,.18],[bladeTip,.759,.014,.003,.18],
  ];
  return loft(stations,([radius,sweep,width,depth,pitch],angle)=>{
    const cross=width*Math.cos(angle),thickness=depth*Math.sin(angle);
    return [sweep+cross*Math.cos(pitch)-thickness*Math.sin(pitch),radius,
      -.04+cross*Math.sin(pitch)+thickness*Math.cos(pitch)];
  },([,radius],turn)=>[radius/bladeTip,turn],40,true,true);
}

function scimitarBladeFinish(){
  const finish=material(darkBlade,.035,.64);
  finish.map=paintTexture(768,160,ctx=>{
    const {width,height}=ctx.canvas;
    ctx.scale(width,height);
    ctx.fillStyle=darkBlade;
    ctx.fillRect(0,0,1,1);
    ctx.fillStyle=bladeYellow;
    for(const [start,end] of [[.88,.924],[.969,1]]){
      ctx.fillRect(start,0,end-start,1);
    }
    // The metal erosion strip wraps the leading edge of the swept outer blade.
    const edge=ctx.createLinearGradient(0,.35,0,.65);
    edge.addColorStop(0,'#a29f93');
    edge.addColorStop(.5,'#d5d6d0');
    edge.addColorStop(1,'#96978f');
    ctx.fillStyle=edge;
    ctx.beginPath();
    ctx.moveTo(.54,.5);
    ctx.quadraticCurveTo(.54,.405,.575,.394);
    ctx.bezierCurveTo(.73,.397,.91,.365,1,.34);
    ctx.lineTo(1,.66);
    ctx.bezierCurveTo(.91,.635,.73,.603,.575,.606);
    ctx.quadraticCurveTo(.54,.595,.54,.5);
    ctx.fill();

    ctx.fillStyle='#a34831';
    ctx.beginPath();
    ctx.moveTo(.24,.23);
    ctx.lineTo(.268,.23);
    ctx.lineTo(.245,.30);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle='#4f8b55';
    ctx.beginPath();
    ctx.ellipse(.70,.73,.014,.04,0,0,tau);
    ctx.fill();
    ctx.fillStyle='#d6a633';
    ctx.beginPath();
    ctx.ellipse(.706,.73,.007,.019,0,0,tau);
    ctx.fill();
  });
  if(finish.map)finish.color.set(0xffffff);
  return finish;
}

function addScimitarPropeller(parent,bladeGeometry,bladeFinish,spinnerFinish){
  const propeller=new THREE.Group();
  propeller.name='Eight-blade scimitar propeller';
  propeller.position.set(engineStation,1.02,-4.64);
  parent.add(propeller);
  axial(propeller,'Matte propeller spinner',[
    [-.58,0,0],[-.56,.102,.102],[-.51,.186,.186],[-.43,.254,.254],
    [-.32,.312,.312],[-.20,.347,.347],[-.07,.355,.355],[.05,.340,.340],[.12,.325,.325],
  ],spinnerFinish,[0,0,0]);
  const blades=new THREE.Group();
  blades.name='Solid propeller blades';
  propeller.add(blades);
  for(let blade=0;blade<bladeCount;blade++){
    part(blades,'Swept propeller blade',bladeGeometry,bladeFinish).rotation.z=blade*tau/bladeCount;
  }
  const updateBlur=addRotorBlur(propeller,[blades],{radius:1.88,from:1000,to:1950,z:-.04,tipBands:[
    [.827,'rgba(237,178,41,0)'],[.856,'rgba(237,178,41,.20)'],[.903,'rgba(237,178,41,0)'],
    [.944,'rgba(237,178,41,0)'],[.974,'rgba(237,178,41,.18)'],
  ]});
  return {propeller,updateBlur};
}

function radialCowlingFinish(){
  const finish=material(green,.12,.45);
  finish.map=paintTexture(512,256,ctx=>{
    const {width,height}=ctx.canvas;
    const x=z=>width*(z+4.49)/3.87;
    ctx.fillStyle=green;ctx.fillRect(0,0,width,height);
    ctx.fillStyle='rgba(30,46,43,.46)';ctx.fillRect(x(-3.32),0,2,height);
    ctx.fillStyle='rgba(220,224,191,.19)';ctx.fillRect(x(-3.32)+2,0,1,height);
    for(const center of [.59,.91]){
      const y=center*height,start=x(-3.32),end=x(-1.20);
      const soot=ctx.createLinearGradient(start,0,end,0);
      soot.addColorStop(0,'rgba(34,29,24,.63)');
      soot.addColorStop(.35,'rgba(34,29,24,.31)');
      soot.addColorStop(1,'rgba(34,29,24,0)');
      ctx.fillStyle=soot;
      ctx.beginPath();
      ctx.moveTo(start,y-4);
      ctx.bezierCurveTo(start+55,y-10,end-46,y-16,end,y-5);
      ctx.bezierCurveTo(end-52,y+6,start+38,y+9,start,y+4);
      ctx.fill();
      ctx.fillStyle='#28322d';ctx.fillRect(start-5,y-4,7,8);
    }
  });
  if(finish.map)finish.color.set(0xffffff);
  return finish;
}

function addRadialNacelle(parent,finish,rimFinish,dark){
  axial(parent,'Radial-style nacelle',[
    [-4.49,.49,.48],[-4.28,.57,.55],[-3.89,.62,.58],[-3.12,.62,.59],
    [-2.28,.56,.52],[-1.48,.41,.39],[-.90,.25,.23],[-.62,0,0]
  ],finish,[engineStation,1.02,0],([,,z],turn)=>[(z+4.49)/3.87,turn]);
  axial(parent,'Radial intake rim',[[-4.43,.38,.38],[-4.52,.42,.42],[-4.49,.49,.48],[-4.28,.57,.55]],rimFinish,[engineStation,1.02,0]);
  const face=part(parent,'Radial intake',new THREE.CircleGeometry(.42,36),dark,[4.05,1.02,-4.43]);
  face.rotation.y=Math.PI;
}

function paintTailBird(ctx){
  const bird=new Path2D();
  bird.moveTo(303,244);
  bird.quadraticCurveTo(311,232,346,210);
  bird.quadraticCurveTo(339,203,345,194);
  bird.bezierCurveTo(348,177,366,174,379,182);
  bird.bezierCurveTo(389,187,392,203,403,208);
  bird.bezierCurveTo(418,195,425,167,430,132);
  bird.bezierCurveTo(432,114,444,109,450,120);
  bird.quadraticCurveTo(454,127,452,141);
  bird.bezierCurveTo(463,127,476,127,476,139);
  bird.quadraticCurveTo(476,147,469,157);
  bird.bezierCurveTo(481,151,489,155,484,166);
  bird.quadraticCurveTo(481,173,474,180);
  bird.bezierCurveTo(485,177,489,183,483,191);
  bird.quadraticCurveTo(475,203,464,212);
  bird.bezierCurveTo(479,202,497,194,512,195);
  bird.bezierCurveTo(533,198,526,208,509,211);
  bird.bezierCurveTo(521,216,513,225,499,223);
  bird.bezierCurveTo(504,235,489,235,468,225);
  bird.bezierCurveTo(451,253,423,270,392,258);
  bird.bezierCurveTo(374,251,361,235,350,226);
  bird.quadraticCurveTo(326,234,303,244);
  bird.closePath();

  // Leave the pupils unpainted so they inherit the green of the fin.
  for(const x of [353,372]){
    bird.moveTo(x+4.8,194);
    bird.arc(x,194,4.8,0,tau);
    bird.closePath();
  }

  bird.moveTo(396,227);
  bird.bezierCurveTo(425,225,445,198,464,167);
  bird.bezierCurveTo(452,202,423,237,396,227);
  bird.closePath();
  bird.moveTo(345,212);
  bird.quadraticCurveTo(354,211,359,205);
  bird.quadraticCurveTo(357,214,345,212);
  bird.closePath();

  ctx.save();
  const centerX=415,centerY=188;
  ctx.translate(centerX,centerY+12);
  ctx.scale(.85,.85);
  ctx.translate(-centerX,-centerY);
  ctx.fillStyle='#fff';
  ctx.fill(bird,'evenodd');
  ctx.restore();
}

export function makeGooneyAircraft(){
  const group=new THREE.Group();group.name='Gooney Bird';group.userData.livery='gooney';
  const metal=material(alloy,.55,.35),
    goldFinish=material(gold,.31,.4),dark=material('#2a3236',.20),
    rubber=material('#2c2d2c',0,.91),shell=material(0xffffff,.10,.49);
  const bladeGeometry=scimitarBladeGeometry(),bladeFinish=scimitarBladeFinish();
  const spinnerFinish=material('#202225',.045,.68);
  const wingFinish=material(upperFuselage,.12,.49);
  const seamFinish=material('#81857d',.15,.53);
  const panelFinish=material('#b6b4aa',.05,.65);
  panelFinish.side=THREE.DoubleSide;
  const tipFinish=material(green,.40,.36);
  const gearFairingFinish=material(navy);
  const cowlingFinish=radialCowlingFinish(),intakeRimFinish=material('#899891',.53,.32);
  const tankFinish=fuelTankFinish(undefined,green);
  const body=part(group,'Tapered fuselage',loft(fuselage,([z,w,h,y],a)=>[w*Math.cos(a),y+h*Math.sin(a),z],bodyUV,64),shell);
  addTailJetEngine(group,metal,dark);
  shell.map=livery(body);
  if(!shell.map)shell.color.set(alloy);
  const intakeFinish=shell.clone();
  if(shell.map){
    intakeFinish.map=shell.map.clone();
    intakeFinish.map.wrapT=THREE.RepeatWrapping;
    intakeFinish.map.needsUpdate=true;
  }
  const cabinProfile=fuselage.map(([z,width,radius,center])=>[z,width,center-radius,center+radius]);
  const deck=addFlightDeckBackdrop(group,cabinProfile,{
    name:'Gooney Bird flight deck backdrop',forward:-10.16,aft:-7.30,floorY:-.47,ceilingY:1.23,
  });
  const cabinView={value:0};
  shell.alphaTest=.5;shell.side=THREE.DoubleSide;
  shell.userData.cabinView=cabinView;
  shell.userData.exteriorDoubleSided=true;
  shell.onBeforeCompile=shader=>applyFlightDeckInterior(shader,deck,cabinView,{
    insideColor:'.11,.13,.12',limitExteriorToDeck:true,
  });
  group.userData.cockpitShell=shell;group.userData.cockpitGlass=[];
  if(shell.map){
    const exteriorOpacity=.42;
    const glass=new THREE.MeshPhysicalMaterial({...glazingFinish,map:shell.map,transparent:true,opacity:exteriorOpacity,depthWrite:false});
    glass.userData.exteriorOpacity=exteriorOpacity;
    glass.onBeforeCompile=shader=>{
      const domeHalfU=observationDomeSize.halfLength/(tailTip-nose);
      const domeOpenings=observationDomes.map(({station})=>{
        const domeU=(station-nose)/(tailTip-nose);
        return `abs(vMapUv.x-${domeU})<${domeHalfU}`;
      }).join(' || ');

      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        if(texture2D(map,vMapUv).a>=.5)discard;
        if((${domeOpenings}) && abs(vMapUv.y-.25)<.08)discard;
      `);
    };
    const panes=part(group,'Gooney Bird flight deck glazing',body.geometry,glass);
    panes.castShadow=panes.receiveShadow=false;
    group.userData.cockpitGlass.push(glass);
  }
  for(const dome of observationDomes)addObservationDome(group,seamFinish,dome);

  const flaps=[],ailerons=[],elevators=[],propellers=[],wheels=[],gearLegs=[];
  const propellerBlurUpdates=[];
  const wingGroups=[],upperWings=[],tailGroups=[],wingtipLights=[];
  const fuelTankMounts=[];
  const finHinge=y=>9.50+(y-1.62)*.22;
  const rudderBase=1.26,rudderClearance=.05;
  const rudderSections=[spanSection(fin,rudderBase,rudderBase)[0],...fin.slice(1)];
  const rudder=new THREE.Group();rudder.position.set(0,1.62,finHinge(1.62));group.add(rudder);
  const finPaint=paintTexture(640,512,ctx=>{
    ctx.fillStyle=green;ctx.fillRect(0,0,640,512);
    ctx.fillStyle=navy;ctx.fillRect(0,346,640,166);
    ctx.fillStyle=red;ctx.fillRect(0,317,640,18);
    ctx.fillStyle=gold;ctx.fillRect(0,339,640,5);
    paintTailBird(ctx);
  });
  const tailFinish=metal.clone();tailFinish.map=finPaint;if(finPaint)tailFinish.color.set(0xffffff);
  for(const moving of [false,true]){
    const origin=moving?rudder.position:new THREE.Vector3();
    const skin=loft(moving?rudderSections:fin,([y,leading,width],a)=>{
      const hinge=finHinge(y),front=moving?hinge+.015:leading;
      const rudderChord=1.05-.07*THREE.MathUtils.smoothstep(y,5.18,finTipY);
      const back=moving?hinge+rudderChord:hinge-.015;
      const z=mix(front,back,(1-Math.cos(a))/2);
      if(moving&&y===rudderBase){
        const [,,height,center]=spanSection(fuselage,z,z)[0];
        y=center+height+rudderClearance;
      }
      return [width*Math.sin(a)*(moving?.42:1),y-origin.y,z-origin.z];
    },([,y,z])=>[(z+origin.z-4.72)/6.3,1-(y+origin.y-1.04)/4.45],56,true,moving);
    part(moving?rudder:group,moving?'Rudder':'Swept transport fin',skin,tailFinish);
  }
  const wingPanelLines=[
    [2.35,8.75,.46,.46],[3.05,3.05,.15,.62],[6.25,6.25,.15,.62],[10.35,10.35,.15,.62],
  ];
  const upperPanelLines=wingPanelLines.map(([start,end,...chord])=>[start*upperSpanScale,end*upperSpanScale,...chord]);
  const tailPanelLines=[
    [.85,5.85,.42,.42],[2.15,2.15,.16,.61],[4.55,4.55,.16,.61],[6.55,6.55,.16,.61],
  ];
  const mainFlap=[1.38,referenceWingX(6.46),.73,.74];
  const aileronRoot=referenceWingX(6.52),aileronTip=referenceWingX(11.92);
  const mainAileron=[aileronRoot,stretchPrimarySpan(aileronTip),...GOONEY.mainAileronHinge];
  const upperAileron=[aileronRoot*upperSpanScale,aileronTip*upperSpanScale,...GOONEY.upperAileronHinge];

  function addWing(parent,side,upper=false){
    const wing=new THREE.Group();
    wing.name=upper?'Upper wing':'Main wing';
    parent.add(wing);
    if(upper){
      fixedFoil(wing,'Fixed upper lifting surface',upperWing,spanSection(upperWing,0,upperAileron[0]),wingFinish,undefined,blendedWingSection);
      fixedFoil(wing,'Fixed wingtip',upperWing,spanSection(upperWing,upperAileron[1],upperWing.at(-1)[0]),tipFinish,undefined,blendedWingSection);
      ailerons.push(control(wing,'Upper outboard aileron',upperWing,upperAileron,wingFinish,side,
        'Upper wing ahead of aileron',seamFinish,blendedWingSection));
      addMax8UpperWinglet(mountWinglets(wing,upperWingletFit),tipFinish);
      addTopPanelLines(wing,upperWing,upperPanelLines,panelFinish);

      return wing;
    }

    fixedFoil(wing,'Center wing carry-through',mainWing,spanSection(mainWing,0,mainFlap[0]),wingFinish,undefined,blendedWingSection);
    fixedFoil(wing,'Fixed wingtip',mainWing,spanSection(mainWing,mainAileron[1],mainWing.at(-1)[0]),tipFinish,undefined,blendedWingSection);
    const divider=spanSection(mainWing,mainFlap[1],mainAileron[0]);
    fixedFoil(wing,'Flap and aileron divider',mainWing,divider,wingFinish,undefined,blendedWingSection);
    flaps.push(control(wing,'Inboard flaps',mainWing,mainFlap,wingFinish,side,'Wing ahead of flaps',seamFinish,blendedWingSection));
    ailerons.push(control(wing,'Outboard aileron',mainWing,mainAileron,wingFinish,side,'Wing ahead of aileron',seamFinish,blendedWingSection));
    addMax8SplitWinglets(mountWinglets(wing,primaryWingletFit),tipFinish,tipFinish,'Primary');
    addTopPanelLines(wing,mainWing,wingPanelLines,panelFinish);

    return wing;
  }

  function addPrimaryFuelTanks(parent){
    for(const span of GOONEY.fuelTankSpans){
      const [,wingY,leading,,depth]=wingSection(mainWing,span);
      const mountY=.10+(wingY-depth)-(tankReferenceY-tankReferenceDepth);
      const mountZ=.70+leading-tankReferenceLeading;
      const tankMount=new THREE.Group();
      tankMount.name='Gooney Bird fuel tank mount';
      tankMount.position.set(span,mountY,mountZ);
      tankMount.scale.setScalar(tankScale);
      parent.add(tankMount);
      addWingFuelTank(tankMount,tankFinish,tipFinish,0,{
        tankLift:.35,pylonProfileFor:tankRoof=>fuelPylonProfile(tankRoof,tankMount.position),
      });
      fuelTankMounts.push(tankMount);
    }
  }

  const bracePlate=new THREE.CylinderGeometry(.78,1,.064,16);
  const braceSleeve=new THREE.CylinderGeometry(.69,1,1,12);
  const boltHead=new THREE.CylinderGeometry(.024,.027,.024,6);
  const fittingFinish=material('#848d8a',.60,.36),boltFinish=material('#bfc1b7',.58,.30);
  const up=new THREE.Vector3(0,1,0);

  function addBraceSleeve(parent,foot,otherEnd,radius){
    const direction=new THREE.Vector3(...otherEnd).sub(new THREE.Vector3(...foot)).normalize();
    const length=radius*2.8;
    const center=new THREE.Vector3(...foot).addScaledVector(direction,length*.48);
    const sleeve=part(parent,'Tapered strut end fitting',braceSleeve,fittingFinish,center.toArray());
    sleeve.scale.set(radius*1.68,length,radius*1.68);
    sleeve.quaternion.setFromUnitVectors(up,direction);
  }

  function addWingBraceFoot(parent,point,otherEnd,radius,upper){
    const [x,y,z]=point,delta=.05;
    const slopeX=(wingBracePoint(x+delta,z,upper)[1]-wingBracePoint(x-delta,z,upper)[1])/(2*delta);
    const slopeZ=(wingBracePoint(x,z+delta,upper)[1]-wingBracePoint(x,z-delta,upper)[1])/(2*delta);
    const normal=new THREE.Vector3(-slopeX,1,-slopeZ).normalize().multiplyScalar(upper?-1:1);
    const mount=new THREE.Group();
    mount.name='Bolted wing brace fitting';
    mount.position.set(x,y,z);
    mount.quaternion.setFromUnitVectors(up,normal);
    parent.add(mount);
    const plate=part(mount,'Wing brace mounting plate',bracePlate,fittingFinish,[0,.012,0]);
    plate.scale.set(2.9*radius,1,2.5*radius);
    for(const side of [-1,1]){
      part(mount,'Wing brace bolt head',boltHead,boltFinish,[side*radius*1.92,.050,0]);
    }
    addBraceSleeve(parent,point,otherEnd,radius);
  }

  const trussPostRadius=.072;
  function addWingTruss(parent,x,postRadius=trussPostRadius,postFinish=metal){
    const [,,lowerLeading,lowerTrailing]=wingSection(mainWing,x);
    const [,,upperLeading]=wingSection(upperWing,x);
    const front=Math.max(lowerLeading,upperLeading);
    const rear=mix(lowerLeading,lowerTrailing,.68); // Keep the rear mounts ahead of the lower wing hinges.
    const mounts=[.16,.82].map(fraction=>mix(front,rear,fraction));
    const lower=mounts.map(z=>wingBracePoint(x,z));
    const upper=mounts.map(z=>wingBracePoint(x,z,true));
    // The float mounts use fore and aft posts, plus two crossed diagonal braces.
    for(let i=0;i<2;i++){
      strut(parent,'Upper wing post',lower[i],upper[i],postRadius,postFinish);
      strut(parent,'Upper wing cross brace',lower[i],upper[1-i],.036,metal);
      addWingBraceFoot(parent,lower[i],upper[i],postRadius,false);
      addWingBraceFoot(parent,upper[i],lower[i],postRadius,true);
    }
    return mounts;
  }
  const wingAssembly=new THREE.Group();
  wingAssembly.name='Gooney Bird wing assembly';
  wingAssembly.position.z=-GOONEY.wingForwardOffset;
  group.add(wingAssembly);
  const centerTruss=new THREE.Group();
  centerTruss.name='Center wing truss';
  wingAssembly.add(centerTruss);
  const [frontPost,aftPost]=addWingTruss(centerTruss,0,2*trussPostRadius,wingFinish);
  const roundedBridgeNose=Array.from({length:9},(_,index)=>{
    const angle=index*Math.PI/16;
    const taper=Math.sin(angle);
    return [frontPost-.45*Math.cos(angle),.32*taper,.15*taper];
  });
  const bridgeStations=[
    ...roundedBridgeNose,
    [aftPost,.32,.15],[aftPost+.23,.24,.11],[aftPost+.50,.06,.015],
  ];
  const bridge=loft(bridgeStations,([z,width,height],angle)=>{
    const [,skinY]=wingBracePoint(0,z);
    const rise=height-.025+height*Math.sin(angle);
    return [1.25*width*Math.cos(angle),skinY+.75*rise,z];
  },(_point,turn)=>[0,turn],48,false,true);
  part(centerTruss,'Center fuel machinery housing',bridge,wingFinish);

  for(const side of [-1,1]){
    const mirror=new THREE.Group();mirror.scale.x=side;group.add(mirror);
    addSideAirScoop(mirror,intakeFinish,dark);
    const wingSide=new THREE.Group();wingSide.scale.x=side;wingAssembly.add(wingSide);
    wingGroups.push(addWing(wingSide,side));
    upperWings.push(addWing(wingSide,side,true));
    addWingTruss(wingSide,interplaneBraceX);

    const tail=new THREE.Group();mirror.add(tail);tailGroups.push(tail);
    fixedFoil(tail,'Fixed stabilizer root',tailplane,spanSection(tailplane,tailplane[0][0],tailControl[0]),wingFinish);
    fixedFoil(tail,'Fixed stabilizer tip',tailplane,spanSection(tailplane,tailControl[1],tailplane.at(-1)[0]),tipFinish);
    elevators.push(control(tail,'Elevator',tailplane,tailControl,wingFinish,side,'Horizontal stabilizer',seamFinish));
    addTopPanelLines(tail,tailplane,tailPanelLines,panelFinish);

    strut(wingSide,'High-wing support strut',wingBraceRoot,wingBraceTip,.081,metal);
    strut(wingSide,'Engine support strut',engineBraceRoot,engineBraceTip,.081,metal);
    addBraceSleeve(wingSide,wingBraceRoot,wingBraceTip,.081);
    addBraceSleeve(wingSide,wingBraceTip,wingBraceRoot,.081);
    addBraceSleeve(wingSide,engineBraceRoot,engineBraceTip,.081);
    addBraceSleeve(wingSide,engineBraceTip,engineBraceRoot,.081);
    wingtipLights.push(part(group,'Wingtip light',new THREE.SphereGeometry(.075,12,8),goldFinish,primaryWingletLight(MAX8_WINGTIP_LIGHT,side)));

    addRadialNacelle(wingSide,cowlingFinish,intakeRimFinish,dark);
    const {propeller,updateBlur}=addScimitarPropeller(wingSide,bladeGeometry,bladeFinish,spinnerFinish);
    propellers.push(propeller);
    propellerBlurUpdates.push(updateBlur);
    addPrimaryFuelTanks(wingSide);

    axial(mirror,'Main landing gear sponson',[
      [-2.34,.035,.035],[-1.65,.39,.30],[-.72,.66,.49],[.17,.68,.52],
      [1.08,.61,.43],[1.71,.36,.27],[2.25,.045,.042],
    ],gearFairingFinish,[Math.abs(GOONEY_GEAR[1].x),-.59,0]);
  }
  for(const [index,{x,z,radius,width,track}] of GOONEY_GEAR.entries()){
    const gear=new THREE.Group();
    gear.name=index===0?'Nose landing gear':'Main landing gear';
    const downY=radius-GOONEY.groundClearance;
    gear.position.set(x,downY,z);group.add(gear);gearLegs.push(gear);
    strut(gear,'Oleo strut',[0,.10,0],[0,index===0?1.16:1.02,.13],.074,goldFinish);
    for(const offset of [-track/2,track/2]){
      const wheel=part(gear,'Landing gear tire',new THREE.CylinderGeometry(radius,radius,width,32),rubber,[offset,0,0]);
      wheel.rotation.z=Math.PI/2;wheels.push(wheel);
      const hub=part(gear,'Wheel hub',new THREE.CylinderGeometry(radius*.56,radius*.56,width+.02,24),metal,[offset,0,0]);
      hub.rotation.z=Math.PI/2;
    }
  }

  const aircraft={group,flaps,ailerons,elevators,rudder,rudderAxis:new THREE.Vector3(0,1,.22).normalize(),
    propellers,propeller:propellers[0],wheels,wheelGear:gearLegs,bodyPoint:point=>point.slice(),
    updatePropellerBlur:rpm=>{for(const update of propellerBlurUpdates)update(rpm);},
    floatFinish:{skin:wingFinish,hardware:tipFinish,stripe:tipFinish,pinstripe:goldFinish},
    pilotEye:[-.42,.74,-8.90],cockpitEye:[-.42,.75,-8.52],cockpitPitch:.14,cockpitFov:72,
    dashboardPose:{position:[0,-.17,-8.85],scale:[1.16,.75,.84]},
    cameraSpan:wingSpan,chaseTargetHeight:.55,chaseTargetZ:0,chaseFrameRadius:primaryTipX+.90,
  };
  addAircraftLights(aircraft,{tailLights:false,rearStrobeZ:fuselage.at(-1)[0]-.12,
    wingStrobeMounts:[-1,1].map(side=>primaryWingletLight(MAX8_WINGTIP_STROBE,side))});
  const wingStrobes=aircraft.strobes.slice(0,2).map(({lens})=>lens);
  // The struts and engine mounts support the inboard wing.
  addWingFlex(aircraft,wingGroups,[...wingtipLights,...wingStrobes,...fuelTankMounts],wingSpan/2,{flexRoot:braceStation,normalLoadTipRise:.72});
  addWingFlex(aircraft,upperWings,[],GOONEY.upperSpan/2,{flexRoot:interplaneBraceX,normalLoadTipRise:.34,maxDrop:.18,maxRise:.65});
  addWingFlex(aircraft,tailGroups,[],tailplane.at(-1)[0],{
    flexRoot:tailControl[0],normalLoadTipRise:.16,maxDrop:.26,maxRise:.22,
    loadForState:state=>-(.42+(state.elevator??0)/GOONEY.elevatorLimit)*(state.aero?.qbar/2500),
  });
  addLandingLights(aircraft,'Gooney Bird landing lights',[-1,1].map(side=>({
    name:'Wing landing light',point:[side*2.32,1.37,-3.61-GOONEY.wingForwardOffset],facing:[0,0,-1],radius:.12,down:8,power:4400,
  })));
  let gearTarget=0;
  aircraft.gearPosition=0;
  aircraft.gearControl=(onGround,_height,_verticalSpeed,_airborneTime,kias)=>({
    direction:gearTarget===0?'up':'down',enabled:!onGround&&kias<=GOONEY.gearLimitKias,
  });
  aircraft.toggleGear=(...conditions)=>{if(aircraft.gearControl(...conditions).enabled)gearTarget=1-gearTarget;};
  aircraft.updateGear=(dt,onGround)=>{
    if(onGround)gearTarget=0;
    const position=onGround?0:THREE.MathUtils.damp(aircraft.gearPosition,gearTarget,3.3,dt);
    aircraft.gearPosition=Math.abs(position-gearTarget)<.003?gearTarget:position;
    gearLegs.forEach((gear,i)=>{
      const {x,z,radius}=GOONEY_GEAR[i];
      const fold=aircraft.gearPosition,side=Math.sign(x),noseGear=i===0;
      gear.position.set(
        mix(x,side*.75,fold),
        mix(radius-GOONEY.groundClearance,noseGear?-.58:-.43,fold),
        z+(noseGear?.95:.49)*fold,
      );
      gear.rotation.z=side*.82*fold;
      gear.rotation.x=noseGear?-.74*fold:0;
      gear.visible=fold<1;
    });
  };
  return aircraft;
}
