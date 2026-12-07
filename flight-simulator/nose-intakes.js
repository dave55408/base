import * as THREE from './vendor/three.module.js';
import {bodyPoint,INLET_SOURCE_CENTER} from './aircraft-proportions.js';

export const SPINNER_RING_COLOR=0x252a1f;

export function roundCowling(geometry,frontSection,joinSection,polished){
  const [noseZ]=frontSection,[joinZ,joinWidth,joinTop,joinBottom]=joinSection;
  const position=geometry.attributes.position;
  const positions=Array.from(position.array),uv=Array.from(geometry.attributes.uv.array);
  const indices=[],outline=[],steps=5;
  const depths=[0,.01,.038,.10,.23,.47,.74,1];
  const frontWidth=.535,frontCenter=.117,frontLowerHeight=.319,exponent=2.85;
  const noseBase=bodyPoint([0,0,noseZ])[1],noseScale=bodyPoint([0,1,noseZ])[1]-noseBase;
  const crown=bodyPoint([0,joinTop,joinZ])[1];
  const frontUpperHeight=(crown-noseBase)/noseScale-frontCenter;
  function roundPoint(x,y,width,top,bottom){
    const u=x/width,v=(2*y-top-bottom)/(top-bottom);
    const length=(Math.abs(u)**exponent+Math.abs(v)**exponent)**(1/exponent);
    const height=v>0?frontUpperHeight:frontLowerHeight;
    return [frontWidth*u/length,frontCenter+height*v/length];
  }
  for(let i=0;i<geometry.index.count;i+=3){
    const triangle=[0,1,2].map(j=>geometry.index.getX(i+j));
    if(triangle.every(j=>position.getZ(j)<=joinZ+1e-6)&&
      triangle.some(j=>position.getZ(j)<joinZ-1e-6))continue;
    indices.push(...triangle);
  }
  // Keep unused original front vertices inside the new contour as well.
  for(let i=0;i<position.count;i++)if(Math.abs(position.getZ(i)-noseZ)<1e-6){
    const [x,y]=roundPoint(position.getX(i),position.getY(i),...frontSection.slice(1));
    positions[i*3]=x;positions[i*3+1]=y;
  }
  const start=positions.length/3,stride=steps+1,patchSize=depths.length*stride;
  for(let edge=0;edge<8;edge++){
    const a=new THREE.Vector2(position.getX(9+edge),position.getY(9+edge));
    const b=new THREE.Vector2(position.getX(10+edge),position.getY(10+edge));
    const offset=start+edge*patchSize;
    for(let row=0;row<depths.length;row++){
      const t=depths[row],rise=Math.sqrt(t*(2-t)),z=THREE.MathUtils.lerp(noseZ,joinZ,t);
      const sectionBase=bodyPoint([0,0,z])[1],sectionScale=bodyPoint([0,1,z])[1]-sectionBase;
      const levelCrown=(crown-sectionBase)/sectionScale;
      const roundedCrown=THREE.MathUtils.lerp(frontCenter+frontUpperHeight,joinTop,rise);
      for(let col=0;col<=steps;col++){
        const fraction=col/steps,join=a.clone().lerp(b,fraction);
        const [frontX,frontY]=roundPoint(join.x,join.y,joinWidth,joinTop,joinBottom);
        if(row===0&&col<steps)outline.push([frontX,frontY]);
        const sideBlend=THREE.MathUtils.lerp(rise,t,.33);
        const x=THREE.MathUtils.lerp(frontX,join.x,sideBlend),roundedY=THREE.MathUtils.lerp(frontY,join.y,rise);
        const upperFraction=Math.max(0,(roundedY-frontCenter)/(roundedCrown-frontCenter));
        const y=roundedY+(levelCrown-roundedCrown)*upperFraction;
        positions.push(x,y,z);
        let u=(z+3.4)/7.95,v=(edge+fraction)/8;
        if(polished){
          const [finishedX,finishedY,finishedZ]=bodyPoint([x,y,z]);
          const height=(finishedY+.78)/9;
          if(edge===0){u=(finishedZ+3.4)/7.95;v=.0625-finishedX/9;}
          else if(edge<4)v=.3125-height;
          else if(edge>4)v=.8125+height;
          else v=THREE.MathUtils.lerp(.3125-height,.8125+height,fraction);
        }
        uv.push(u,v);
        if(row<depths.length-1&&col<steps){
          const p=offset+row*stride+col,next=p+stride;
          indices.push(p,p+1,next,p+1,next+1,next);
        }
      }
      const nextEdge=start+(edge+1)%8*patchSize;
      geometry.userData.roofNormalPairs.push([offset+row*stride+steps,nextEdge+row*stride]);
    }
  }
  if(polished){
    const vertex=(edge,row,col)=>start+edge*patchSize+row*stride+col;
    const finished=Array.from({length:8*patchSize},(_,i)=>new THREE.Vector3(
      ...bodyPoint(positions.slice((start+i)*3,(start+i)*3+3))
    ));
    const point=(edge,row,col)=>finished[vertex(edge,row,col)-start];
    const last=depths.length-1;
    // Space the rows by surface distance around the cheeks. The flat crown keeps its straight grid.
    for(let edge=1;edge<8;edge++)for(let col=0;col<=steps;col++){
      let distance=0;
      const endU=uv[2*vertex(edge,last,col)];
      for(let row=last-1;row>=0;row--){
        distance+=point(edge,row,col).distanceTo(point(edge,row+1,col));
        uv[2*vertex(edge,row,col)]=endU-distance/7.95;
      }
    }
    // Unwrap each curved cheek around its circumference. The aft ring meets the existing side UVs.
    for(let row=0;row<depths.length;row++){
      const blend=1-THREE.MathUtils.smoothstep(depths[row],.44,1);
      for(const first of [1,5]){
        const reference=vertex(first+1,row,Math.floor(steps/2));
        const ring=[];
        let distance=0,anchor=0;
        for(let edge=first;edge<first+3;edge++)for(let col=0;col<=steps;col++){
          const id=vertex(edge,row,col),p=point(edge,row,col);
          if(ring.length)distance+=p.distanceTo(ring.at(-1).point);
          if(id===reference)anchor=distance;
          ring.push({id,point:p,distance});
        }
        const anchorV=uv[2*reference+1];
        for(const sample of ring){
          const i=2*sample.id+1;
          uv[i]=THREE.MathUtils.lerp(uv[i],anchorV+(sample.distance-anchor)/9,blend);
        }
      }
      for(let col=0;col<=steps;col++){
        uv[2*vertex(4,row,col)+1]=.5625+point(4,row,col).x/9;
      }
    }
  }
  geometry.userData.noseOutline=outline;
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.deleteAttribute('normal');geometry.computeVertexNormals();
}

