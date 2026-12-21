import * as THREE from './vendor/three.module.js';
import {addAirframeWeathering,addPanelFasteners,addRotorBlur} from './airframe-detail.js';
import {addMax8WingFlex} from './max8-wing-flex.js';
import {MAX8_SLAT_TUNING} from './max8-flaps.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addLandingLights} from './landing-lights.js';
import {MAX8,MAX8_GEAR} from './max8-flight.js';
import {MAX8_COCKPIT_REAR_TEXTURE} from './assets/max8-cockpit-rear.js';

const halfLength=MAX8.length/2,halfSpan=MAX8.span/2,tau=2*Math.PI;
const cockpitRearStation=[-15.55,1.82,1.94,.04];
const underbellyBlue='#123148';
export const airlinerWindowRim='float rim=pow(clamp(1.0-abs(dot(normal,normalize(vViewPosition))),0.0,1.0),3.0);';

export function makeAirlinerWindowGlass(parameters={}){
  return new THREE.MeshPhysicalMaterial({
    color:0x8aafbd,roughness:.19,metalness:.04,clearcoat:.8,clearcoatRoughness:.14,
    opacity:.53,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    ...parameters,
  });
}
// Longitudinal station, half-width, vertical radius, and center height.
const bodyProfile=[
  [-halfLength,0,0,-.40],[-19.69,.18,.16,-.39],[-19.58,.37,.30,-.38],
  [-19.36,.61,.46,-.37],[-19.04,.85,.61,-.36],[-18.60,1.09,.81,-.34],
  [-18.08,1.30,1.04,-.31],[-17.76,1.41,1.24,-.21],[-17.40,1.54,1.40,-.16],
  [-16.96,1.65,1.57,-.09],[-16.60,1.72,1.69,-.04],[-16.12,1.78,1.82,0],
  cockpitRearStation,[-14.30,1.88,2.01,.06],
  [-12,1.88,2.02,.07],[-8,1.88,2.02,.07],[-2,1.88,2.02,.07],
  [6,1.88,2.02,.07],[10.6,1.87,1.99,.1],[13,1.76,1.73,.28],
  [15.2,1.44,1.33,.55],[17.1,1.00,.86,.82],[18.4,.57,.49,1.07],
  [19.30,.28,.23,1.27],[halfLength,.075,.12,1.37]
];
// Project the windscreens from the front (x, y) so they meet at the center post.
// The corner and side panes use the side elevation (z, y) for the dipped sill.
const windshield=[
  {outline:[[.055,.72],[1.12,.68],[.98,.98],[.055,.98]]},
  {fromSide:true,outline:[[-17.52,.66],[-17.10,.46],[-16.88,.98],[-17.32,.98]]},
  {fromSide:true,outline:[[-17.04,.47],[-16.40,.70],[-16.46,.98],[-16.82,.98]]},
];
// Span, height, leading and trailing edges, half-thickness.
export const MAX8_WINGTIP_STATION=Object.freeze([16.86,.57,3.85,8.75,.074]);
export const MAX8_WINGTIP_LIGHT=Object.freeze([16.88,.59,4.80]);
export const MAX8_WINGTIP_STROBE=Object.freeze([16.79,.60,4.61]);
const wingPlanform=[
  [1.42,-1.04,-6.7,4.13,.54],[3.10,-.98,-5.8,4.2,.48],[5.32,-.78,-4.18,4.42,.36],
  [7.6,-.56,-2.52,5.06,.27],[10.9,-.18,-.39,6.32,.19],
  [14.9,.27,2.36,7.99,.115],MAX8_WINGTIP_STATION
];
const slatChord=.10,pylonSlatBlendSpan=.72;
const controlGap=.025;
const foreFlapUnderlap=.52,foreFlapRecess=.12,foreFlapExposed=.09,midFlapUnderlap=.04;
const flapSections=[
  {name:'fore',start:0,end:.22,aft:0,down:0,pitch:0,camber:.016,thickness:.065},
  {name:'mid',start:.22,end:.67,aft:.045,down:.032,pitch:5,camber:.035,thickness:.050},
  {name:'aft',start:.67,end:1,aft:.095,down:.085,pitch:11,camber:.050,thickness:.035},
];
function foilStation(outline,x){
  const index=outline.findIndex(station=>station[0]>=x);
  if(outline[index][0]===x)return outline[index];
  const inner=outline[index-1],outer=outline[index],t=(x-inner[0])/(outer[0]-inner[0]);
  return inner.map((value,column)=>THREE.MathUtils.lerp(value,outer[column],t));
}
function blendNoseBelly(profile,joinZ){
  const [tipZ,,,tipY]=profile[0];
  const [,,joinRadius,joinCenter]=foilStation(profile,joinZ);
  const joinY=joinCenter-joinRadius;
  // A vertical tangent rounds the tip, and a horizontal tangent meets the level belly.
  const belly=new THREE.CubicBezierCurve(
    new THREE.Vector2(tipZ,tipY),new THREE.Vector2(tipZ,-1.13),
    new THREE.Vector2(-16.65,joinY),new THREE.Vector2(joinZ,joinY)
  ).getPoints(64).map(({x,y})=>[x,y]);
  const forward=profile.filter(([z])=>z<joinZ);
  // Keep the original roof and width stations while adding rings along the curved underside.
  const stations=[...new Set([...forward,...belly.slice(0,-1)].map(([z])=>z))].sort((a,b)=>a-b);
  return [...stations.map(z=>{
    const [,width,radius,center]=foilStation(profile,z);
    const top=center+radius;
    const [,bottom]=foilStation(belly,z);
    return [z,width,(top-bottom)/2,(top+bottom)/2];
  }),...profile.slice(forward.length)];
}
const body=blendNoseBelly(bodyProfile,-14.30);

function foilSection(outline,start,end){
  return [foilStation(outline,start),...outline.filter(([x])=>x>start&&x<end),foilStation(outline,end)];
}
const enginePylonX=4.90;
const [rootX,,rootLeading]=wingPlanform[0];
const [innerX,,innerLeading]=wingPlanform[1];
const [outerX,,outerLeading]=wingPlanform[2];
const pylonStation=foilStation(wingPlanform,enginePylonX);
const pylonSweep=(outerLeading-innerLeading)/(outerX-innerX);
const rootSpan=enginePylonX-rootX;
const rootOffset=rootLeading-1.65-(pylonStation[2]-pylonSweep*rootSpan);
const rootSpans=[...Array.from({length:32},(_,i)=>rootX+rootSpan*i/32),innerX].sort((a,b)=>a-b);
// The cubic offset reaches zero with no change in slope or curvature at the pylon.
const wing=[...rootSpans.map(x=>{
  const station=foilStation(wingPlanform,x).slice();
  const toPylon=enginePylonX-x;
  station[2]=pylonStation[2]-pylonSweep*toPylon+rootOffset*(toPylon/rootSpan)**3;
  return station;
}),pylonStation,...wingPlanform.slice(2)];
const flapRoot=1.87,inboardFlapEnd=4.96,outboardFlapStart=5.71,flapTip=11.88;
const hingeAt=([,,leading,trailing],chord)=>THREE.MathUtils.lerp(trailing,leading,chord);
const rootStation=foilStation(wingPlanform,flapRoot),tipStation=foilStation(wing,flapTip);
const rootHinge=hingeAt(rootStation,.29),tipHinge=hingeAt(tipStation,.28);
const flapSpanFraction=x=>(x-flapRoot)/(flapTip-flapRoot);
const flapHinge=x=>THREE.MathUtils.lerp(rootHinge,tipHinge,flapSpanFraction(x));
const flapHingeHeight=x=>THREE.MathUtils.lerp(rootStation[1],tipStation[1],flapSpanFraction(x));
const flapChordAtSplit=foilStation(wing,outboardFlapStart)[3]-flapHinge(outboardFlapStart)-controlGap;
const flapJoinClearance=.007;
const trailingPanels=[
  {name:'inboard flap',start:flapRoot,end:inboardFlapEnd,fairings:[[4.6,-1.10]],
    spoilers:[['ground',2.10,4.83]]},
  {name:'outboard flap',start:outboardFlapStart,end:flapTip,fairings:[[7.6,-.83],[10.05,-.54]],
    spoilers:[['flight',5.82,6.71],['flight',6.76,7.87],['flight',7.92,9.04],['flight',9.09,10.42],['ground',10.48,11.69]]},
  {name:'aileron',start:12.13,end:15.72,rootChord:.20,tipChord:.22,fairings:[]},
].map(({name,start,end,rootChord,tipChord,fairings,spoilers=[]})=>{
  const stations=foilSection(wing,start,end);
  let hinge=flapHinge;
  if(name==='aileron'){
    const root=hingeAt(stations[0],rootChord),tip=hingeAt(stations.at(-1),tipChord);
    hinge=x=>THREE.MathUtils.lerp(root,tip,(x-start)/(end-start));
  }
  return {name,start,end,stations,fairings,hinge,spoilers:spoilers.map(([kind,start,end])=>{
    const back=x=>hinge(x)-.075;
    const front=x=>back(x)-.94;
    return {kind,start,end,front,back};
  })};
});
const tail=[
  [.25,.99,13.24,18.76,.30],[1.22,1.05,13.76,18.63,.27],
  [2.2,1.12,14.28,18.563,.24],[4.78,1.35,15.92,18.385,.13],
  [6.60,1.50,17.02,18.26,.065],[7.175,1.55,17.36,18.26,.044]
];
const elevatorBay=tail.slice(1,-1);
const [elevatorRoot,elevatorTip]=[elevatorBay[0],elevatorBay.at(-1)];
const elevatorStations=foilSection(elevatorBay,elevatorRoot[0]+.055,elevatorTip[0]-.055);
const elevatorHinge=x=>THREE.MathUtils.lerp(elevatorRoot[3],elevatorTip[3],
  (x-elevatorRoot[0])/(elevatorTip[0]-elevatorRoot[0]))-.76;
// Keep the airfoil profile close to the hinge, with a rounder nose on the moving panel for clearance.
const trailingEdgeBevel={fixed:.004,elevator:.018};
const finRootY=1.20,finTipY=9.20;
const finHeightFraction=y=>(y-finRootY)/(finTipY-finRootY);
const finTrailing=y=>THREE.MathUtils.lerp(17.50,19.64,finHeightFraction(y));
const fin=[
  [finRootY,6.05,.23],[2.10,6.15,.25],[2.18,9.22,.29],[2.65,11.63,.30],
  [3.33,12.78,.25],[5.80,15.00,.19],[finTipY,18.08,.07]
].map(([y,leading,thickness])=>[y,leading,finTrailing(y),thickness]);

function mesh(parent,name,geometry,material,position=[0,0,0]){
  const part=new THREE.Mesh(geometry,material);
  part.name=name;
  part.position.fromArray(position);
  part.castShadow=part.receiveShadow=true;
  parent.add(part);
  return part;
}

