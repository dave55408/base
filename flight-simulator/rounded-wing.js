import * as THREE from './vendor/three.module.js';
import {CESSNA_WING_CHORD_SCALE} from './aircraft-proportions.js';

// Half-elliptical leading edge inside the original planform and thickness.
export function roundedWingGeometry(planform,thickness=.14,leadingDepth=.14){
  const profile=[];
  const arcSteps=16;
  for(let i=0;i<=arcSteps;i++){const angle=i/arcSteps*Math.PI/2;profile.push([1-Math.cos(angle),thickness/2*(1+Math.sin(angle))]);}
  profile.push([null,thickness],[null,0]);
  for(let i=arcSteps;i>=0;i--){const angle=i/arcSteps*Math.PI/2;profile.push([1-Math.cos(angle),thickness/2*(1-Math.sin(angle))]);}
  return loftWing(planform,chord=>{
    const noseDepth=Math.min(leadingDepth,chord/2);
    return profile.map(([fraction,y])=>[fraction===null?chord:fraction*noseDepth,y]);
  });
}

export const CESSNA_CONTROL_SECTION=Object.freeze({hingeGap:.02,hingeCenter:.049});

// Upper and lower ordinates traced from the supplied side silhouette, from nose to trailing edge.
const cessnaTrace=[
  [517,88,88],[516,84,92],[513,80,96],[509,77,98],[503,74,101],
  [495,71,103],[483,67,106],[470,65,107],[453,63,109],[430,61,111],
  [405,60,112],[380,60,112.5],[350,61,113],[320,63,113],[290,65,113],
  [260,68,112.5],[230,71,112],[200,74.5,111],[170,79,109.5],
  [140,83,108],[110,89,106],[80,94,103],[46,99,99],
].map(([x,top,bottom])=>[(517-x)/471,(88-top)/471,(88-bottom)/471]);

const traceTangents=cessnaTrace.map(([t,...heights],i)=>{
  const a=cessnaTrace[Math.max(0,i-1)],b=cessnaTrace[Math.min(cessnaTrace.length-1,i+1)];
  return heights.map((height,j)=>{
    const before=i>0?(height-a[j+1])/(t-a[0]):(b[j+1]-height)/(b[0]-t);
    const after=i<cessnaTrace.length-1?(b[j+1]-height)/(b[0]-t):before;
    return before*after>0?2*before*after/(before+after):0;
  });
});

function cessnaSection(depth,chord){
  const t=THREE.MathUtils.clamp(depth/chord,0,1);
  const next=cessnaTrace.findIndex(([position])=>position>=t&&position>0);
  const a=cessnaTrace[next-1],b=cessnaTrace[next],width=b[0]-a[0],u=(t-a[0])/width;
  const blend=u*u*(3-2*u);
  const heights=[1,2].map(j=>.070+chord*CESSNA_WING_CHORD_SCALE*(
    THREE.MathUtils.lerp(a[j],b[j],blend)+width*u*(1-u)*
    ((1-u)*traceTangents[next-1][j-1]-u*traceTangents[next][j-1])
  ));
  // Keep a narrow closed face at the trailing edge to avoid rendering a zero-thickness seam.
  const center=(heights[0]+heights[1])/2;
  const half=Math.max((heights[0]-heights[1])/2,.006*THREE.MathUtils.smoothstep(t,.94,1));
  return [center+half,center-half];
}

export function cessnaWingGeometry(planform,trailingAt,outerEdge){
  return loftWing(planform,(chord,x,front)=>{
    const end=trailingAt(Math.abs(x))-front,length=outerEdge?end:chord;
    const depths=Array.from({length:65},(_,i)=>length*(1-Math.cos(Math.PI*i/64))/2);
    // The nav and strobe mount at the exact widest span of the curved cap.
    if(outerEdge)depths.push(chord/2);
    depths.sort((a,b)=>a-b);
    const upper=[],lower=[];
    for(const depth of depths){
      const [top,bottom]=cessnaSection(depth,end);
      upper.push([depth,top]);lower.push([depth,bottom]);
    }
    return [...upper,...lower.reverse()];
  },outerEdge);
}

export function cessnaControlGeometry(planform,leadingAt){
  const {hingeCenter}=CESSNA_CONTROL_SECTION;
  return loftWing(planform,(chord,x,front,back)=>{
    const leading=leadingAt(Math.abs(x)),fullChord=back-leading;
    const hingeDepth=.052,upper=[],lower=[];
    for(let i=0;i<=10;i++){
      const angle=Math.PI*i/20,depth=hingeDepth*(1-Math.cos(angle));
      const [top,bottom]=cessnaSection(front-leading+depth,fullChord),rounding=Math.sin(angle);
      upper.push([depth,THREE.MathUtils.lerp(hingeCenter,top,rounding)]);
      lower.push([depth,THREE.MathUtils.lerp(hingeCenter,bottom,rounding)]);
    }
    for(let i=1;i<=32;i++){
      const depth=THREE.MathUtils.lerp(hingeDepth,chord,i/32);
      const [top,bottom]=cessnaSection(front-leading+depth,fullChord);
      upper.push([depth,top]);lower.push([depth,bottom]);
    }
    return [...upper,...lower.reverse()];
  });
}

