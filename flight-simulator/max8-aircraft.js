import * as THREE from './vendor/three.module.js';
import {addMax8WingFlex} from './max8-wing-flex.js';
import {MAX8_SLAT_TUNING} from './max8-flaps.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addLandingLights} from './landing-lights.js';
import {MAX8,MAX8_GEAR} from './max8-flight.js';
import {MAX8_COCKPIT_REAR_TEXTURE} from './assets/max8-cockpit-rear.js';

const halfLength=MAX8.length/2,halfSpan=MAX8.span/2,tau=2*Math.PI;
const cockpitRearStation=[-15.55,1.82,1.94,.04];
const underbellyBlue='#123148';
// Longitudinal station, half-width, vertical radius, and center height.
const body=[
  [-halfLength,0,0,-.46],[-19.58,.37,.24,-.44],[-19.15,.78,.54,-.37],
  [-18.6,1.09,.82,-.27],[-18.05,1.31,1.15,-.16],[-17.40,1.54,1.48,-.05],
  [-16.60,1.72,1.77,.02],cockpitRearStation,[-14.30,1.88,2.01,.06],
  [-12,1.88,2.02,.07],[-8,1.88,2.02,.07],[-2,1.88,2.02,.07],
  [6,1.88,2.02,.07],[10.6,1.87,1.99,.1],[13,1.76,1.73,.28],
  [15.2,1.44,1.34,.55],[17.1,.99,.86,.78],[18.4,.57,.48,1.02],
  [19.30,.27,.27,1.18],[halfLength,.06,.08,1.24]
];
// Project the front and corner panes from the front elevation (x, y).
// Project the outer panes from the side (z, y) to match their aft sweep.
const windshield=[
  {outline:[[.055,.81],[.66,.81],[.66,1.11],[.055,1.11]]},
  {outline:[[.715,.81],[1.10,.745],[1.068,1.095],[.715,1.11]]},
  {fromSide:true,outline:[[-17.63,.752],[-16.73,.80],[-16.86,1.092],[-17.16,1.10]]},
];
// Span, height, leading and trailing edges, half-thickness.
const wingPlanform=[
  [1.42,-1.04,-6.7,4.13,.54],[3.10,-.98,-5.8,4.2,.48],[5.32,-.78,-4.18,4.42,.36],
  [7.6,-.56,-2.52,5.06,.27],[10.9,-.18,-.39,6.32,.19],
  [14.9,.27,2.36,7.99,.115],[16.86,.57,3.85,8.75,.074]
];
const slatChord=.10;
const controlGap=.025;
const flapSections=[
  {name:'fore',start:0,end:.22,aft:0,down:0,thickness:.065},
  {name:'mid',start:.22,end:.67,aft:.045,down:.032,thickness:.050},
  {name:'aft',start:.67,end:1,aft:.095,down:.065,thickness:.035},
];
function foilStation(outline,x){
  const index=outline.findIndex(station=>station[0]>=x);
  if(outline[index][0]===x)return outline[index];
  const inner=outline[index-1],outer=outline[index],t=(x-inner[0])/(outer[0]-inner[0]);
  return inner.map((value,column)=>THREE.MathUtils.lerp(value,outer[column],t));
}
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
const trailingEdgeBevel={fixed:.004,flap:.009,elevator:.018};
const finRootY=1.20,finTipY=MAX8.tailHeight-MAX8.groundClearance;
const fin=[
  [finRootY,8.86,.27],[2.11,12.05,.30],[3.30,13.87,.25],
  [5.80,15.89,.19],[finTipY,18.13,.07]
].map(([y,leading,thickness])=>[y,leading,THREE.MathUtils.lerp(18.94,19.25,(y-finRootY)/(finTipY-finRootY)),thickness]);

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
  outline.absellipse(0,center,halfWidth,radius,floorAngle,Math.PI-floorAngle);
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
  geometry.computeVertexNormals();
  // Average both copies of the UV seam before shading the curved skin.
  const normals=geometry.attributes.normal;
  for(let i=0;i<stations.length;i++){
    const start=i*(sides+1),end=start+sides;
    const normal=new THREE.Vector3().fromBufferAttribute(normals,start)
      .add(new THREE.Vector3().fromBufferAttribute(normals,end)).normalize();
    normals.setXYZ(start,normal.x,normal.y,normal.z);
    normals.setXYZ(end,normal.x,normal.y,normal.z);
  }
  return geometry;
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