// One shallow, rounded opening continues behind the spinner and propeller.
function inletShape(noseZ,spinnerRadius,outer=false){
  const shape=new THREE.Shape(),cy=INLET_SOURCE_CENTER,sx=.93*(outer?1.045:1),sy=outer?1.16:1;
  const p=(x,y)=>[x*sx,cy+(y-.035)*sy];
  shape.moveTo(...p(-.34,.155));
  shape.quadraticCurveTo(...p(0,.185),...p(.34,.155));
  shape.quadraticCurveTo(...p(.445,.145),...p(.445,.095));
  shape.lineTo(...p(.445,-.025));
  shape.quadraticCurveTo(...p(.445,-.065),...p(.34,-.075));
  shape.quadraticCurveTo(...p(0,-.100),...p(-.34,-.075));
  shape.quadraticCurveTo(...p(-.445,-.065),...p(-.445,-.025));
  shape.lineTo(...p(-.445,.095));
  shape.quadraticCurveTo(...p(-.445,.145),...p(-.34,.155));
  // Relieve the center for the spinner shoulder and blend back into the intake profile.
  const yScale=bodyPoint([0,1,noseZ])[1]-bodyPoint([0,0,noseZ])[1];
  const clearance=spinnerRadius+(outer?.018:.006),blend=.018;
  return new THREE.Shape(shape.getPoints(24).map(point=>{
    const [x]=bodyPoint([point.x,0,noseZ]);
    if(Math.abs(x)<clearance){
      const relief=Math.sqrt(clearance*clearance-x*x)/yScale;
      const height=Math.abs(point.y-cy);
      const overlap=Math.max(0,blend-Math.abs(height-relief));
      point.y=cy+Math.sign(point.y-cy)*(Math.max(height,relief)+overlap*overlap/(4*blend));
    }
    return point;
  }));
}