export function horizontalTailGeometry(stations,isElevator=false,chordScale=1,caps){
  const steps=24,hingeGap=.011,thicknessRatio=.088,edgeHalfHeight=.01;
  const rings=stations.map(([x,leading,hinge,trailing,extension=0])=>{
    const chord=trailing-leading;
    const start=isElevator?hinge+hingeGap:leading;
    const end=isElevator?trailing:hinge-hingeGap;
    const upper=[];
    for(let i=0;i<=steps;i++){
      const spacing=(1-Math.cos(Math.PI*i/steps))/2;
      const z=start+(end-start)*spacing,t=(z-leading)/chord;
      // The symmetric section tapers to a narrow closed face at the trailing edge.
      const half=edgeHalfHeight*t+5*thicknessRatio*chord*
        (.2969*Math.sqrt(t)-.126*t-.3516*t*t+.2843*t*t*t-.1036*t*t*t*t);
      upper.push([x,half,isElevator?start+(z-start+extension*spacing)*chordScale:z]);
    }
    const lower=upper.slice().reverse().map(([x,y,z])=>[x,-y,z]);
    if(isElevator)lower.push(upper[0]);
    return [...upper,...lower];
  });
  return loftSections(rings,caps);
}

export function verticalTailGeometry(outline,minHeight,maxHeight,isRudder=false){
  const planform=outline.map(([z,y])=>[y,z]);
  const profileHeights=[1.25,1.67,1.77,1.87,1.97];
  const stations=[...new Set([minHeight,maxHeight,...[...planform.map(([y])=>y),...profileHeights]
    .filter(y=>y>minHeight&&y<maxHeight)])].sort((a,b)=>a-b);
  const rings=stations.map(y=>{
    const [front,back]=chordBounds(planform,y);
    const trailing=isRudder?back:back-.016;
    const leading=Math.min(front,trailing);
    const chord=trailing-leading;
    const spanScale=(1-.24*Math.max(0,(y-1.25)/.81))*Math.min(chord/.18,1);
    // The fixed fin crown widens smoothly to support the beacon lens.
    const crown=Math.min(1,Math.max(0,(y-1.67)/.39));
    // Keep the rounded crown nose ahead of the recessed beacon as the fixed fin chord changes.
    const noseEnd=isRudder?.16:.34+(Math.min(.34,.09/chord)-.34)*crown;
    const fullHalf=.057+.036*crown*crown*(3-2*crown);
    const upper=[];
    for(let i=0;i<=24;i++){
      const t=(1-Math.cos(Math.PI*i/24))/2;
      const taper=isRudder?Math.max(0,2*t-1):0;
      // The rounded hinge nose rejoins the fin thickness before the aft half tapers.
      const half=t<noseEnd?fullHalf*Math.sqrt(1-(1-t/noseEnd)**2)
        :fullHalf+(.012-fullHalf)*taper*taper*(2-taper);
      upper.push([y,half*spanScale,leading+chord*t]);
    }
    return [...upper,...upper.slice().reverse().map(([y,x,z])=>[y,-x,z])];
  });
  const heights=planform.map(([y])=>y);
  return loftSections(rings,{capStart:minHeight===Math.min(...heights),
    capEnd:maxHeight===Math.max(...heights),weldLeading:true}).rotateZ(Math.PI/2);
}

export function controlRibLayout(skin){
  skin.computeBoundingBox();
  const {min,max}=skin.boundingBox,spacing=.24,halfWidth=.007;
  const count=Math.max(1,Math.floor((max.x-min.x-.22)/spacing)+1);
  const first=(min.x+max.x-(count-1)*spacing)/2;
  return {first,spacing,count,halfWidth};
}

