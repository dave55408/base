import * as THREE from './vendor/three.module.js';
import {addAirframeWeathering,addPanelFasteners,addRotorBlur} from './airframe-detail.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addLandingLights} from './landing-lights.js';
import {C130,C130_GEAR,C130_FUEL_TANK_RADIUS} from './c130-flight.js';
import {C130_CABIN_PHOTO} from './assets/c130-cabin-photo.js';

const tau=2*Math.PI;
const skinColor='#92979c',wingColor='#9ba0a5',ink='#272c32';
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

// Distances are measured along horizontal slices of the skin, starting at the nose centerline.
const flightDeckRows=[
  {top:1.12,bottom:.69,gap:.16,center:[.384,.509],start:[.529,.654],
    topWidths:[.427,.417,.772,.605],bottomWidths:[.556,.482,.790,.663]},
  {top:1.47,bottom:1.195,gap:.16,start:[1.109,1.244],
    topWidths:[.306,.564,.315],bottomWidths:[.432,.577,.552]},
];
const lowerSidePanes=[
  [[-12.80,.573],[-13.03,.617],[-13.23,.333],[-12.95,.287]],
  // The rectangular panes retain their upper-forward corners in side elevation.
  [[-12.4849,.15],[-12.1336,.15],[-12.1210,-.41],[-12.4851,-.41]],
  [[-11.8871,.15],[-11.5218,.15],[-11.4832,-.41],[-11.8744,-.41]],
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

  for(const row of flightDeckRows){
    const sections=Array.from({length:steps+1},(_,i)=>windowSection(body,ray,mix(row.top,row.bottom,i/steps)));
    const topSection=sections[0],bottomSection=sections[steps];
    const pane=(topFrom,topTo,bottomFrom,bottomTo,center=false)=>{
      const top=[],outer=[],bottom=[],inner=[];
      const edge=(atTop,atBottom)=>{
        const [,topX,topZ]=topSection.locate(atTop);
        const [,bottomX,bottomZ]=bottomSection.locate(atBottom);
        const side=Math.sign(atTop);
        // Interpolate the upright edges in the same elevation used to design each pane.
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
    let [topStart,bottomStart]=row.start;
    if(row.center){
      const [top,bottom]=row.center;
      pane(-top,top,-bottom,bottom,true);
    }
    row.topWidths.forEach((topWidth,index)=>{
      const topEnd=topStart+topWidth,bottomEnd=bottomStart+row.bottomWidths[index];
      pane(topStart,topEnd,bottomStart,bottomEnd);
      pane(-topStart,-topEnd,-bottomStart,-bottomEnd);
      topStart=topEnd+row.gap;
      bottomStart=bottomEnd+row.gap;
    });
  }

  for(const side of [-1,1]){
    ray.ray.direction.set(-side,0,0);
    for(const pane of lowerSidePanes){
      const contour=pane.flatMap(([z,y],index)=>{
        const [nextZ,nextY]=pane[(index+1)%pane.length];
        return Array.from({length:steps},(_,i)=>{
          const t=i/steps;
          ray.ray.origin.set(side*5,mix(y,nextY,t),mix(z,nextZ,t));
          return ray.intersectObject(body,false)[0]?.uv;
        });
      });
      append(contour);
    }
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

function starAndBars(ctx,x,y,size){
  ctx.save();ctx.translate(x,y);ctx.scale(size,size);
  ctx.strokeStyle=ink;ctx.lineWidth=.055;
  ctx.strokeRect(-.78,-.115,1.56,.23);
  ctx.beginPath();ctx.arc(0,0,.36,0,tau);ctx.fillStyle=skinColor;ctx.fill();ctx.stroke();
  ctx.beginPath();
  for(let i=0;i<10;i++){
    const theta=i*Math.PI/5-Math.PI/2,r=i%2?.149:.32;
    ctx.lineTo(r*Math.cos(theta),r*Math.sin(theta));
  }
  ctx.closePath();ctx.stroke();ctx.restore();
}

function paintHullInsignia(ctx,side){
  const {width,height}=ctx.canvas;
  const insigniaZ=4.80,insigniaY=-.37,scale=.93;
  const paths=new Path2D();
  function trace(outline){
    for(const wrap of [-1,0,1]){
      outline.forEach(([x,y],index)=>{
        const [nextX,nextY]=outline[(index+1)%outline.length];
        for(let step=0;step<6;step++){
          const t=step/6;
          const z=insigniaZ+scale*mix(x,nextX,t);
          const altitude=insigniaY+scale*mix(y,nextY,t);
          const [,,bottom,top]=stationAt(fuselage,z);
          const angle=Math.asin(THREE.MathUtils.clamp((2*altitude-bottom-top)/(top-bottom),-1,1));
          const v=(side<0?Math.PI-angle:angle)/tau+wrap;
          const u=(z-nose)/(tailEnd-nose);
          if(index===0&&step===0)paths.moveTo(u*width,v*height);
          else paths.lineTo(u*width,v*height);
        }
      });
      paths.closePath();
    }
  }
  trace(Array.from({length:48},(_,i)=>[.38*Math.cos(i*tau/48),.38*Math.sin(i*tau/48)]));
  trace(Array.from({length:10},(_,i)=>{
    const angle=Math.PI/2-i*Math.PI/5,radius=i%2?.135:.317;
    return [radius*Math.cos(angle),radius*Math.sin(angle)];
  }));
  for(const sign of [-1,1]){
    trace([[sign*.37,-.13],[sign*.81,-.13],[sign*.81,.13],[sign*.37,.13]]);
    trace([[sign*.45,-.035],[sign*.72,-.035],[sign*.72,.035],[sign*.45,.035]]);
  }
  ctx.strokeStyle=ink;ctx.lineJoin='round';ctx.lineWidth=3.1;ctx.stroke(paths);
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
    [0,'#949596'],[.16,'#9fa09f'],[.25,'#a5a5a2'],[.34,'#9fa09f'],[.5,'#949596'],
    [.60,'#8c8f90'],[.75,'#83878a'],[.90,'#8c8f90'],[1,'#949596'],
  ])gradient.addColorStop(turn,color);
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,width,height);
  const radome=ctx.createLinearGradient(0,0,u(radomeAftZ),0);
  radome.addColorStop(0,'#898b8d');radome.addColorStop(1,'#929393');
  ctx.fillStyle=radome;
  ctx.fillRect(0,0,u(radomeAftZ),height);

  // Slightly different gray panels soften the broad side of the fuselage.
  for(const [start,end,turnLow,turnHigh,tint] of [
    [-13.50,-11.45,.028,.10,'#c2c0ba22'],[-11.45,-9.42,.10,.18,'#bbb9b21b'],
    [-9.42,-5.2,.17,.235,'#b9b7b119'],[-7.45,-3.18,.07,.112,'#62676e13'],
    [-3.18,1.60,.065,.12,'#74777a16'],[2.9,5.85,.11,.177,'#c2bfb923'],
    [5.85,9.35,.06,.113,'#b6b2ac16'],[9.35,12.6,.10,.172,'#bbb8b31a'],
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

function fuselagePaint(body){
  return paintTexture(4096,1024,ctx=>{
    const {width,height}=ctx.canvas;
    const u=z=>(z-nose)/(tailEnd-nose)*width;
    paintBodyFinish(ctx);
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
      mark(-8.02,.39,()=>{
        ctx.fillStyle=ink;ctx.font='600 .62px Arial';ctx.textAlign='center';
        ctx.fillText('U.S. AIR FORCE',0,.20);
      });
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
      for(const [z,altitude,w,h] of [[-10.49,-.67,.83,1.48],[2.35,-.65,1.07,2.05],[.89,-.67,.67,.52]]){
        mark(z,altitude,()=>{
          ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,.10);ctx.strokeStyle='#56595d';ctx.lineWidth=.035;ctx.stroke();
          ctx.beginPath();ctx.roundRect(-w/2+.027,-h/2+.027,w-.054,h-.054,.082);
          ctx.strokeStyle='#d0cebf9e';ctx.lineWidth=.017;ctx.stroke();
          ctx.fillStyle=ink;ctx.fillRect(w*.17,-.065,.15,.041);
        });
      }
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
      else paintWingInsignia(ctx);
      ctx.restore();
      return;
    }
    ctx.fillStyle='#272c32';ctx.fillRect(970,8,52,30);
    ctx.save();ctx.translate(721,243);
    if(side>0){
      ctx.rotate(-.07);ctx.fillStyle=ink;ctx.font='bold 108px Arial';ctx.textAlign='center';ctx.fillText('USAF',0,38);
    }else starAndBars(ctx,0,0,145);
    ctx.restore();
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

function paintWingInsignia(ctx){
  ctx.translate(599,254);
  // The outline and center stripe are painted gray-on-gray, as in the photograph.
  ctx.scale(143,246);
  ctx.lineWidth=.032;
  ctx.strokeStyle='#30373d';
  ctx.lineJoin='round';
  for(const side of [-1,1]){
    ctx.beginPath();
    ctx.moveTo(side*.25,-.104);
    ctx.lineTo(side*.77,-.104);
    ctx.lineTo(side*.77,.104);
    ctx.lineTo(side*.25,.104);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(side*.345,0);
    ctx.lineTo(side*.77,0);
    ctx.stroke();
  }
  ctx.beginPath();ctx.arc(0,0,.34,0,tau);ctx.fillStyle=wingColor;ctx.fill();ctx.stroke();
  ctx.beginPath();
  for(let i=0;i<10;i++){
    const angle=i*Math.PI/5-Math.PI/2,radius=i%2?.121:.30;
    ctx.lineTo(radius*Math.cos(angle),radius*Math.sin(angle));
  }
  ctx.closePath();ctx.stroke();
}

function tailPaint(side){
  return paintTexture(768,512,ctx=>{
    ctx.fillStyle=skinColor;ctx.fillRect(0,0,768,512);
    // Dark patch at the leading-edge root, traced in the fin's side elevation.
    const patch=[[7.02,2.43],[7.14,2.74],[7.80,3.02],[8.72,4.23],[10.19,3.64],[9.59,2.67]];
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
    for(let row=0;row<13;row++){
      ctx.fillStyle=row%2?'#d8d4cf':'#a15152';
      ctx.fillRect(center-46,181+row*2.4,92,2.4);
    }
    ctx.fillStyle='#3c465d';ctx.fillRect(side<0?center-46:center+8,181,38,16.8);
    ctx.fillStyle='#e8e6df';
    for(let row=0;row<4;row++)for(let column=0;column<6;column++)ctx.fillRect((side<0?center-43:center+11)+column*6,183+row*3.7,1.4,1.4);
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

function makePropeller(parent,finish,tip,metal,x,y,z){
  const prop=new THREE.Group();
  prop.name='Six-blade propeller';prop.position.set(x,y,z);parent.add(prop);
  const blade=new THREE.Shape();
  blade.moveTo(-.075,.17);blade.quadraticCurveTo(-.28,1.07,-.41,1.76);
  blade.quadraticCurveTo(-.39,2.06,-.25,2.06);
  blade.quadraticCurveTo(-.03,1.89,.02,1.60);blade.lineTo(.20,.62);
  blade.lineTo(.075,.17);blade.closePath();
  const shape=new THREE.ExtrudeGeometry(blade,{depth:.045,bevelEnabled:true,bevelSegments:2,bevelSize:.025,bevelThickness:.014,curveSegments:6});
  for(let i=0;i<6;i++){
    const group=new THREE.Group();group.rotation.z=i*tau/6;prop.add(group);
    part(group,'Scimitar blade',shape,finish);
    const marking=part(group,'Propeller safety marking',new THREE.BoxGeometry(.19,.065,.055),tip,[-.24,1.86,.015]);
    marking.rotation.z=-.26;
  }
  pod(prop,'Propeller spinner',[[-.52,0,0,0],[-.39,.19,.19,0],[-.18,.29,.29,0],[.08,.34,.34,0],[.20,.27,.27,0]],finish,[0,0,0]);
  const hub=part(prop,'Propeller hub',new THREE.CylinderGeometry(.23,.23,.17,24),metal,[0,0,.13]);hub.rotation.x=Math.PI/2;
  return prop;
}

const wheelPodStations=[
  [-5.55,0,0,-1.31],[-5.22,.29,.26,-1.37],[-4.35,.52,.54,-1.42],
  [-3.30,.62,.58,-1.43],[-1.20,.63,.57,-1.42],[.85,.55,.49,-1.38],
  [1.65,.35,.31,-1.29],[2.22,0,0,-1.18],
];
const wheelPodU=z=>(z-wheelPodStations[0][0])/(wheelPodStations.at(-1)[0]-wheelPodStations[0][0]);

function wheelPodPaint(side){
  return paintTexture(1024,256,ctx=>{
    const {width,height}=ctx.canvas;
    ctx.fillStyle=skinColor;ctx.fillRect(0,0,width,height);
    ctx.fillStyle=ink;ctx.font='600 38.4px Arial';
    ctx.textAlign='center';ctx.textBaseline='middle';
    // The lettering crosses the texture seam along the outboard center of the pod.
    for(const y of [0,height]){
      ctx.save();ctx.translate(wheelPodU(-1.62)*width,y);ctx.scale(-side,-1);
      ctx.fillText('MARYLAND AIR GUARD',0,0);ctx.restore();
    }
  });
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

  if(typeof document==='undefined')return;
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
}

export function makeC130Aircraft(){
  const group=new THREE.Group();group.name='C-130 Hercules';group.userData.livery='c130';
  const gray=material(skinColor,.10,.52),metal=material('#a5adb2',.52,.36),
    dark=material('#292f36',.10,.40),rubber=material('#23272b',0,.90),propTip=material('#aeb2b2');
  const tankFinish=fuelTankFinish();
  const nacelleFinish=addAirframeWeathering(gray.clone(),[
    [[.43,-.11,-3.40],[.23,.20,.56],.54],
  ],{mirror:false});
  const exhaustFinish=addAirframeWeathering(metal.clone(),[
    [[0,-.08,0],[.22,.20,.22],.40],
  ]);
  const shell=material(0xffffff,.14,.48);
  const body=part(group,'Tapered fuselage',loft(fuselage,fuselagePoint,bodyUV),shell);
  addCockpitBulkhead(group);
  shell.map=fuselagePaint(body);
  shell.bumpMap=paintTexture(2048,512,ctx=>{
    ctx.fillStyle='#808080';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
    paintBodyJoints(ctx,true);
  });
  if(shell.bumpMap){
    shell.bumpMap.colorSpace=THREE.NoColorSpace;
    shell.bumpScale=.011;
  }
  const cabinView={value:0};shell.userData.cabinView=cabinView;
  shell.alphaTest=.5;
  shell.onBeforeCompile=shader=>{
    shader.uniforms.c130CabinView=cabinView;
    shader.fragmentShader='uniform float c130CabinView;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      if(c130CabinView>.5 && !gl_FrontFacing)diffuseColor.rgb=vec3(.090,.099,.094);
    `);
  };
  addAirframeWeathering(shell,[
    [[1.61,-.72,-10.20],[.38,.17,.76],.20],
    [[1.11,-.90,10.77],[.50,.25,1.14],.24],
  ]);
  group.userData.cockpitShell=shell;group.userData.cockpitGlass=[];
  if(shell.map){
    const glazing=new THREE.MeshPhysicalMaterial({map:shell.map,color:0x263a4a,roughness:.15,
      metalness:0,clearcoat:.76,depthWrite:true,side:THREE.DoubleSide});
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
    const wheelPodFinish=gray.clone();
    wheelPodFinish.map=wheelPodPaint(side);
    if(wheelPodFinish.map)wheelPodFinish.color.set(0xffffff);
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
      const propeller=makePropeller(mirror,dark,propTip,metal,x,y,-5.79);
      propellers.push(propeller);
      propellerBlurUpdates.push(addRotorBlur(propeller,propeller.children.filter(part=>part.isGroup),{
        radius:2.13,from:1170,to:2020,tipBands:[[.90,'rgba(174,178,178,.14)'],[.94,'rgba(174,178,178,.09)']],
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
  const aircraft={group,flaps,ailerons,elevators,rudder,rudderAxis:new THREE.Vector3(0,1,rudderSweep).normalize(),wheels,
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