function addCockpitRearWall(parent){
  const [z,halfWidth,radius,center]=cockpitRearStation;
  const floor=-.50;
  const outline=new THREE.Shape();
  const floorAngle=Math.asin((floor-center)/radius);
  // Inset the wall from the faceted skin so its rim stays inside the fuselage.
  outline.absellipse(0,center,halfWidth*.992,radius*.992,floorAngle,Math.PI-floorAngle);
  outline.closePath();
  const wall=new THREE.Mesh(new THREE.ShapeGeometry(outline,32),
    new THREE.MeshBasicMaterial({color:0x141819,toneMapped:false}));
  wall.name='737 cockpit rear wall';
  wall.position.z=z;
  wall.rotation.y=Math.PI;
  parent.add(wall);

  if(typeof document!=='undefined'){
    new THREE.TextureLoader().load(MAX8_COCKPIT_REAR_TEXTURE,map=>{
      map.colorSpace=THREE.SRGBColorSpace;
      const width=2.95,height=width*map.image.height/map.image.width;
      const panel=new THREE.Mesh(new THREE.PlaneGeometry(width,height),
        new THREE.MeshBasicMaterial({map,toneMapped:false}));
      panel.name='737 cockpit rear photo';
      panel.position.set(0,floor+height/2,.006);
      wall.add(panel);
    });
  }
}

function loft(stations,point,sides=40){
  const positions=[],uv=[],indices=[];
  stations.forEach((station,i)=>{
    for(let j=0;j<=sides;j++){
      positions.push(...point(station,j/sides*tau,j/sides));
      uv.push(i/(stations.length-1),j/sides);
      if(i===stations.length-1||j===sides)continue;
      const a=i*(sides+1)+j,b=a+sides+1;
      indices.push(a,a+1,b,b,a+1,b+1);
    }
  });
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  smoothLoftNormals(geometry,sides+1);
  return geometry;
}

function smoothLoftNormals(geometry,stride){
  geometry.computeVertexNormals();
  // Average both copies of the UV seam before shading the curved skin.
  const normals=geometry.attributes.normal;
  const normal=new THREE.Vector3(),last=new THREE.Vector3();
  for(let start=0;start<normals.count;start+=stride){
    const end=start+stride-1;
    normal.fromBufferAttribute(normals,start).add(last.fromBufferAttribute(normals,end)).normalize();
    normals.setXYZ(start,normal.x,normal.y,normal.z);
    normals.setXYZ(end,normal.x,normal.y,normal.z);
  }
}

function windshieldContours(skin){
  const ray=new THREE.Raycaster();
  return [-1,1].flatMap(side=>windshield.map(({outline,fromSide})=>{
    ray.ray.direction.set(fromSide?-side:0,0,fromSide?0:1);
    const corners=outline.map(point=>new THREE.Vector2(...point));
    const winding=Math.sign(THREE.ShapeUtils.area(corners));
    const normals=corners.map((corner,i)=>{
      const edge=corners[(i+1)%corners.length].clone().sub(corner).normalize();
      return new THREE.Vector2(edge.y,-edge.x).multiplyScalar(winding);
    });
    // Set widths in the pane's projection before mapping the trim onto the curved skin.
    return [.026,.021,.013,0].map(width=>{
      const expanded=corners.map((corner,i)=>{
        const before=normals[(i+normals.length-1)%normals.length],after=normals[i];
        return corner.clone().addScaledVector(before.clone().add(after),width/(1+before.dot(after)));
      });
      const rounded=expanded.map((corner,i)=>{
        const before=expanded[(i+expanded.length-1)%expanded.length];
        const after=expanded[(i+1)%expanded.length];
        const radius=.012+width;
        const start=corner.clone().addScaledVector(before.clone().sub(corner).normalize(),radius);
        const end=corner.clone().addScaledVector(after.clone().sub(corner).normalize(),radius);
        return new THREE.QuadraticBezierCurve(start,corner,end);
      });
      return rounded.flatMap((curve,i)=>{
        const next=rounded[(i+1)%rounded.length];
        const edge=new THREE.LineCurve(curve.v2,next.v0);
        const points=[...curve.getPoints(4).slice(0,-1),...edge.getPoints(12).slice(0,-1)];
        return points.map(({x:along,y})=>{
          ray.ray.origin.set(fromSide?side*3:side*along,y,fromSide?along:-halfLength-1);
          return ray.intersectObject(skin,false)[0].uv;
        });
      });
    });
  }));
}

function strokePanelLines(ctx,paths){
  ctx.beginPath();
  for(const [start,...points] of paths){
    ctx.moveTo(...start);
    for(const point of points)ctx.lineTo(...point);
  }
  ctx.stroke();
}

// Boeing vector artwork: https://commons.wikimedia.org/wiki/File:Boeing_full_logo.svg
const boeingLogoOutline=[
  "M27,24.16a13.54,13.54,0,0,0-4.79-17c2.17-2.23,4.52-4.44,7-6.55A61,61,0,0,0,21,6.46,13.54,13.54,0,0,0,4.47,27.29c-2.59,5.61-3,10.11-.76,11.63,2.45,1.63,7.77-1.33,11-6.14,0,0-4.94,4.45-7.65,3.43-1.67-.63-1.67-3.19-.3-6.85a13.54,13.54,0,0,0,17.52-1.28l.48.9c5.9-.48,23.51-.95,23.51-.95C48.23,27.2,36.57,28,27,24.16ZM2.82,18.45A11.92,11.92,0,0,1,19.67,7.61,64.92,64.92,0,0,0,5.26,25.68,11.86,11.86,0,0,1,2.82,18.45ZM14.73,30.36a11.86,11.86,0,0,1-7.37-2.55c2.36-5.32,7.16-12.46,13.71-19.44a11.91,11.91,0,0,1,4.43,15.15,21.76,21.76,0,0,1-5.66-3.69l3.59,6.74A11.87,11.87,0,0,1,14.73,30.36Z",
  "M107.76 17.21 109.96 14.28 102.28 14.28 104.17 11.77 111.86 11.77 114.07 8.84 98.73 8.84 88.18 22.84 103.52 22.84 105.72 19.91 98.04 19.91 100.07 17.21 107.76 17.21 107.76 17.21Z",
  "M118.41 8.84 107.86 22.84 115.52 22.84 126.06 8.84 118.41 8.84 118.41 8.84Z",
  "M143.91 8.84 138.56 15.94 136.92 8.84 130.94 8.84 120.39 22.84 125.45 22.84 130.75 15.81 132.38 22.84 138.42 22.84 148.97 8.84 143.91 8.84 143.91 8.84Z",
  "M168.93,8.84h-12.3a6.43,6.43,0,0,0-5.15,2.57l-6.35,8.43a1.85,1.85,0,0,0-.38,1.13,1.88,1.88,0,0,0,1.87,1.88h12.3a6.44,6.44,0,0,0,5.16-2.57l1.53-2h1.78l2.22-3h-9.42l-3,3.95a1.67,1.67,0,0,1-1.34.67h-2.17a.49.49,0,0,1-.49-.49.46.46,0,0,1,.1-.29l5-6.7a1.66,1.66,0,0,1,1.34-.67h2.17a.49.49,0,0,1,.49.49.51.51,0,0,1-.1.29l-.82,1.09h7.64l1.35-1.8a1.87,1.87,0,0,0-1.5-3Z",
  "M92.45,10.72a1.87,1.87,0,0,0-1.87-1.87H78.28a6.44,6.44,0,0,0-5.16,2.57l-6.35,8.43a1.88,1.88,0,0,0,1.5,3h12.3a6.44,6.44,0,0,0,5.16-2.57l6.35-8.43a1.86,1.86,0,0,0,.37-1.13ZM83.9,12.55l-5,6.69a1.66,1.66,0,0,1-1.34.67H75.35a.49.49,0,0,1-.39-.78l5-6.7a1.69,1.69,0,0,1,1.34-.67h2.17a.49.49,0,0,1,.49.49.51.51,0,0,1-.1.29Z",
  "M63.52,16.18a6.43,6.43,0,0,0,3.72-2.41l1.46-1.93a1.87,1.87,0,0,0-1.5-3H51.68l-10.55,14H57.19a6.44,6.44,0,0,0,5.16-2.57l1.49-2a1.47,1.47,0,0,0,.3-.9,1.51,1.51,0,0,0-.61-1.21ZM56.42,18l-.95,1.26a1.67,1.67,0,0,1-1.34.67H51l2-2.7h3a.49.49,0,0,1,.49.49.47.47,0,0,1-.1.29Zm4.1-5.44-.81,1.07a1.68,1.68,0,0,1-1.34.66H55.24l1.89-2.51h3a.49.49,0,0,1,.49.49.51.51,0,0,1-.1.29Z",
].join(' ');