export function addRecessedIntakes(group,fuselage,hullMaterial,spinnerRadius){
  const geometry=fuselage.geometry,noseZ=geometry.attributes.position.getZ(0);
  const aperture=inletShape(noseZ,spinnerRadius);
  const outline=new THREE.Shape(geometry.userData.noseOutline.map(([x,y])=>new THREE.Vector2(x,y)));outline.closePath();
  outline.holes.push(aperture);
  function face(shape,material,z,name,parent=group){
    const g=new THREE.ShapeGeometry(shape,12),pos=g.attributes.position,uv=g.attributes.uv;
    for(let i=0;i<pos.count;i++){
      const [x,y]=bodyPoint([pos.getX(i),pos.getY(i),z]);
      uv.setXY(i,(x+.73)/7.95,(y+.64)/9);
    }
    for(let i=0;i<g.index.count;i+=3){const b=g.index.getX(i+1);g.index.setX(i+1,g.index.getX(i+2));g.index.setX(i+2,b);}
    g.translate(0,0,z);g.computeVertexNormals();const mesh=new THREE.Mesh(g,material);mesh.name=name;parent.add(mesh);return mesh;
  }
  face(outline,hullMaterial,noseZ,'Cowling front face');
  const innerWall=new THREE.MeshStandardMaterial({color:0x303b37,roughness:.86,metalness:.2,side:THREE.DoubleSide}),dark=new THREE.MeshBasicMaterial({color:0x080f0e,side:THREE.DoubleSide}),fins=new THREE.MeshStandardMaterial({color:0x24302b,roughness:.75,metalness:.35});
  {
    const intake=new THREE.Group();intake.name='Continuous cooling intake';group.add(intake);intake.userData.recessDepth=.145;
    const cx=0,cy=INLET_SOURCE_CENTER,front=noseZ-.002,back=noseZ+.145,points=aperture.getPoints(),vertices=[],indices=[];
    const rear=points.map(v=>new THREE.Vector2(cx+(v.x-cx)*.90,cy+(v.y-cy)*.85));
    for(let i=0;i<points.length;i++){vertices.push(points[i].x,points[i].y,front,rear[i].x,rear[i].y,back);if(i<points.length-1){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}
    const walls=new THREE.BufferGeometry();walls.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));walls.setIndex(indices);walls.computeVertexNormals();const duct=new THREE.Mesh(walls,innerWall);duct.name='Recessed intake walls';intake.add(duct);
    face(new THREE.Shape(rear),dark,back,'Cooling intake back wall',intake);
    const lip=inletShape(noseZ,spinnerRadius,true);lip.holes.push(aperture);
    const lipMaterial=hullMaterial.clone();
    lipMaterial.onBeforeCompile=shader=>{
      shader.uniforms.spinnerRingColor={value:new THREE.Color(SPINNER_RING_COLOR)};
      shader.vertexShader='attribute vec2 spinnerClearance; varying vec2 intakePosition;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nintakePosition=spinnerClearance;');
      shader.fragmentShader='uniform vec3 spinnerRingColor; varying vec2 intakePosition;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        float spinnerEdge=length(intakePosition)-${spinnerRadius};
        diffuseColor.rgb=mix(spinnerRingColor,diffuseColor.rgb,smoothstep(.018,.031,spinnerEdge));
      `);
    };
    const lipMesh=face(lip,lipMaterial,noseZ-.010,'Metal intake lip',intake);
    const lipPositions=lipMesh.geometry.attributes.position,clearance=[];
    const seatY=bodyPoint([0,cy,noseZ])[1];
    for(let i=0;i<lipPositions.count;i++){
      const [x,y]=bodyPoint([lipPositions.getX(i),lipPositions.getY(i),noseZ]);
      clearance.push(x,y-seatY);
    }
    lipMesh.geometry.setAttribute('spinnerClearance',new THREE.Float32BufferAttribute(clearance,2));
    for(const offset of [-.34,-.255,-.17,-.085,0,.085,.17,.255,.34]){const fin=new THREE.Mesh(new THREE.BoxGeometry(.011,.10,.012),fins);fin.position.set(cx+offset,cy,back-.008);fin.name='Recessed cooling fin';intake.add(fin);}
  }
}