export function controlRibGeometry(skin){
  const {first,spacing,count,halfWidth}=controlRibLayout(skin);
  const ribs=Array.from({length:count},()=>[]),points=[];
  const position=skin.attributes.position,index=skin.index,normal=new THREE.Vector3();
  // Clip each strip against the real skin triangles. This follows their exact taper and curvature.
  for(let i=0;i<index.count;i+=3){
    const triangle=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(position,index.getX(i+j)));
    THREE.Triangle.getNormal(...triangle,normal);
    if(Math.abs(normal.y)<.12)continue;
    const low=Math.min(...triangle.map(point=>point.x)),high=Math.max(...triangle.map(point=>point.x));
    const start=Math.max(0,Math.ceil((low-halfWidth-first)/spacing));
    const end=Math.min(count-1,Math.floor((high+halfWidth-first)/spacing));
    for(let rib=start;rib<=end;rib++){
      const center=first+rib*spacing;
      const left=clipRibPolygon(triangle,'x',center-halfWidth,1);
      const polygon=clipRibPolygon(left,'x',center+halfWidth,-1);
      if(polygon.length>=3)ribs[rib].push({polygon,lift:Math.sign(normal.y)*.0015});
    }
  }
  for(const rib of ribs){
    if(!rib.length)continue;
    const depths=rib.flatMap(({polygon})=>polygon.map(point=>point.z));
    const front=Math.min(...depths),back=Math.max(...depths),chord=back-front;
    for(const {polygon,lift} of rib){
      const inset=clipRibPolygon(polygon,'z',front+.06*chord,1);
      const strip=clipRibPolygon(inset,'z',back-.05*chord,-1);
      for(let i=1;i<strip.length-1;i++){
        for(const point of [strip[0],strip[i],strip[i+1]])points.push(point.x,point.y+lift,point.z);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.computeVertexNormals();
  return geometry;
}

function clipRibPolygon(polygon,axis,boundary,direction){
  const clipped=[];
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length];
    const da=(a[axis]-boundary)*direction,db=(b[axis]-boundary)*direction;
    if(da>=0)clipped.push(a);
    if((da<0&&db>0)||(da>0&&db<0))clipped.push(a.clone().lerp(b,da/(da-db)));
  }
  return clipped;
}
function chordBounds(planform,x){
  const cuts=[];
  for(let i=0;i<planform.length;i++){
    const a=planform[i],b=planform[(i+1)%planform.length];
    if(Math.abs(a[0]-b[0])<1e-8){if(Math.abs(x-a[0])<1e-8)cuts.push(a[1],b[1]);}
    else if(x>=Math.min(a[0],b[0])-1e-8&&x<=Math.max(a[0],b[0])+1e-8)cuts.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
  }
  return [Math.min(...cuts),Math.max(...cuts)];
}

function loftWing(planform,section,outerEdge){
  const stations=[...new Set(planform.map(p=>p[0]))].sort((a,b)=>a-b);
  const span=Math.max(...stations.map(Math.abs));
  const rings=stations.map(x=>{
    const [front,back]=chordBounds(planform,x);
    return section(back-front,x,front,back).map(([depth,y])=>{
      const z=front+depth;
      return [outerEdge&&Math.abs(x)===span?Math.sign(x)*outerEdge(z):x,y,z];
    });
  });
  const curvedCapSide=outerEdge?Math.sign(stations.find(x=>Math.abs(x)===span)):0;
  return loftSections(rings,{curvedCapSide});
}

function loftSections(rings,{capStart=true,capEnd=true,weldLeading=false,curvedCapSide=0}={}){
  const positions=[],uv=[],indices=[];
  for(const ring of rings)for(const [x,y,z]of ring){positions.push(x,y,z);uv.push(x/8,z/5);}
  const count=rings[0].length;
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<count-1;j++){
    const a=i*count+j,b=a+count;
    const next=weldLeading&&j===count-2?i*count:a+1;
    if(curvedCapSide<0||(weldLeading&&j>=count/2))indices.push(a,next,next+count,a,next+count,b);
    else indices.push(a,next,b,next,next+count,b);
  }
  for(const [ring,side,cap]of [[rings[0],-1,capStart],[rings.at(-1),1,capEnd]]){
    if(!cap)continue;
    const offset=positions.length/3;
    for(const [x,y,z]of ring.slice(0,-1)){positions.push(x,y,z);uv.push(x/8,z/5);}
    let triangles;
    if(side===curvedCapSide){
      // Follow each chord station across the end face so it keeps the same outline as both skins.
      const chords=new Map();
      ring.slice(0,-1).forEach((point,i)=>{
        const key=point[2].toFixed(8),edge=chords.get(key)??{z:point[2],top:i,bottom:i};
        if(point[1]>ring[edge.top][1])edge.top=i;
        if(point[1]<ring[edge.bottom][1])edge.bottom=i;
        chords.set(key,edge);
      });
      const edges=[...chords.values()].sort((a,b)=>a.z-b.z);
      triangles=[];
      for(let i=1;i<edges.length;i++){
        const a=edges[i-1],b=edges[i];
        if(a.top!==a.bottom)triangles.push([a.top,a.bottom,b.top]);
        if(b.top!==b.bottom)triangles.push([a.bottom,b.bottom,b.top]);
      }
    }else triangles=THREE.ShapeUtils.triangulateShape(ring.slice(0,-1).map(p=>new THREE.Vector2(p[2],p[1])),[]);
    for(const triangle of triangles){
      const [a,b,c]=triangle.map(i=>new THREE.Vector3(...ring[i])),normal=b.clone().sub(a).cross(c.clone().sub(a)).x;
      const [i,j,k]=triangle;indices.push(offset+i,offset+(normal*side>0?j:k),offset+(normal*side>0?k:j));
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