function bodyPaint(skin){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=4096;canvas.height=1024;
  const ctx=canvas.getContext('2d');
  const at=z=>(z+halfLength)/MAX8.length*canvas.width;
  const y=angle=>angle/tau*canvas.height;
  ctx.fillStyle='#f2f4f3';ctx.fillRect(0,0,canvas.width,canvas.height);
  const belly=z=>-.34+.48*Math.exp(-Math.pow((z+11)/7,2))-.23*Math.exp(-Math.pow((z-3)/6,2))
    +.49*THREE.MathUtils.smoothstep(z,6,18);
  function belt(start,end,low,high,fill){
    for(const wrap of [-tau,0,tau]){
      ctx.beginPath();
      for(let i=0;i<=70;i++){
        const z=THREE.MathUtils.lerp(start,end,i/70);
        ctx.lineTo(at(z),y(low(z)+wrap));
      }
      for(let i=70;i>=0;i--){
        const z=THREE.MathUtils.lerp(start,end,i/70);
        ctx.lineTo(at(z),y(high(z)+wrap));
      }
      ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    }
  }
  belt(-halfLength,halfLength,z=>Math.PI-belly(z),z=>tau+belly(z),underbellyBlue);
  for(let stripe=0;stripe<13;stripe++){
    const aboveBelly=stripe<6;
    const offset=aboveBelly?.35-stripe*.049:-.09-(stripe-6)*.059;
    const start=aboveBelly?-8+stripe*.8:3+(stripe-6)*.53;
    for(const flip of [false,true]){
      const base=z=>flip?Math.PI-belly(z)-offset:belly(z)+offset;
      belt(start,14.8,z=>base(z)-.009,z=>base(z)+.009,aboveBelly?'#b9c4ca':'#1399c2');
    }
  }
  const tailRoot=z=>1.51-1.30*THREE.MathUtils.smoothstep(z,9.7,18.9);
  belt(9.7,halfLength,tailRoot,z=>Math.PI-tailRoot(z),'#0a9dc4');
  const edge=z=>belly(z)+.023;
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

  for(const side of [-1,1]){
    const angle=a=>side===1?a:Math.PI-a;
    for(let z=-13.8;z<13;z+=.59){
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
    for(const [z,w,h] of [[-14.75,.82,.86],[-.9,.67,.5],[.06,.67,.5],[14,.79,.86]]){
      ctx.beginPath();ctx.roundRect(at(z-w/2),y(angle(.28))-h*42,(at(w)-at(0)),h*84,9);ctx.stroke();
      ctx.fillStyle='#607482';ctx.fillRect(at(z)-3,y(angle(.28))-1,10,3);
    }
    const lettering=(z,a,draw)=>{
      ctx.save();ctx.translate(at(z),y((angle(a)+tau)%tau));
      if(side===1)ctx.rotate(Math.PI);
      ctx.textAlign='center';ctx.textBaseline='middle';draw();ctx.restore();
    };
    lettering(-10.5,-.29,()=>{
      ctx.fillStyle='#f3f5f7';ctx.font='italic 900 54px Arial';ctx.fillText('BOEING',21,0);
      ctx.strokeStyle='#f3f5f7';ctx.lineWidth=3;
      ctx.beginPath();ctx.ellipse(-125,-1,15,19,-.7,0,tau);ctx.stroke();
      ctx.beginPath();ctx.moveTo(-151,19);ctx.quadraticCurveTo(-125,-14,-100,-24);ctx.moveTo(-140,10);ctx.lineTo(-98,13);ctx.stroke();
    });
    lettering(-5.5,.46,()=>{
      ctx.fillStyle='#afb6ba';ctx.font='300 78px Arial';ctx.fillText('MAX',22,0);
      ctx.font='30px Arial';ctx.fillText('737',-111,-20);
    });
    lettering(-17.25,-.54,()=>{
      ctx.fillStyle='#f4f6f7';ctx.font='italic 800 23px Arial';ctx.fillText('737 MAX',0,0);
    });
    lettering(10.54,-.31,()=>{
      ctx.fillStyle='#f4f6f7';ctx.font='700 31px Arial';ctx.fillText('N8704Q',0,0);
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

function paintBlueCircles(ctx){
  const gradient=ctx.createLinearGradient(35,512,460,0);
  gradient.addColorStop(0,'#087aaf');gradient.addColorStop(1,'#16b7d4');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,512,512);
  for(let row=0;row<19;row++)for(let col=0;col<22;col++){
    ctx.fillStyle=(row+col)%3===0?'#128cb6':'#4bd2e4';
    ctx.globalAlpha=.45+(row%3)*.09;
    ctx.beginPath();ctx.ellipse(col*25+row%2*11,row*28,9,15,.66,0,tau);ctx.fill();
  }
  ctx.globalAlpha=1;
}

function finPaint(){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const ctx=canvas.getContext('2d');
  for(const side of [-1,1]){
    ctx.save();ctx.translate(side===1?512:0,0);
    ctx.beginPath();ctx.rect(0,0,512,512);ctx.clip();
    paintBlueCircles(ctx);
    ctx.save();
    ctx.globalCompositeOperation='multiply';
    ctx.strokeStyle='rgba(38,63,76,.24)';
    ctx.lineWidth=1.3;
    const point=(y,z)=>[(z-8.5)/22*1024,(1-(y-1)/7.8)*512];
    strokePanelLines(ctx,[
      fin.map(([y,leading,trailing])=>point(y,THREE.MathUtils.lerp(leading,trailing,.32))),
      fin.map(([y,leading,trailing])=>point(y,THREE.MathUtils.lerp(leading,trailing,.58))),
      ...fin.slice(1,-1).map(([y,leading,trailing])=>[
        point(y,THREE.MathUtils.lerp(leading,trailing,.17)),
        point(y,THREE.MathUtils.lerp(leading,trailing,.69)),
      ]),
    ]);
    ctx.restore();
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.translate(425,271);ctx.scale(side===1?-1:1,1);
    ctx.font='700 375px Arial';ctx.fillStyle='#d9e3e5';ctx.fillText('8',0,0);
    ctx.font='italic 900 78px Arial';ctx.fillStyle='#f8faf8';ctx.fillText('737',side===1?22:-22,149);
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
    uv.setXY(i,(position.getZ(i)-8.5)/22,1-(position.getY(i)-1)/7.8);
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
  const sides=hingeBevel<=trailingEdgeBevel.flap?80:40;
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

function addWinglet(parent,name,stations,inside,outside){
  const part=foil(parent,name,stations,inside);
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
  for(const {name:section,start,end,aft,down,thickness} of flapSections){
    // Tuck the next section's leading lip under the one ahead even at full travel.
    const first=start===0?0:start-.13;
    const geometry=loft(stations,([x,y,leading,trailing,depth],_angle,turn)=>{
      // Sample the top and bottom of the thin shell and close the edges.
      const sample=Math.round(turn*64);
      const upper=sample<32||sample===64;
      const step=sample===64?0:upper?sample:63-sample;
      const chord=THREE.MathUtils.lerp(first,end,(1-Math.cos(Math.PI*step/31))*.5);
      const z=THREE.MathUtils.lerp(hinge(x)+controlGap,trailing,chord);
      const u=(z-leading)/(trailing-leading);
      const lip=THREE.MathUtils.smoothstep(chord,0,trailingEdgeBevel.flap);
      const height=Math.sqrt(Math.max(0,4*u*(1-u)))*depth*lip;
      const recess=start===0?0:.082*(1-THREE.MathUtils.smoothstep(chord,start,start+.036));
      const nose=THREE.MathUtils.smoothstep(chord,first,first+.025);
      const taper=1-.86*THREE.MathUtils.smoothstep(chord,end-.11,end);
      const skin=thickness*nose*taper;
      return [x-pivot[0],y+height-recess-(upper?0:skin)-pivot[1],z-pivot[2]];
    },64);
    const panel=mesh(group,name+' '+section+' section',mapFoilPaint(geometry,material,pivot[0],pivot[2]),material);
    panel.userData.flapTravel={aft:aft*flapChordAtSplit,down:down*flapChordAtSplit};
  }
  return group;
}

function addSlat(parent,name,stations,material,guideMaterial){
  const hingePoint=([x,y,leading,trailing])=>new THREE.Vector3(x,y,THREE.MathUtils.lerp(leading,trailing,slatChord));
  const rest=hingePoint(stations[0]);
  const axis=hingePoint(stations.at(-1)).sub(rest).normalize();
  const track=new THREE.Group();
  track.name=name+' track';
  track.position.copy(rest);
  parent.add(track);
  const skin=loft(stations,([x,y,leading,trailing,depth],angle)=>{
    const chord=(1-Math.cos(angle))/2;
    const u=chord*slatChord;
    // The rear lip overlaps the fixed nose at the intermediate stop, then clears it at Full Extend.
    const overlap=(trailing-leading)*slatChord*MAX8_SLAT_TUNING.rearOverlap;
    const z=THREE.MathUtils.lerp(leading,trailing,u)+(overlap-.008)*chord;
    const bevel=THREE.MathUtils.smoothstep(1-chord,0,.007);
    const height=Math.sign(Math.sin(angle))*Math.sqrt(4*u*(1-u))*depth*bevel;
    return [x-rest.x,y+height-rest.y,z-rest.z];
  },64);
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
  return {track,rest,axis,radius};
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
  const rubber=finish(0x1b2025,.02,.85);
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
  group.userData.cockpitShell=shell;group.userData.cockpitGlass=[];
  const skin=loft(body,([z,width,height,center],angle)=>[width*Math.cos(angle),center+height*Math.sin(angle),z],80);
  const uv=skin.attributes.uv;
  body.forEach(([z],station)=>{for(let j=0;j<=80;j++)uv.setX(station*81+j,(z+halfLength)/MAX8.length);});
  const fuselage=mesh(group,'Tapered fuselage',skin,shell);
  shell.map=bodyPaint(fuselage);
  if(shell.map){
    const glass=new THREE.MeshPhysicalMaterial({
      map:shell.map,color:0x8aafbd,roughness:.19,metalness:.04,clearcoat:.8,clearcoatRoughness:.14,
      opacity:.53,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    });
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
          float rim=pow(clamp(1.0-abs(dot(normal,normalize(vViewPosition))),0.0,1.0),3.0);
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
  mesh(group,'Flight deck glareshield',new THREE.BoxGeometry(1.68,.13,.30),dark,[0,.68,-17.79]);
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
  for(const side of [-1,1]){
    const name=side<0?'Left':'Right',mirror=new THREE.Group();
    const wingSide=side<0?'left':'right';
    mirror.scale.x=side;group.add(mirror);
    wingGroups.push(mirror);
    const slatSpans=[[outboardFlapStart,8.66],[8.685,flapTip],[12.13,14.40],[14.425,wing.at(-1)[0]]];
    slatSpans.forEach(([start,end],i)=>{
      slats.push({...addSlat(mirror,name+' slat '+(i+1),foilSection(wing,start,end),wingPaint,steel),wingSide});
    });
    kruegerFlaps.push({...addKruegerFlap(mirror,name+' Krueger flap',foilSection(wing,2.0,2.80),wingPaint),wingSide});
    let span=wing[0][0];
    for(const panel of trailingPanels){
      const {name:label,start,end,stations,hinge,fairings,spoilers:panelSpoilers}=panel;
      const noseCut=start>=slatSpans[0][0]?slatChord:0;
      const isFlap=label!=='aileron';
      const wingSkin=foil(mirror,name+' wing ahead of '+label,stations,wingPaint,{hinge,noseCut,hingeBevel:isFlap?trailingEdgeBevel.fixed:undefined});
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
    addWinglet(mirror,name+' upper split winglet',[
      [16.82,.56,3.83,8.75,.085],[17.39,1.48,5.8,8.58,.084],
      [17.78,2.51,7.36,8.79,.054],[halfSpan,3.62,8.84,9.17,.017]
    ],white,wingletFinish);
    addWinglet(mirror,name+' lower split winglet',[
      [16.79,.57,5.48,8.70,.073],[17.45,-.19,7.30,8.68,.062],
      [halfSpan,-1.01,8.70,8.96,.018]
    ],white,wingletFinish);
    const tailSide=new THREE.Group();
    tailSide.scale.x=side;
    tailSide.position.copy(stabilizer.position).negate();
    stabilizer.add(tailSide);
    foil(tailSide,name+' horizontal stabilizer',elevatorBay,tailPaint,{hinge:elevatorHinge,hingeBevel:trailingEdgeBevel.fixed});
    foil(tailSide,name+' stabilizer root',tail.slice(0,2),tailPaint);
    foil(tailSide,name+' fixed stabilizer tip',tail.slice(-2),tailPaint);
    elevators.push(control(tailSide,name+' elevator',elevatorStations,tailPaint,elevatorHinge,trailingEdgeBevel.elevator));
    wingMounts.push(mesh(group,'Wingtip light',new THREE.SphereGeometry(.097,12,8),white,[side*16.88,.59,4.80]));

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
    mesh(engine,name+' LEAP-1B nacelle',loft(nacelle,nacellePoint,72),white);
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
    mesh(fan,name+' fan spinner',new THREE.SphereGeometry(.235,20,14),dark,[0,0,-.06]).scale.z=1.38;
    mesh(engine,name+' exhaust nozzle',exhaustNozzle,steel);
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
    const pylon=mesh(group,name+' engine pylon',new THREE.SphereGeometry(1,22,16),silver,[side*enginePylonX,-.95,-4.35]);
    pylon.scale.set(.45,.67,2.16);
    wingMounts.push(pylon);
  }
  const rudder=new THREE.Group();
  const rudderHingeSlope=(18.37-17.66)/(finTipY-finRootY);
  const rudderHinge=y=>17.66+(y-finRootY)*rudderHingeSlope;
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
    cameraSpan:MAX8.span,chaseTargetHeight:-1.55,chaseTargetZ:1.0
  };
  addAircraftLights(aircraft,{tailLights:false,rearStrobeZ:19.16,
    wingStrobeMounts:[[-16.79,.60,4.61],[16.79,.60,4.61]]});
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
    for(const fan of fans)fan.rotation.z=(fan.rotation.z+(8+45*throttle)*dt)%tau;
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
      // The carriage opens the slot early, then continues aft and down as the flap turns.
      const progress=Math.pow(extension,.72);
      const rest=flap.userData.trackOrigin;
      if(actual)flap.setRotationFromAxisAngle(flap.userData.hingeAxis,extension*40*Math.PI/180);
      flap.position.set(rest.x,rest.y-.065*progress,rest.z+.50*progress);
      for(const panel of flap.children){
        const travel=panel.userData.flapTravel;
        if(travel)panel.position.set(0,-travel.down*extension,travel.aft*extension);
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
      cover.position.copy(mount).add(aftPanel.position);
      sleeveDirection.copy(cover.position).applyQuaternion(flap.quaternion).add(flap.position).sub(fixedEnd);
      const gap=sleeveDirection.length();
      sleeve.position.copy(fixedEnd).addScaledVector(sleeveDirection,.5);
      sleeve.quaternion.setFromUnitVectors(sleeveAxis,gap>1e-6?sleeveDirection.multiplyScalar(1/gap):sleeveAxis);
      sleeve.scale.z=gap+.32;
    }
    for(const {track,rest,axis,radius,wingSide} of slats){
      const deployment=actual?.[wingSide].slatDeployment??Math.pow(fallback,.64);
      const slatAngle=MAX8_SLAT_TUNING.pitchDegrees*deployment*Math.PI/180;
      track.setRotationFromAxisAngle(axis,-slatAngle);
      track.position.copy(radius).applyQuaternion(track.quaternion).sub(radius).add(rest);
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