function bodyPaint(skin){
  if(typeof document==='undefined')return null;
  const boeingLogo=new Path2D(boeingLogoOutline);
  const canvas=document.createElement('canvas');
  canvas.width=4096;canvas.height=1024;
  const ctx=canvas.getContext('2d');
  const at=z=>(z+halfLength)/MAX8.length*canvas.width;
  const y=angle=>angle/tau*canvas.height;
  const logoZ=-12,logoAngle=-.30,logoTop=-43,logoScale=2.55;
  const [, ,logoRadius,logoCenter]=foilStation(body,logoZ);
  const wordmarkBaselineAngle=logoAngle-(logoTop+22.84*logoScale)*tau/canvas.height;
  const wordmarkBaselineY=logoCenter+logoRadius*Math.sin(wordmarkBaselineAngle);
  const baselineAngleAt=z=>{
    const [, ,radius,center]=foilStation(body,z);
    return Math.asin((wordmarkBaselineY-center)/radius);
  };
  ctx.fillStyle='#f2f4f3';ctx.fillRect(0,0,canvas.width,canvas.height);
  // Heights in side elevation keep the stripe aligned as the nose widens and rises.
  const paintBoundary=new THREE.CubicInterpolant(
    new Float32Array([-halfLength,-18.12,-16.45,-14.9,-13.0,-11.2,-8.8,-6.4,-3.8,-1.45,-.25,1.2,5.5,8,9.6,11.4,13.7,16,18.5,halfLength]),
    new Float32Array([-.40,-.10,.20,.39,.51,.45,.28,.04,-.23,-.412,-.444,-.365,.025,.27,.52,.78,1.14,1.19,1.30,1.36]),
    1,
  );
  const belly=z=>angleAtHeight(z,paintBoundary.evaluate(z)[0]);
  function beltPath(start,end,low,high){
    ctx.beginPath();
    const samples=Math.max(70,Math.ceil((end-start)/.14));
    for(const wrap of [-tau,0,tau]){
      for(let i=0;i<=samples;i++){
        const z=THREE.MathUtils.lerp(start,end,i/samples);
        ctx.lineTo(at(z),y(low(z)+wrap));
      }
      for(let i=samples;i>=0;i--){
        const z=THREE.MathUtils.lerp(start,end,i/samples);
        ctx.lineTo(at(z),y(high(z)+wrap));
      }
      ctx.closePath();
    }
  }
  function belt(start,end,low,high,fill){
    beltPath(start,end,low,high);
    ctx.fillStyle=fill;ctx.fill();
  }
  function angleAtHeight(z,height){
    const [, ,radius,center]=foilStation(body,z);
    return radius===0?0:Math.asin(THREE.MathUtils.clamp((height-center)/radius,-1,1));
  }
  const edge=z=>{
    const angle=belly(z);
    if(z<=8.3)return angle+.023;
    const [, ,radius,center]=foilStation(body,z);
    const level=center+radius*Math.sin(angle);
    const separator=angleAtHeight(z,level+Math.min(.145,radius*.45));
    return THREE.MathUtils.lerp(angle+.023,separator,THREE.MathUtils.smoothstep(z,8.3,10.6));
  };
  const darkSide=z=>Math.PI-belly(z),darkFloor=z=>tau+belly(z);
  belt(-halfLength,halfLength,darkSide,darkFloor,underbellyBlue);

  function levelStripe(start,end,height,thickness,fill){
    const low=z=>angleAtHeight(z,height-thickness/2);
    const high=z=>angleAtHeight(z,height+thickness/2);
    belt(start,end,low,high,fill);
    belt(start,end,z=>Math.PI-high(z),z=>Math.PI-low(z),fill);
  }

  ctx.save();
  beltPath(-halfLength,halfLength,edge,z=>Math.PI-edge(z));
  ctx.clip();
  for(let i=0;i<10;i++){
    const start=-5.4+i*.42,end=12.45;
    const gray=ctx.createLinearGradient(at(start),0,at(end),0);
    gray.addColorStop(0,'rgba(129,143,151,0)');
    gray.addColorStop(.28,'rgba(129,143,151,.28)');
    gray.addColorStop(.76,'rgba(115,132,142,.64)');
    gray.addColorStop(1,'rgba(115,132,142,0)');
    levelStripe(start,end,1.25-i*.15,.060,gray);
  }
  ctx.restore();

  ctx.save();
  beltPath(-halfLength,halfLength,darkSide,darkFloor);
  ctx.clip();
  for(let i=0;i<15;i++){
    const height=.86-i*.15;
    const start=1.4+Math.max(0,i-5)*.24,end=13.65+height*.70;
    const cyan=ctx.createLinearGradient(at(start),0,at(end),0);
    const strength=.84-.39*THREE.MathUtils.smoothstep(-height,.58,1.32);
    // Each line stays level, while the fade follows the sweep of the white separator.
    for(let sample=0;sample<=40;sample++){
      const progress=sample/40;
      const z=THREE.MathUtils.lerp(start,end,progress);
      const belowDivider=paintBoundary.evaluate(z)[0]-height;
      const nearDivider=THREE.MathUtils.smoothstep(belowDivider,.045,.24);
      const fadeIn=THREE.MathUtils.smoothstep(z,start,start+1.90);
      const fadeOut=1-THREE.MathUtils.smoothstep(z,end-2.65,end);
      cyan.addColorStop(progress,'rgba(42,180,216,'+(strength*nearDivider*fadeIn*fadeOut)+')');
    }
    levelStripe(start,end,height,.041,cyan);
  }
  ctx.restore();
  paintFuselageTail(ctx,canvas,at,edge);
  belt(-halfLength,halfLength,belly,edge,'#f4f5f6');
  belt(-halfLength,halfLength,z=>Math.PI-edge(z),z=>Math.PI-belly(z),'#f4f5f6');

  // Multiply into the painted skin so the same seam follows white, blue, and striped panels.
  ctx.save();
  ctx.globalCompositeOperation='multiply';
  ctx.strokeStyle='rgba(50,66,76,.24)';
  ctx.lineWidth=1.8;
  const bodySeams=[];
  for(const [first,last,stations] of [
    [0,.54,[-16.25,-12.55,-8.65,-4.35,1.95,6.90,11.60,15.70]],
    [.54,.99,[-15.45,-10.90,-6.75,-2.55,3.65,8.55,13.35,16.35]],
    [.99,Math.PI-.99,[-14.55,-9.35,-5.20,-.55,4.90,9.80,14.30,16.75]],
    [Math.PI,tau,[-15.75,-11.65,-7.65,-3.25,2.70,7.55,12.45,16.15]],
  ]){
    for(const z of stations){
      bodySeams.push([[at(z),y(first)],[at(z),y(last)]]);
      if(last<=Math.PI/2)bodySeams.push([[at(z),y(Math.PI-last)],[at(z),y(Math.PI-first)]]);
    }
  }
  for(const angle of [.54,.99,Math.PI-.99,Math.PI-.54,Math.PI+.60,tau-.60]){
    bodySeams.push([[at(-16.55),y(angle)],[at(15.25),y(angle)],[at(16.9),y(angle+(1.5*Math.PI-angle)*.08)]]);
  }
  strokePanelLines(ctx,bodySeams);
  ctx.restore();

  const frontHatchZ=-14.75,aftHatchZ=12.16;
  const [,,frontHatchRadius,frontHatchCenter]=foilStation(body,frontHatchZ);
  const hatchHeight=frontHatchCenter+frontHatchRadius*Math.sin(.28);
  const hatchTop=hatchHeight+.43,hatchBottom=hatchHeight-.43,hatchCorner=.08;
  // Lay out both cabin hatches at the same heights in side elevation, then wrap them onto the skin.
  const cabinHatches=[[frontHatchZ,.82],[aftHatchZ,.79]].map(([z,width])=>{
    const left=z-width/2,right=z+width/2;
    const outline=new THREE.Shape();
    outline.moveTo(left+hatchCorner,hatchTop);
    outline.lineTo(right-hatchCorner,hatchTop);
    outline.quadraticCurveTo(right,hatchTop,right,hatchTop-hatchCorner);
    outline.lineTo(right,hatchBottom+hatchCorner);
    outline.quadraticCurveTo(right,hatchBottom,right-hatchCorner,hatchBottom);
    outline.lineTo(left+hatchCorner,hatchBottom);
    outline.quadraticCurveTo(left,hatchBottom,left,hatchBottom+hatchCorner);
    outline.lineTo(left,hatchTop-hatchCorner);
    outline.quadraticCurveTo(left,hatchTop,left+hatchCorner,hatchTop);
    return {z,outline:outline.getSpacedPoints(64)};
  });

  for(const side of [-1,1]){
    const angle=a=>side===1?a:Math.PI-a;
    for(let window=0;window<43;window++){
      const z=-13.8+window*.59;
      if([-.9,.06].some(exit=>Math.abs(z-exit)<.22))continue;
      const x=at(z),center=y(angle(.27));
      ctx.fillStyle='#2a3c49';
      ctx.beginPath();ctx.roundRect(x-10,center-9,20,18,6);ctx.fill();
      ctx.save();
      ctx.globalCompositeOperation='destination-out';
      ctx.beginPath();ctx.roundRect(x-8,center-7,16,14,4);ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle='#8b9ca2';ctx.lineWidth=2;
    for(const {z,outline} of cabinHatches){
      ctx.beginPath();
      // The aft hatch straddles the texture seam on the right side of the fuselage.
      for(const wrap of [-tau,0,tau]){
        ctx.moveTo(at(outline[0].x),y(angle(angleAtHeight(outline[0].x,outline[0].y))+wrap));
        for(const {x,y:height} of outline.slice(1))ctx.lineTo(at(x),y(angle(angleAtHeight(x,height))+wrap));
        ctx.closePath();
      }
      ctx.stroke();
      ctx.fillStyle='#607482';
      ctx.fillRect(at(z)-3,y(angle(angleAtHeight(z,hatchHeight)))-1,10,3);
    }
    for(const z of [-.9,.06]){
      const w=.67,h=.5;
      ctx.beginPath();ctx.roundRect(at(z-w/2),y(angle(.28))-h*42,(at(w)-at(0)),h*84,9);ctx.stroke();
      ctx.fillStyle='#607482';ctx.fillRect(at(z)-3,y(angle(.28))-1,10,3);
    }
    const lettering=(z,a,draw)=>{
      ctx.save();ctx.translate(at(z),y((angle(a)+tau)%tau));
      if(side===1)ctx.rotate(Math.PI);
      ctx.textAlign='center';ctx.textBaseline='middle';draw();ctx.restore();
    };
    const alignedLettering=(z,draw)=>{
      lettering(z,baselineAngleAt(z),()=>{
        // Follow a level baseline in side view as the fuselage tapers under the lettering.
        const left=z-.55,right=z+.55;
        const slope=side*y(baselineAngleAt(right)-baselineAngleAt(left))/(at(right)-at(left));
        ctx.transform(1,slope,0,1,0,0);
        ctx.textBaseline='alphabetic';
        draw();
      });
    };
    lettering(logoZ,logoAngle,()=>{
      ctx.translate(-197,logoTop);
      ctx.scale(logoScale,logoScale);
      ctx.fillStyle='#f3f5f7';
      ctx.fill(boeingLogo);
    });
    lettering(-5.5,.46,()=>{
      ctx.fillStyle='#afb6ba';ctx.font='300 78px Arial';ctx.fillText('MAX',22,0);
      ctx.font='30px Arial';ctx.fillText('737',-111,-20);
    });
    alignedLettering(-16.85,()=>{
      ctx.scale(1.30,1);
      ctx.fillStyle='#f4f6f7';ctx.font='italic 800 23px Arial';ctx.fillText('737 MAX',0,0);
    });
    alignedLettering(11.45,()=>{
      ctx.font='600 33px Arial';
      ctx.strokeStyle=underbellyBlue;
      ctx.lineWidth=2;
      ctx.lineJoin='round';
      ctx.strokeText('N8704Q',0,0);
      ctx.fillStyle='#f4f6f7';
      ctx.fillText('N8704Q',0,0);
    });

  }
  const bezelColors=['#65747e','#b4bec5','#28353e','#000'];
  for(const layers of windshieldContours(skin)){
    layers.forEach((contour,i)=>{
      ctx.beginPath();
      ctx.moveTo(contour[0].x*canvas.width,contour[0].y*canvas.height);
      for(const {x,y} of contour.slice(1))ctx.lineTo(x*canvas.width,y*canvas.height);
      ctx.closePath();
      ctx.save();
      if(i===layers.length-1)ctx.globalCompositeOperation='destination-out';
      ctx.fillStyle=bezelColors[i];
      ctx.fill();
      ctx.restore();
    });
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.flipY=false;texture.anisotropy=8;
  return texture;
}

const tailPatternZ=5.95,tailPatternBottom=-1.5,tailPatternTop=finTipY+.15;
const tailPatternScale=64,finPaintBottom=1,finPaintEnd=halfLength;
const tailSweepTop=z=>.46+.86*(z-9.48);
const tailSweepZ=y=>9.48+(y-.46)/.86;
const tailPatternX=z=>(z-tailPatternZ)*tailPatternScale;
const tailPatternY=y=>(tailPatternTop-y)*tailPatternScale;
let tailPatternCanvas;
function tailPattern(){
  if(tailPatternCanvas)return tailPatternCanvas;
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(tailPatternX(halfLength));
  canvas.height=Math.ceil(tailPatternY(tailPatternBottom));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const gradient=ctx.createLinearGradient(0,canvas.height,canvas.width*.8,0);
  gradient.addColorStop(0,'#0879aa');
  gradient.addColorStop(.44,'#079cc6');
  gradient.addColorStop(1,'#10b5d1');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  for(let row=0;row*31<canvas.height+18;row++){
    for(let col=0;col*30<canvas.width+18;col++){
      const x=col*30+(row%2)*14,y=row*31;
      ctx.fillStyle=(row+col)%4===0?'#087caa':'#61dced';
      ctx.globalAlpha=.49+(row%3)*.07;
      ctx.beginPath();
      ctx.ellipse(x,y,10.8,16,.60,0,tau);
      ctx.fill();
    }
  }
  tailPatternCanvas=canvas;
  return canvas;
}

function paintFuselageTail(ctx,canvas,at,edge){
  const pattern=tailPattern();
  const pixels=pattern.getContext('2d').getImageData(0,0,pattern.width,pattern.height).data;
  const firstX=Math.floor(at(8.5)),width=canvas.width-firstX;
  const paint=ctx.getImageData(firstX,0,width,canvas.height),output=paint.data;
  const sinAngles=Float64Array.from({length:canvas.height},(_,row)=>Math.sin((row+.5)*tau/canvas.height));
  for(let x=0;x<width;x++){
    const z=(firstX+x+.5)/canvas.width*MAX8.length-halfLength;
    const [, ,radius,center]=foilStation(body,z);
    const lower=center+radius*Math.sin(edge(z));
    const upper=tailSweepTop(z);
    if(upper<=lower)continue;
    const column=THREE.MathUtils.clamp(Math.floor(tailPatternX(z)),0,pattern.width-1);
    for(let row=0;row<canvas.height;row++){
      const height=center+radius*sinAngles[row];
      const opacity=THREE.MathUtils.clamp(.5+75*Math.min(height-lower,upper-height),0,1);
      if(opacity===0)continue;
      const sampleRow=THREE.MathUtils.clamp(Math.floor(tailPatternY(height)),0,pattern.height-1);
      const from=(sampleRow*pattern.width+column)*4,to=(row*width+x)*4;
      for(let channel=0;channel<3;channel++){
        output[to+channel]=THREE.MathUtils.lerp(output[to+channel],pixels[from+channel],opacity);
      }
    }
  }
  ctx.putImageData(paint,firstX,0);
}

const tailEightOutline=[
  'M164 0 C225 0 264 38 264 88 C264 118 244 143 212 155',
  'C253 174 270 204 270 244 C270 305 221 345 142 345',
  'C61 345 16 305 16 249 C16 210 36 177 77 157 C44 145 28 116 28 87 C28 36 80 0 164 0Z',
  'M154 42 C113 42 87 61 87 90 C87 120 114 139 153 139 C193 139 217 119 217 91 C217 61 193 42 154 42Z',
  'M142 183 C95 183 68 209 68 248 C68 287 96 308 143 308 C190 308 219 283 219 246 C219 209 190 183 142 183Z',
].join(' ');
const finPaintU=z=>(z-tailPatternZ)/(finPaintEnd-tailPatternZ);
const finPaintV=y=>(tailPatternTop-y)/(tailPatternTop-finPaintBottom);

function finPaint(){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const ctx=canvas.getContext('2d');
  const pattern=tailPattern(),eight=new Path2D(tailEightOutline);
  const point=(y,z)=>[finPaintU(z)*512,finPaintV(y)*512];
  for(const side of [-1,1]){
    ctx.save();ctx.translate(side===1?512:0,0);
    ctx.beginPath();ctx.rect(0,0,512,512);ctx.clip();
    ctx.drawImage(pattern,0,0,tailPatternX(finPaintEnd),tailPatternY(finPaintBottom),0,0,512,512);
    // Carry the white cabin paint onto the forward part of the dorsal fillet.
    ctx.fillStyle='#f2f4f3';
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.lineTo(...point(tailPatternTop,tailSweepZ(3.33)));
    ctx.lineTo(...point(3.33,tailSweepZ(3.33)));
    ctx.lineTo(...point(finPaintBottom,tailSweepZ(finPaintBottom)));
    ctx.lineTo(0,512);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    const [eightX,eightY]=point(8.0,13.95);
    const [eightRight,eightBottom]=point(1.96,19.38);
    const shear=-.90*512/(finPaintEnd-tailPatternZ)/345;
    ctx.transform((eightRight-eightX)/270,0,shear,(eightBottom-eightY)/345,eightX,eightY);
    ctx.fillStyle='#c8d1d5';
    ctx.fill(eight,'evenodd');
    ctx.restore();

    ctx.save();
    const [labelX,labelY]=point(2.18,15.27);
    ctx.translate(labelX,labelY);
    ctx.textAlign='center';ctx.textBaseline='alphabetic';
    ctx.font='italic 900 83px Arial';
    const labelWidth=4.05*512/(finPaintEnd-tailPatternZ);
    ctx.scale(-side*labelWidth/ctx.measureText('737').width,1);
    ctx.strokeStyle='rgba(28,88,110,.30)';
    ctx.lineWidth=1.3;
    ctx.lineJoin='round';
    ctx.strokeText('737',0,0);
    ctx.fillStyle='#fff';
    ctx.fillText('737',0,0);
    ctx.restore();

    ctx.globalCompositeOperation='multiply';
    ctx.strokeStyle='rgba(38,63,76,.24)';
    ctx.lineWidth=1.3;
    strokePanelLines(ctx,[
      fin.map(([y,leading,trailing])=>point(y,THREE.MathUtils.lerp(leading,trailing,.32))),
      fin.map(([y,leading,trailing])=>point(y,THREE.MathUtils.lerp(leading,trailing,.58))),
      ...fin.slice(1,-1).map(([y,leading,trailing])=>[
        point(y,THREE.MathUtils.lerp(leading,trailing,.17)),
        point(y,THREE.MathUtils.lerp(leading,trailing,.69)),
      ]),
    ]);
    ctx.restore();
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.flipY=false;texture.anisotropy=8;
  return texture;
}

function mapFinPaint(geometry){
  const {position,uv}=geometry.attributes;
  const sides=new Float32Array(position.count);
  for(let i=0;i<position.count;i++){
    sides[i]=position.getX(i);
    uv.setXY(i,finPaintU(position.getZ(i))/2,finPaintV(position.getY(i)));
  }
  geometry.setAttribute('finSide',new THREE.BufferAttribute(sides,1));
  return geometry;
}

function foilPaint(material,outline,{panelOutlines=[],sectionSeams=[],spanSeams=outline.slice(1,-1)}={}){
  if(typeof document==='undefined')return material;
  const canvas=document.createElement('canvas');
  const minX=outline[0][0]-.1,lastX=outline.at(-1)[0]+.1;
  const minZ=Math.min(...outline.map(station=>station[2]))-.1;
  const lastZ=Math.max(...outline.map(station=>station[3]))+.1;
  const width=lastX-minX,height=lastZ-minZ;
  canvas.width=Math.ceil(width*104);canvas.height=Math.ceil(height*104);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.scale(canvas.width/width,canvas.height/height);
  ctx.translate(-minX,-minZ);
  ctx.strokeStyle='rgba(47,61,70,.28)';
  ctx.lineWidth=.019;
  const panelPoint=([x,,leading,trailing],chord)=>[x,THREE.MathUtils.lerp(leading,trailing,chord)];
  strokePanelLines(ctx,[
    ...[.17,.39,.64].map(chord=>outline.map(station=>panelPoint(station,chord))),
    ...spanSeams.map(station=>[panelPoint(station,.17),panelPoint(station,.64)]),
    ...panelOutlines,
  ]);
  ctx.strokeStyle='rgba(47,61,70,.52)';
  ctx.lineWidth=.035;
  strokePanelLines(ctx,sectionSeams);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.flipY=false;map.anisotropy=8;
  const paint=material.clone();
  paint.map=map;
  paint.userData.foilPaintBounds={minX,minZ,width,height};
  return paint;
}

function mapFoilPaint(geometry,material,x=0,z=0){
  const bounds=material.userData.foilPaintBounds;
  if(!bounds)return geometry;
  const {minX,minZ,width,height}=bounds;
  const {position,uv}=geometry.attributes;
  for(let i=0;i<position.count;i++){
    uv.setXY(i,(position.getX(i)+x-minX)/width,(position.getZ(i)+z-minZ)/height);
  }
  return geometry;
}

function foil(parent,name,stations,material,{hinge,move=false,pivot=[0,0,0],noseCut=0,hingeBevel=.12}={}){
  const sides=hingeBevel<=trailingEdgeBevel.fixed?80:40;
  const geometry=loft(stations,([x,y,leading,trailing,depth],angle)=>{
    const chord=(1-Math.cos(angle))/2;
    const split=hinge?.(x);
    const first=move?split+controlGap:THREE.MathUtils.lerp(leading,trailing,noseCut);
    const z=THREE.MathUtils.lerp(first,hinge&&!move?split-controlGap:trailing,chord);
    const u=(z-leading)/(trailing-leading);
    const edge=hinge?THREE.MathUtils.smoothstep(move?chord:1-chord,0,hingeBevel):1;
    const nose=noseCut?THREE.MathUtils.smoothstep(chord,0,.008):1;
    return [x-pivot[0],y+Math.sign(Math.sin(angle))*Math.sqrt(Math.max(0,4*u*(1-u)))*depth*edge*nose-pivot[1],z-pivot[2]];
  },sides);
  return mesh(parent,name,mapFoilPaint(geometry,material,pivot[0],pivot[2]),material);
}

function flapWingSkin(parent,name,stations,material,hinge,noseCut){
  const geometry=loft(stations,([x,y,leading,trailing,depth],_angle,turn)=>{
    const sample=Math.round(turn*70);
    const front=THREE.MathUtils.lerp(leading,trailing,noseCut);
    const spar=hinge(x)-controlGap;
    const lip=THREE.MathUtils.lerp(hinge(x)+controlGap,trailing,flapSections[0].end)-foreFlapExposed;
    const sectionHeight=z=>{
      const u=(z-leading)/(trailing-leading);
      return depth*Math.sqrt(4*u*(1-u));
    };
    const upperY=(z,chord)=>y+sectionHeight(z)*(noseCut?THREE.MathUtils.smoothstep(chord,0,.008):1);
    if(sample<=32){
      const chord=(1-Math.cos(Math.PI*sample/32))/2;
      const z=THREE.MathUtils.lerp(front,lip,chord);
      return [x,upperY(z,chord),z];
    }
    // The fixed lip tapers outward, leaving a narrow slot above the fore flap.
    const lipThickness=.025+.05*(1-THREE.MathUtils.smoothstep(x,flapRoot,inboardFlapEnd));
    if(sample===33)return [x,upperY(lip,1)-lipThickness,lip];
    if(sample===34)return [x,upperY(spar,1)-lipThickness-.01,spar];
    const chord=(1+Math.cos(Math.PI*(sample-35)/35))/2;
    const z=THREE.MathUtils.lerp(front,spar,chord);
    const nose=noseCut?THREE.MathUtils.smoothstep(chord,0,.008):1;
    return [x,y-sectionHeight(z)*nose,z];
  },70);
  return mesh(parent,name,mapFoilPaint(geometry,material),material);
}

function addWinglet(parent,name,stations,inside,outside){
  const part=foil(parent,name,stations,inside);
  if(inside===outside)return;
  const {geometry}=part;
  const indices=geometry.index.array,inner=[],outer=[];
  const sides=geometry.attributes.position.count/stations.length-1;
  const rises=stations.at(-1)[1]>stations[0][1];
  for(let i=0;i<indices.length;i+=6){
    const lower=Math.floor(i/6)%sides>=sides/2;
    (lower===rises?outer:inner).push(...indices.subarray(i,i+6));
  }
  geometry.setIndex([...inner,...outer]);
  geometry.addGroup(0,inner.length,0);
  geometry.addGroup(inner.length,outer.length,1);
  part.material=[inside,outside];
}

export function addMax8UpperWinglet(parent,inside,outside=inside,name='Upper winglet'){
  addWinglet(parent,name,[
    [16.82,.56,3.83,8.75,.085],[17.39,1.48,5.8,8.58,.084],
    [17.78,2.51,7.36,8.79,.054],[halfSpan,3.62,8.84,9.17,.017]
  ],inside,outside);
}

export function addMax8SplitWinglets(parent,inside,outside,prefix){
  addMax8UpperWinglet(parent,inside,outside,prefix+' upper split winglet');
  addWinglet(parent,prefix+' lower split winglet',[
    [16.79,.57,5.48,8.70,.073],[17.45,-.19,7.30,8.68,.062],
    [halfSpan,-1.01,8.70,8.96,.018]
  ],inside,outside);
}

function hingedControl(parent,stations,hinge,hingeHeight){
  const group=new THREE.Group();
  const [[rootX,rootY],[tipX,tipY]]=[stations[0],stations.at(-1)];
  const pivot=[rootX,hingeHeight?.(rootX)??rootY,hinge(rootX)];
  group.position.fromArray(pivot);parent.add(group);
  group.userData.hingeAxis=new THREE.Vector3(tipX-rootX,(hingeHeight?.(tipX)??tipY)-pivot[1],hinge(tipX)-pivot[2]).normalize();
  return {group,pivot};
}

function control(parent,name,stations,material,hinge,hingeBevel){
  const {group,pivot}=hingedControl(parent,stations,hinge);
  foil(group,name,stations,material,{hinge,move:true,pivot,hingeBevel});
  return group;
}

function segmentedFlap(parent,name,stations,material,hinge){
  // Both assemblies rotate about the same line and their matching sections share travel.
  const {group,pivot}=hingedControl(parent,stations,hinge,flapHingeHeight);
  group.name=name;
  group.userData.trackOrigin=group.position.clone();
  for(const {name:section,start,end,aft,down,pitch,camber,thickness} of flapSections){
    // The mid flap starts just under the fore flap, then slides aft to open a narrow slot.
    const fore=section==='fore',mid=section==='mid';
    const geometry=loft(stations,([x,y,leading,trailing,depth],_angle,turn)=>{
      // Sample the top and bottom of the thin shell and close the edges.
      const sample=Math.round(turn*64);
      const upper=sample<32||sample===64;
      const step=sample===64?0:upper?sample:63-sample;
      const root=hinge(x)+controlGap;
      const chordLength=trailing-root;
      const leadingChord=fore?-foreFlapUnderlap/chordLength:mid?start-midFlapUnderlap/chordLength:start-.13;
      const progress=(1-Math.cos(Math.PI*step/31))*.5;
      const chord=THREE.MathUtils.lerp(leadingChord,end,progress);
      const z=THREE.MathUtils.lerp(root,trailing,chord);
      const u=(z-leading)/(trailing-leading);
      const height=Math.sqrt(Math.max(0,4*u*(1-u)))*depth+4*camber*progress*(1-progress);
      const lipRecess=mid?foreFlapRecess+.03:.082;
      // The buried nose rises as the swept hinge lowers the trailing edge.
      const noseRecess=.13*(1-THREE.MathUtils.smoothstep(progress,0,.55));
      const recess=fore?foreFlapRecess+noseRecess:lipRecess*(1-THREE.MathUtils.smoothstep(chord,start,start+.036));
      const nose=THREE.MathUtils.smoothstep(chord,leadingChord,leadingChord+.025);
      const taper=1-.86*THREE.MathUtils.smoothstep(chord,end-.11,end);
      const skin=thickness*nose*taper;
      return [x-pivot[0],y+height-recess-(upper?0:skin)-pivot[1],z-pivot[2]];
    },64);
    const panel=mesh(group,name+' '+section+' section',mapFoilPaint(geometry,material,pivot[0],pivot[2]),material);
    const position=geometry.attributes.position;
    const leadingEdge=new THREE.Vector3().fromBufferAttribute(position,0);
    const axis=new THREE.Vector3().fromBufferAttribute(position,position.count-65).sub(leadingEdge).normalize();
    panel.userData.flapTravel={aft:aft*flapChordAtSplit,down:down*flapChordAtSplit,pitch:pitch*Math.PI/180,leadingEdge,axis};
  }
  return group;
}

function addSlat(parent,name,stations,material,guideMaterial,blendSpan=0){
  const hingePoint=([x,y,leading,trailing])=>new THREE.Vector3(x,y,THREE.MathUtils.lerp(leading,trailing,slatChord));
  const rest=hingePoint(stations[0]);
  const axis=hingePoint(stations.at(-1)).sub(rest).normalize();
  const track=new THREE.Group();
  track.name=name+' track';
  track.position.copy(rest);
  parent.add(track);
  const sides=64;
  const skin=loft(stations,([x,y,leading,trailing,depth],angle)=>{
    const chord=(1-Math.cos(angle))/2;
    const u=chord*slatChord;
    // The rear lip overlaps the fixed nose at the intermediate stop, then clears it at Full Extend.
    const overlap=(trailing-leading)*slatChord*MAX8_SLAT_TUNING.rearOverlap;
    const z=THREE.MathUtils.lerp(leading,trailing,u)+(overlap-.008)*chord;
    const bevel=THREE.MathUtils.smoothstep(1-chord,0,.007);
    const height=Math.sign(Math.sin(angle))*Math.sqrt(4*u*(1-u))*depth*bevel;
    return [x-rest.x,y+height-rest.y,z-rest.z];
  },sides);
  mesh(track,name,mapFoilPaint(skin,material,rest.x,rest.z),material);
  for(const span of [.27,.73]){
    const x=THREE.MathUtils.lerp(stations[0][0],stations.at(-1)[0],span);
    const station=foilStation(stations,x);
    const seam=hingePoint(station).sub(rest);
    const chord=(station[3]-station[2])*slatChord;
    const guide=new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(seam.x,seam.y-.06*chord,seam.z-.12*chord),
      new THREE.Vector3(seam.x,seam.y-.05*chord,seam.z+.19*chord),
      new THREE.Vector3(seam.x,seam.y+.07*chord,seam.z+.51*chord)
    );
    mesh(track,name+' curved guide',new THREE.TubeGeometry(guide,8,chord*.026,8),guideMaterial);
  }
  const [,,leading,trailing]=stations[0];
  const depth=(trailing-leading)*slatChord;
  // A center below and aft of the rear lip gives the short curved-track motion.
  const radius=new THREE.Vector3(0,depth*MAX8_SLAT_TUNING.trackCenterBelow,-depth*MAX8_SLAT_TUNING.trackCenterAft);
  const rootBlend=blendSpan?{
    skin,stride:sides+1,deployment:0,
    original:skin.attributes.position.clone(),
    weights:stations.map(([x])=>1-THREE.MathUtils.smoothstep(x,rest.x,rest.x+blendSpan)),
  }:null;
  return {track,rest,axis,radius,rootBlend};
}

function addKruegerFlap(parent,name,stations,material){
  const hingePoint=([x,y,leading,trailing,depth])=>new THREE.Vector3(
    x,y-depth*.60,THREE.MathUtils.lerp(leading,trailing,.10));
  const rest=hingePoint(stations[0]),axis=hingePoint(stations.at(-1)).sub(rest).normalize();
  const hinge=new THREE.Group();
  hinge.name=name+' hinge';
  hinge.position.copy(rest);
  hinge.visible=false;
  parent.add(hinge);
  const skin=loft(stations,([x,y,leading,trailing,depth],angle)=>{
    const chord=.10+.08*(1-Math.cos(angle))*.5;
    const z=THREE.MathUtils.lerp(leading,trailing,chord);
    const height=y-depth*Math.sqrt(4*chord*(1-chord))+.018*Math.sin(angle);
    return [x-rest.x,height-rest.y,z-rest.z];
  });
  mesh(hinge,name,mapFoilPaint(skin,material,rest.x,rest.z),material);
  return {hinge,axis};
}

function addSpoiler(parent,name,wingSkin,material,{start,end,front,back},hardware){
  // Use the modeled wing surface so the closed panel follows its camber and dihedral.
  const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  const height=(x,z)=>{
    ray.ray.origin.set(x,3,z);
    return ray.intersectObject(wingSkin,false)[0].point.y;
  };
  const samples=Array.from({length:7},(_,i)=>THREE.MathUtils.lerp(start,end,i/6));
  const pivot=new THREE.Vector3(start,height(start,front(start)),front(start));
  const tip=new THREE.Vector3(end,height(end,front(end)),front(end));
  const hinge=new THREE.Group();
  hinge.name=name+' hinge';
  hinge.position.copy(pivot);
  hinge.userData.hingeAxis=tip.sub(pivot).normalize();
  parent.add(hinge);
  const skin=loft(samples,(x,angle)=>{
    const z=THREE.MathUtils.lerp(front(x),back(x),(1-Math.cos(angle))*.5);
    const y=height(x,z)+.008+.022*Math.sin(angle);
    return [x-pivot.x,y-pivot.y,z-pivot.z];
  },20);
  mesh(hinge,name,mapFoilPaint(skin,material,pivot.x,pivot.z),material);

  const mechanism=new THREE.Group();
  mechanism.name=name+' mechanism';
  mechanism.visible=false;
  parent.add(mechanism);
  const bayStations=samples.map((_,i)=>THREE.MathUtils.lerp(start+.035,end-.035,i/6));
  const bay=loft(bayStations,(x,angle)=>{
    const chord=.055+.88*(1-Math.cos(angle))*.5;
    const z=THREE.MathUtils.lerp(front(x),back(x),chord);
    return [x,height(x,z)+.005+.003*Math.sin(angle),z];
  },20);
  mesh(mechanism,name+' dark bay',bay,hardware.dark).castShadow=false;
  const point=(span,chord,offset)=>{
    const x=THREE.MathUtils.lerp(start,end,span),z=THREE.MathUtils.lerp(front(x),back(x),chord);
    return new THREE.Vector3(x,height(x,z)+offset,z);
  };
  for(const span of [.23,.77]){
    mesh(mechanism,name+' hinge mount',hardware.mount,hardware.steel,point(span,.13,.017).toArray());
  }
  const base=point(.5,.72,.021),lug=point(.5,.47,-.007).sub(pivot);
  const barrel=mesh(mechanism,name+' hydraulic cylinder',hardware.barrel,hardware.dark);
  const piston=mesh(mechanism,name+' hydraulic piston',hardware.piston,hardware.steel);
  return {hinge,mechanism,base,lug,barrel,piston};
}

const fairingSeam=-.16;
function fairingShell(stations,origin=0,scale=1){
  return loft(stations,(z,angle)=>{
    const radius=scale*Math.sqrt(Math.max(0,1-(z/1.66)**2));
    return [.21*radius*Math.cos(angle),.27*radius*Math.sin(angle),z-origin];
  },24);
}

export function makeMax8Aircraft(){
  const group=new THREE.Group();group.name='Boeing 737 MAX 8';group.userData.livery='max8';
  addCockpitRearWall(group);
  const finish=(color,metalness=.12,roughness=.42)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
  const silver=finish(0xc7d0d3,.48,.38),white=finish(0xeff2f1),dark=finish(0x1c252d,.16,.65);
  const nacellePaint=addAirframeWeathering(white.clone(),[
    [[1.35,-.42,1.05],[.69,.46,.67],.25],
  ]);
  const spoilerOutlines=trailingPanels.flatMap(({spoilers})=>spoilers.map(({start,end,front,back})=>[
    [start,front(start)],[end,front(end)],[end,back(end)],[start,back(start)],[start,front(start)],
  ]));
  // Spanwise seams distinguish the fore, mid, and aft sections on the same moving flap.
  const flapSeams=trailingPanels.filter(({name})=>name!=='aileron').flatMap(({stations,hinge})=>
    flapSections.slice(1).map(({start})=>stations.map(([x,,,trailing])=>[x,THREE.MathUtils.lerp(hinge(x)+controlGap,trailing,start)])));
  const spanSeams=wingPlanform.slice(1,-1).map(([x])=>foilStation(wing,x));
  const wingPaint=foilPaint(silver,wing,{panelOutlines:spoilerOutlines,sectionSeams:flapSeams,spanSeams}),tailPaint=foilPaint(silver,tail);
  const finFinish=finish(0xffffff,.18,.38),steel=finish(0x8c9aa3,.68,.3);
  const wingletFinish=finish(underbellyBlue,.14,.38);
  const spoilerHardware={dark,steel,
    mount:new THREE.BoxGeometry(.11,.055,.12),
    barrel:new THREE.CylinderGeometry(.038,.038,1,10),
    piston:new THREE.CylinderGeometry(.018,.018,1,10)};
  finFinish.map=finPaint();
  finFinish.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float finSide; varying float maxFinSide;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nmaxFinSide=finSide;');
    shader.fragmentShader='varying float maxFinSide;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
      diffuseColor*=texture2D(map,vMapUv+vec2(.5*step(0.,maxFinSide),0.));
      #endif
    `);
  };
  const rubber=finish(0x1b2025,0,.89);
  const shell=finish(0xffffff,.14,.32),cabinView={value:0};
  const windowCutoff=.65;
  shell.alphaTest=windowCutoff;
  shell.userData.cabinView=cabinView;
  shell.onBeforeCompile=shader=>{
    shader.uniforms.maxCabinView=cabinView;
    shader.fragmentShader='uniform float maxCabinView;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      if(maxCabinView>.5)diffuseColor.rgb=vec3(.14,.17,.19);
    `);
  };
  addAirframeWeathering(shell,[
    [[1.76,.12,-14.76],[.57,.15,.70],.15],
    [[1.64,.12,12.15],[.60,.15,.75],.16],
    [[.85,-1.57,1.82],[.75,.53,2.75],.17],
  ]);
  group.userData.cockpitShell=shell;group.userData.cockpitGlass=[];
  const skin=loft(body,([z,width,height,center],angle)=>[width*Math.cos(angle),center+height*Math.sin(angle),z],80);
  const uv=skin.attributes.uv;
  body.forEach(([z],station)=>{for(let j=0;j<=80;j++)uv.setX(station*81+j,(z+halfLength)/MAX8.length);});
  const fuselage=mesh(group,'Tapered fuselage',skin,shell);
  shell.map=bodyPaint(fuselage);
  const bellyBlade=new THREE.Shape();
  bellyBlade.moveTo(-.30,.035);
  bellyBlade.lineTo(.12,.035);
  bellyBlade.lineTo(.25,-.39);
  bellyBlade.quadraticCurveTo(.26,-.43,.21,-.42);
  bellyBlade.lineTo(.15,-.41);
  bellyBlade.quadraticCurveTo(.12,-.40,.09,-.36);
  bellyBlade.closePath();
  const bladeGeometry=new THREE.ExtrudeGeometry(bellyBlade,{depth:.028,bevelEnabled:false});
  bladeGeometry.rotateY(-Math.PI/2).translate(.014,0,0);
  mesh(group,'Forward belly blade',bladeGeometry,silver,[0,-1.95,-11.24]);
  const dorsalBladeGeometry=bladeGeometry.clone().rotateZ(Math.PI);
  const forwardDorsalBlade=mesh(group,'Forward dorsal blade',dorsalBladeGeometry,white,[0,2.09,-3.52]);
  forwardDorsalBlade.scale.set(1,.82,.86);
  const aftDorsalBlade=mesh(group,'Aft dorsal blade',dorsalBladeGeometry,white,[0,2.09,4.97]);
  aftDorsalBlade.scale.set(1,.58,.74);
  if(shell.map){
    const glass=makeAirlinerWindowGlass({map:shell.map});
    glass.onBeforeCompile=shader=>{
      shader.uniforms.maxCabinView=cabinView;
      shader.uniforms.maxWindowCutoff={value:windowCutoff};
      // Separate the flight deck panes from the passenger row using the fuselage's longitudinal UV.
      shader.uniforms.maxCockpitWindowEnd={value:(halfLength-15.5)/MAX8.length};
      shader.fragmentShader='uniform float maxCabinView; uniform float maxWindowCutoff; uniform float maxCockpitWindowEnd;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          if(texture2D(map,vMapUv).a>=maxWindowCutoff)discard;
          bool darkCockpit=maxCabinView<=.5 && vMapUv.x<maxCockpitWindowEnd;
          if(maxCabinView>.5)diffuseColor.a*=.32;
          if(darkCockpit)diffuseColor.a=.65;
        `)
        .replace('#include <opaque_fragment>',`
          ${airlinerWindowRim}
          if(darkCockpit)outgoingLight*=.18;
          outgoingLight+=rim*(darkCockpit?vec3(.12,.18,.22):vec3(.21,.32,.39));
          diffuseColor.a=mix(diffuseColor.a,darkCockpit?.93:maxCabinView>.5?.29:.78,rim);
          #include <opaque_fragment>
        `);
    };
    // The glass shares the shell UVs and draws only where its paint mask has an aperture.
    const windows=mesh(group,'737 cockpit and cabin glazing',skin,glass);
    windows.castShadow=false;
    windows.receiveShadow=false;
    const seats=new THREE.InstancedMesh(new THREE.BoxGeometry(.35,1.15,.10),finish(0x394e62,0,.84),23*6);
    seats.name='737 passenger seat backs';
    const seatMatrix=new THREE.Matrix4();
    let index=0;
    for(let row=0;row<23;row++){
      for(const x of [-1.24,-.84,-.44,.44,.84,1.24]){
        seats.setMatrixAt(index++,seatMatrix.makeTranslation(x,.02,-12.95+row*1.12));
      }
    }
    group.add(seats);
    mesh(group,'737 cabin floor',new THREE.BoxGeometry(3.15,.10,26.6),finish(0x626c73,0,.8),[0,-.57,-.55]).castShadow=false;
  }
  mesh(group,'Flight deck glareshield',new THREE.BoxGeometry(1.68,.13,.30),dark,[0,.68,-17.55]);
  mesh(group,'Flight deck floor',new THREE.BoxGeometry(2.25,.14,2.25),dark,[0,-.84,-15.72]);

  const stabilizer=new THREE.Group();
  stabilizer.name='Trimmable horizontal stabilizer';
  stabilizer.position.set(0,1.05,16.16);
  group.add(stabilizer);
  const flaps=[],ailerons=[],elevators=[],slats=[],kruegerFlaps=[],spoilers=[],fans=[],wheels=[],gearLegs=[],fairingLinks=[],flapSlots=[];
  const wingGroups=[],wingMounts=[];
  const forwardFairing=fairingShell([-1.66,-1.61,-1.47,-1.2,-.88,-.54,fairingSeam]);
  const aftFairing=fairingShell([fairingSeam,.20,.52,.83,1.12,1.37,1.56,1.66],fairingSeam);
  const fairingSleeve=loft([-.5,-.37,.37,.5],(z,angle)=>[.12*Math.cos(angle),.15*Math.sin(angle),z],24);
  const sleeveAxis=new THREE.Vector3(0,0,1),sleeveDirection=new THREE.Vector3();
  const rotatedFlapPivot=new THREE.Vector3();
  const slatInverse=new THREE.Quaternion(),slatOffset=new THREE.Vector3(),slatVertex=new THREE.Vector3(),slatSeatedVertex=new THREE.Vector3();
  const actuatorAxis=new THREE.Vector3(0,1,0),actuatorDirection=new THREE.Vector3();
  const flapLink=new THREE.CylinderGeometry(.027,.027,1,10);
  const exhaustPoint=([z,radius],angle)=>[radius*Math.cos(angle),radius*Math.sin(angle),z];
  const exhaustNozzle=loft([[.91,.86],[1.64,.735]],exhaustPoint,72);
  const exhaustCollar=loft([
    [1.64,.735],[1.67,.746],[1.95,.674],[2.01,.646],[2.01,.595],[1.92,.57]
  ],exhaustPoint,72);
  const exhaustCone=loft([
    [1.90,.581],[1.97,.565],[3.10,.067],[3.15,.061],[3.17,.044],[3.17,0]
  ],exhaustPoint,72);
  const exhaustConeFinish=finish(0x71645b,.66,.47);
  const exhaustFinish=addAirframeWeathering(steel.clone(),[
    [[0,0,1.58],[1.1,1.1,.52],.49],
  ]);
  const fanBlurUpdates=[];
  // Longitudinal station, half-width, underside, and crown of the nacelle-to-wing fairing.
  const pylonSkin=loft([
    [-6.06,0,-.43,-.43],[-5.98,.16,-.59,-.39],[-5.83,.26,-.81,-.34],
    [-5.58,.32,-1.10,-.29],[-5.16,.36,-1.40,-.25],[-4.55,.36,-1.51,-.27],
    [-4.13,.34,-1.34,-.35],[-3.81,.28,-1.10,-.45],[-3.56,.17,-.89,-.56],
    [-3.39,0,-.68,-.68]
  ],([z,width,bottom,top],angle)=>[
    width*Math.cos(angle),THREE.MathUtils.lerp(bottom,top,(1+Math.sin(angle))/2),z
  ]);
  for(const side of [-1,1]){
    const name=side<0?'Left':'Right',mirror=new THREE.Group();
    const wingSide=side<0?'left':'right';
    mirror.scale.x=side;group.add(mirror);
    wingGroups.push(mirror);
    const slatSpans=[[outboardFlapStart,8.66],[8.685,flapTip],[12.13,14.40],[14.425,wing.at(-1)[0]]];
    slatSpans.forEach(([start,end],i)=>{
      const blendSpan=i===0?pylonSlatBlendSpan:0;
      const stations=foilSection(wing,start,end);
      if(blendSpan){
        for(let step=1;step<=12;step++)stations.push(foilStation(wing,start+blendSpan*step/12));
        stations.sort((a,b)=>a[0]-b[0]);
      }
      slats.push({...addSlat(mirror,name+' slat '+(i+1),stations,wingPaint,steel,blendSpan),wingSide});
    });
    kruegerFlaps.push({...addKruegerFlap(mirror,name+' Krueger flap',foilSection(wing,2.0,2.80),wingPaint),wingSide});
    let span=wing[0][0];
    for(const panel of trailingPanels){
      const {name:label,start,end,stations,hinge,fairings,spoilers:panelSpoilers}=panel;
      const noseCut=start>=slatSpans[0][0]?slatChord:0;
      const isFlap=label!=='aileron';
      const skinName=name+' wing ahead of '+label;
      const wingSkin=isFlap?flapWingSkin(mirror,skinName,stations,wingPaint,hinge,noseCut)
        :foil(mirror,skinName,stations,wingPaint,{hinge,noseCut});
      if(start>span){
        const fixedStations=foilSection(wing,span,start);
        // Leave a short fixed closeout and a visible notch behind it between the flap assemblies.
        const closeout=start===outboardFlapStart
          ?{hinge:x=>foilStation(fixedStations,x)[3]-.30,hingeBevel:trailingEdgeBevel.fixed}:{};
        foil(mirror,name+' fixed wing inboard of '+label,fixedStations,wingPaint,closeout);
      }
      for(const panel of panelSpoilers){
        const spoiler=addSpoiler(mirror,name+' '+panel.kind+' spoiler',wingSkin,wingPaint,panel,spoilerHardware);
        spoilers.push({...spoiler,side,kind:panel.kind});
      }
      const flapStart=start===outboardFlapStart?start+flapJoinClearance:start;
      const flapEnd=end===inboardFlapEnd?end-flapJoinClearance:end;
      const surface=isFlap?segmentedFlap(mirror,name+' '+label,foilSection(wing,flapStart,flapEnd),wingPaint,hinge)
        :control(mirror,name+' '+label,stations,wingPaint,hinge);
      if(isFlap){
        surface.userData.wingSide=wingSide;
        flaps.push(surface);
        const slot=new THREE.Group();
        slot.name=name+' '+label+' slot';
        slot.visible=false;
        mirror.add(slot);
        const liner=loft(stations,([x,y,,,depth],angle)=>[
          x,y-depth*.10+depth*.34*Math.sin(angle),hinge(x)-.055+.11*Math.cos(angle),
        ],16);
        mesh(slot,name+' flap slot liner',liner,dark);
        const links=fairings.map(([x])=>{
          const [,y]=foilStation(stations,x);
          const anchor=new THREE.Vector3(x,y-.075,hinge(x)-.15);
          const end=new THREE.Vector3(x,y-.060,hinge(x)+.16).sub(surface.position);
          const link=mesh(slot,name+' flap track link',flapLink,steel);
          return {anchor,end,link};
        });
        flapSlots.push({flap:surface,slot,links});
      }else{
        surface.userData.side=side;ailerons.push(surface);
      }
      const aftPanel=surface.children.at(-1);
      for(const [x,y] of fairings){
        const trailingEdge=foilStation(stations,x)[3];
        const fairingTip=trailingEdge+.43;
        const seam=THREE.MathUtils.lerp(hinge(x),trailingEdge-.09,.18);
        mesh(mirror,name+' forward flap-track fairing',forwardFairing,silver,[x,y,seam-fairingSeam]);
        const fixedEnd=new THREE.Vector3(x,y,seam);
        // The aft cover follows the flap's swept hinge and track as one rigid assembly.
        const mount=fixedEnd.clone().sub(surface.position);
        const cover=mesh(surface,name+' aft flap-track fairing',aftFairing,silver,mount.toArray());
        cover.scale.z=(fairingTip-seam)/(1.66-fairingSeam);
        const sleeve=mesh(mirror,name+' flap-track fairing sleeve',fairingSleeve,silver,fixedEnd.toArray());
        fairingLinks.push({flap:surface,aftPanel,cover,sleeve,fixedEnd,mount});
      }
      span=end;
    }
    foil(mirror,name+' fixed wingtip',foilSection(wing,span,wing.at(-1)[0]),wingPaint,{noseCut:slatChord});
    addMax8SplitWinglets(mirror,white,wingletFinish,name+' ');
    const tailSide=new THREE.Group();
    tailSide.scale.x=side;
    tailSide.position.copy(stabilizer.position).negate();
    stabilizer.add(tailSide);
    foil(tailSide,name+' horizontal stabilizer',elevatorBay,tailPaint,{hinge:elevatorHinge,hingeBevel:trailingEdgeBevel.fixed});
    foil(tailSide,name+' stabilizer root',tail.slice(0,2),tailPaint);
    foil(tailSide,name+' fixed stabilizer tip',tail.slice(-2),tailPaint);
    elevators.push(control(tailSide,name+' elevator',elevatorStations,tailPaint,elevatorHinge,trailingEdgeBevel.elevator));
    wingMounts.push(mesh(group,'Wingtip light',new THREE.SphereGeometry(.097,12,8),white,[side*MAX8_WINGTIP_LIGHT[0],...MAX8_WINGTIP_LIGHT.slice(1)]));

    const engine=new THREE.Group();engine.position.set(side*enginePylonX,-1.90,-5.56);group.add(engine);
    wingMounts.push(engine);
    const nacelle=[
      [-1.59,1.20,1.17],[-1.49,1.40,1.35],[-1.17,1.52,1.46],[-.47,1.56,1.48],
      [.45,1.51,1.42],[1.10,1.35,1.28],[1.49,1.18,1.13]
    ];
    const nacellePoint=([z,rx,ry],a)=>{
      const serration=z===1.49?.15*Math.cos(a*12):0;
      return [rx*Math.cos(a),ry*Math.sin(a),z+serration];
    };
    const cowling=mesh(engine,name+' LEAP-1B nacelle',loft(nacelle,nacellePoint,72),nacellePaint);
    mesh(engine,name+' inlet lip',loft([
      [-1.31,1.11,1.10],[-1.52,1.13,1.12],[-1.60,1.20,1.17],[-1.56,1.34,1.29],[-1.49,1.40,1.35]
    ],([z,rx,ry],a)=>[rx*Math.cos(a),ry*Math.sin(a),z]),steel).material.side=THREE.DoubleSide;
    const intake=new THREE.CircleGeometry(1.16,48);intake.rotateY(Math.PI);
    mesh(engine,name+' dark fan duct',intake,dark,[0,0,-1.28]);
    const fan=new THREE.Group();fan.position.z=-1.34;engine.add(fan);fans.push(fan);
    const blade=new THREE.BoxGeometry(.13,.52,.035);
    for(let i=0;i<18;i++){
      const angle=i/18*tau;
      mesh(fan,name+' turbofan blade',blade,steel,[Math.sin(angle)*.70,Math.cos(angle)*.70,0]).rotation.z=-angle+.31;
    }
    fanBlurUpdates.push(addRotorBlur(fan,fan.children.slice(),{
      radius:1.03,from:15,to:54,z:-.023,name:'Turbofan motion blur',sweepColor:'119,133,141',
    }));
    mesh(fan,name+' fan spinner',new THREE.SphereGeometry(.235,20,14),dark,[0,0,-.06]).scale.z=1.38;
    mesh(engine,name+' exhaust nozzle',exhaustNozzle,exhaustFinish);
    mesh(engine,name+' exhaust collar',exhaustCollar,silver);
    mesh(engine,name+' exhaust plug',exhaustCone,exhaustConeFinish);
    // Close the bypass annulus behind the chevrons without flattening the exit silhouette.
    const [exitZ,exitWidth,exitHeight]=nacelle.at(-2);
    const bypassExit=new THREE.RingGeometry(.77,exitWidth,72);
    bypassExit.scale(1,exitHeight/exitWidth,1);
    mesh(engine,name+' recessed bypass exit',bypassExit,dark,[0,0,exitZ]);
    const exitLiner=nacelle.slice(-2).reverse().map(([z,rx,ry])=>[z,rx-.025,ry-.025]);
    mesh(engine,name+' inner exhaust liner',loft(exitLiner,nacellePoint,72),dark);
    mesh(engine,name+' exhaust rim',loft([nacelle.at(-1),exitLiner[0]],nacellePoint,72),dark);
    const pylon=mesh(group,name+' engine pylon',pylonSkin,silver,[side*enginePylonX,0,0]);
    wingMounts.push(pylon);
    for(const face of [-1,1]){
      addPanelFasteners(pylon,'Engine pylon access fasteners',
        [-5.62,-5.37,-5.12,-4.87,-4.62,-4.37].map(z=>[0,-.71,z]),[face,0,0],.026);
      addPanelFasteners(cowling,'Fan cowl access fasteners',
        [-.98,-.74,-.50,-.26,-.02,.22].map(z=>[0,-.54,z]),[face,0,0],.023);
    }
  }
  const rudder=new THREE.Group();
  const rudderHinge=y=>finTrailing(y)-THREE.MathUtils.lerp(.98,.63,finHeightFraction(y));
  const rudderHingeSlope=(rudderHinge(finTipY)-rudderHinge(finRootY))/(finTipY-finRootY);
  // The balance horn steps forward beneath the fixed tip cap.
  const capBase=finTipY-.19,rudderTop=capBase-.026;
  const rudderSeam=y=>rudderHinge(y)-.22*THREE.MathUtils.smoothstep(y,finTipY-.66,finTipY-.36);
  const notchStations=[finTipY-.66,finTipY-.58,finTipY-.49,finTipY-.41,finTipY-.36,rudderTop];
  const finStations=[...fin.slice(0,-1),...[...notchStations,capBase,capBase+.024].map(y=>foilStation(fin,y)),fin.at(-1)];
  const rudderStations=finStations.slice(0,-3);
  function finPanel(stations,getEdges){
    const sides=64;
    const skin=loft(stations,(station,angle)=>{
      const [y,leading,trailing,depth]=station,[start,end]=getEdges(station);
      const z=THREE.MathUtils.lerp(start,end,(1-Math.cos(angle))/2);
      const chord=(z-leading)/(trailing-leading);
      const bevel=THREE.MathUtils.smoothstep(Math.min(z-start,end-z),0,.069);
      const thickness=depth*Math.sqrt(Math.max(0,4*chord*(1-chord)))*bevel;
      return [-Math.sign(Math.sin(angle))*thickness,y,z];
    },sides);
    const top=skin.attributes.position.count-sides-1;
    const indices=Array.from(skin.index.array);
    for(let i=1;i<sides-1;i++)indices.push(top,top+i,top+i+1);
    skin.setIndex(indices);
    skin.computeVertexNormals();
    return mapFinPaint(skin);
  }
  const finSkin=finPanel(finStations,([y,leading,trailing])=>[
    leading,THREE.MathUtils.lerp(rudderSeam(y)-.016,trailing,THREE.MathUtils.smoothstep(y,capBase,capBase+.024)),
  ]);
  mesh(group,'Swept patterned vertical stabilizer',finSkin,finFinish);
  const rudderOrigin=new THREE.Vector3(0,fin[0][0],rudderHinge(fin[0][0]));
  rudder.name='Full-height rudder hinge';
  rudder.position.copy(rudderOrigin);group.add(rudder);
  const rudderSkin=finPanel(rudderStations,([y,,trailing])=>[rudderSeam(y)+.016,trailing]);
  rudderSkin.translate(-rudderOrigin.x,-rudderOrigin.y,-rudderOrigin.z);
  mesh(rudder,'Rudder',rudderSkin,finFinish);

  for(const gear of MAX8_GEAR){
    const {name,x,z,pivotY,radius,width,track}=gear;
    const leg=new THREE.Group();leg.name=name+' landing gear';leg.position.set(x,pivotY,z);group.add(leg);
    const axleHeight=radius-MAX8.groundClearance-pivotY;
    mesh(leg,name+' oleo',new THREE.CylinderGeometry(.11,.14,-axleHeight,16),steel,[0,axleHeight/2,0]);
    for(const side of [-1,1]){
      const tire=new THREE.CylinderGeometry(radius,radius,width,32);tire.rotateZ(Math.PI/2);
      const wheel=mesh(leg,name+' tire',tire,rubber,[side*track/2,axleHeight,0]);
      const rim=new THREE.CylinderGeometry(radius*.56,radius*.56,width+.03,24);rim.rotateZ(Math.PI/2);
      mesh(wheel,name+' wheel hub',rim,silver);wheels.push({wheel,radius});
    }
    gearLegs.push({leg,gear});
  }

  const aircraft={group,flaps,ailerons,elevators,stabilizer,rudder,rudderAxis:new THREE.Vector3(0,1,rudderHingeSlope).normalize(),
    wheels,propellers:[],bodyPoint:point=>point.slice(),gearPosition:0,
    pilotEye:[-.33,.96,-17.10],cockpitEye:[-.33,.96,-17.10],cockpitPitch:.07,cockpitFov:71,
    dashboardPose:{position:[0,.025,-16.54],scale:[1.37,.84,.83]},
    cameraSpan:MAX8.span,chaseTargetHeight:-1.55,chaseTargetZ:1.0,chaseFrameRadius:17
  };
  addAircraftLights(aircraft,{tailLights:false,rearStrobeZ:19.16,
    wingStrobeMounts:[-1,1].map(side=>[side*MAX8_WINGTIP_STROBE[0],...MAX8_WINGTIP_STROBE.slice(1)])});
  const wingStrobes=aircraft.strobes.slice(0,2).map(({lens})=>lens);
  addMax8WingFlex(aircraft,wingGroups,[...wingMounts,...wingStrobes],halfSpan);
  const landingLightX=2.46;
  const landingLightZ=foilStation(wing,landingLightX)[2]+.043;
  addLandingLights(aircraft,'MAX 8 landing light beams',[-1,1].map(side=>({
    name:(side<0?'Left':'Right')+' wing-root landing light',point:[side*landingLightX,-1.10,landingLightZ],
    facing:new THREE.Vector3(0,-.15,-1).normalize(),radius:.16,down:13,yaw:side*4,power:11700
  })));
  let gearTarget=0;
  aircraft.gearControl=(onGround,height,verticalSpeed,airborneTime,kias)=>({
    direction:gearTarget===0?'up':'down',enabled:!onGround&&kias<=MAX8.gearLimitKias
  });
  aircraft.toggleGear=(...conditions)=>{
    if(aircraft.gearControl(...conditions).enabled)gearTarget=1-gearTarget;
  };
  aircraft.updateGear=(dt,onGround)=>{
    if(onGround)gearTarget=0;
    aircraft.gearPosition=onGround?0:THREE.MathUtils.damp(aircraft.gearPosition,gearTarget,1.55,dt);
    if(Math.abs(aircraft.gearPosition-gearTarget)<.004)aircraft.gearPosition=gearTarget;
    for(const {leg,gear} of gearLegs){
      const position=aircraft.gearPosition;
      if(gear.x===0)leg.rotation.x=-position*Math.PI/2;
      else leg.rotation.z=-gear.fold*position;
      leg.visible=position<.985;
    }
  };
  aircraft.updateEngine=(throttle,speed,dt)=>{
    const rate=8+45*throttle;
    for(const fan of fans)fan.rotation.z=(fan.rotation.z+rate*dt)%tau;
    for(const update of fanBlurUpdates)update(rate);
  };
  aircraft.updateSpoilers=state=>{
    const braking=state.speedbrakeTarget||state.speedbrake>.005;
    for(const {hinge,mechanism,base,lug,barrel,piston,side,kind} of spoilers){
      const roll=kind==='flight'&&!state.onGround?Math.max(0,side*-state.aileron/MAX8.aileronLimit-.35):0;
      const angle=braking?state.speedbrake*.76:roll*.52;
      hinge.setRotationFromAxisAngle(hinge.userData.hingeAxis,-angle);
      mechanism.visible=angle>.035;
      if(mechanism.visible){
        actuatorDirection.copy(lug).applyQuaternion(hinge.quaternion).add(hinge.position).sub(base);
        const length=actuatorDirection.length();
        const barrelLength=Math.min(.22,length*.76);
        actuatorDirection.multiplyScalar(1/length);
        barrel.position.copy(base).addScaledVector(actuatorDirection,barrelLength*.5);
        barrel.quaternion.setFromUnitVectors(actuatorAxis,actuatorDirection);
        barrel.scale.y=barrelLength;
        piston.position.copy(base).addScaledVector(actuatorDirection,(length+barrelLength-.025)*.5);
        piston.quaternion.copy(barrel.quaternion);
        piston.scale.y=length-barrelLength+.025;
      }
    }
  };
  aircraft.updateFlapTracks=(angle,actual)=>{
    const fallback=THREE.MathUtils.clamp(angle/(40*Math.PI/180),0,1);
    const extensionFor=flap=>actual?actual[flap.userData.wingSide].trailingEdge/40:fallback;
    for(const flap of flaps){
      const extension=extensionFor(flap);
      // Slide aft early while keeping the exposed fore flap beneath the fixed lip.
      const progress=Math.pow(extension,.72);
      const lift=.20*extension*(1-extension);
      const rest=flap.userData.trackOrigin;
      if(actual)flap.setRotationFromAxisAngle(flap.userData.hingeAxis,extension*40*Math.PI/180);
      const drop=.09*progress+.06*extension**2;
      flap.position.set(rest.x,rest.y+lift-drop,rest.z+.50*progress);
      for(const panel of flap.children){
        const travel=panel.userData.flapTravel;
        if(!travel)continue;
        const {leadingEdge,axis,pitch,aft,down}=travel;
        // Rotate each section about its own leading edge as the aft sections fan down.
        panel.quaternion.setFromAxisAngle(axis,pitch*extension);
        rotatedFlapPivot.copy(leadingEdge).applyQuaternion(panel.quaternion);
        panel.position.copy(leadingEdge).sub(rotatedFlapPivot);
        panel.position.y-=down*extension;
        panel.position.z+=aft*extension;
      }
    }
    for(const {flap,slot,links} of flapSlots){
      slot.visible=extensionFor(flap)>.017;
      if(slot.visible){
        for(const {anchor,end,link} of links){
          actuatorDirection.copy(end).applyQuaternion(flap.quaternion).add(flap.position).sub(anchor);
          const length=actuatorDirection.length();
          link.position.copy(anchor).addScaledVector(actuatorDirection,.5);
          link.quaternion.setFromUnitVectors(actuatorAxis,actuatorDirection.multiplyScalar(1/length));
          link.scale.y=length;
        }
      }
    }
    for(const {flap,aftPanel,cover,sleeve,fixedEnd,mount} of fairingLinks){
      cover.quaternion.copy(aftPanel.quaternion);
      cover.position.copy(mount).applyQuaternion(aftPanel.quaternion).add(aftPanel.position);
      sleeveDirection.copy(cover.position).applyQuaternion(flap.quaternion).add(flap.position).sub(fixedEnd);
      const gap=sleeveDirection.length();
      sleeve.position.copy(fixedEnd).addScaledVector(sleeveDirection,.5);
      sleeve.quaternion.setFromUnitVectors(sleeveAxis,gap>1e-6?sleeveDirection.multiplyScalar(1/gap):sleeveAxis);
      sleeve.scale.z=gap+.32;
    }
    for(const {track,rest,axis,radius,rootBlend,wingSide} of slats){
      const deployment=actual?.[wingSide].slatDeployment??Math.pow(fallback,.64);
      const slatAngle=MAX8_SLAT_TUNING.pitchDegrees*deployment*Math.PI/180;
      track.setRotationFromAxisAngle(axis,-slatAngle);
      track.position.copy(radius).applyQuaternion(track.quaternion).sub(radius).add(rest);
      if(rootBlend&&rootBlend.deployment!==deployment){
        // Keep the inboard tip seated where the slat meets the fixed leading edge by the pylon.
        rootBlend.deployment=deployment;
        const {skin,stride,original,weights}=rootBlend;
        const position=skin.attributes.position;
        slatInverse.copy(track.quaternion).invert();
        slatOffset.copy(rest).sub(track.position);
        for(let row=0;row<weights.length&&weights[row]>0;row++){
          for(let j=0;j<stride;j++){
            const i=row*stride+j;
            slatVertex.fromBufferAttribute(original,i);
            slatSeatedVertex.copy(slatVertex).add(slatOffset).applyQuaternion(slatInverse);
            slatVertex.lerp(slatSeatedVertex,weights[row]);
            position.setXYZ(i,slatVertex.x,slatVertex.y,slatVertex.z);
          }
        }
        position.needsUpdate=true;
        smoothLoftNormals(skin,stride);
      }
    }
    for(const {hinge,axis,wingSide} of kruegerFlaps){
      const angle=actual?.[wingSide].krueger??0;
      hinge.visible=angle>.5;
      hinge.setRotationFromAxisAngle(axis,angle*Math.PI/180);
    }
  };
  aircraft.updateStabilizer=trim=>{
    stabilizer.rotation.x=-trim*.68;
  };
  return aircraft;
}
