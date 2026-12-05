import * as THREE from './vendor/three.module.js';
import {INLET_SOURCE_CENTER} from './aircraft-proportions.js';

// One shallow, rounded opening continues behind the spinner and propeller.
function inletShape(outer=false){
  const shape=new THREE.Shape(),cy=INLET_SOURCE_CENTER,sx=outer?1.045:1,sy=outer?1.16:1;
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
  return shape;
}

export function addRecessedIntakes(group,fuselage,hullMaterial){
  const geometry=fuselage.geometry,p=geometry.attributes.position,noseZ=p.getZ(0),kept=[];
  for(let i=0;i<geometry.index.count;i+=3){const indices=[0,1,2].map(j=>geometry.index.getX(i+j));if(!indices.every(j=>Math.abs(p.getZ(j)-noseZ)<1e-6))kept.push(...indices);}
  geometry.setIndex(kept);geometry.computeVertexNormals();
  const outline=new THREE.Shape();for(let i=0;i<8;i++)i?outline.lineTo(p.getX(i),p.getY(i)):outline.moveTo(p.getX(i),p.getY(i));outline.closePath();
  outline.holes.push(inletShape());
  function face(shape,material,z,name,parent=group){
    const g=new THREE.ShapeGeometry(shape,12),pos=g.attributes.position,uv=g.attributes.uv;
    for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)+.73)/7.95,(pos.getY(i)+.64)/5);
    for(let i=0;i<g.index.count;i+=3){const b=g.index.getX(i+1);g.index.setX(i+1,g.index.getX(i+2));g.index.setX(i+2,b);}
    g.translate(0,0,z);g.computeVertexNormals();const mesh=new THREE.Mesh(g,material);mesh.name=name;parent.add(mesh);return mesh;
  }
  face(outline,hullMaterial,noseZ,'Cowling front face');
  const innerWall=new THREE.MeshStandardMaterial({color:0x303b37,roughness:.86,metalness:.2,side:THREE.DoubleSide}),dark=new THREE.MeshBasicMaterial({color:0x080f0e,side:THREE.DoubleSide}),fins=new THREE.MeshStandardMaterial({color:0x24302b,roughness:.75,metalness:.35});
  {
    const intake=new THREE.Group();intake.name='Continuous cooling intake';group.add(intake);intake.userData.recessDepth=.145;
    const cx=0,cy=INLET_SOURCE_CENTER,front=noseZ-.002,back=noseZ+.145,aperture=inletShape(),points=aperture.getPoints(12),vertices=[],indices=[];
    const rear=points.map(v=>new THREE.Vector2(cx+(v.x-cx)*.90,cy+(v.y-cy)*.85));
    for(let i=0;i<points.length;i++){vertices.push(points[i].x,points[i].y,front,rear[i].x,rear[i].y,back);if(i<points.length-1){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}
    const walls=new THREE.BufferGeometry();walls.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));walls.setIndex(indices);walls.computeVertexNormals();const duct=new THREE.Mesh(walls,innerWall);duct.name='Recessed intake walls';intake.add(duct);
    face(new THREE.Shape(rear),dark,back,'Cooling intake back wall',intake);
    const lip=inletShape(true);lip.holes.push(aperture);face(lip,hullMaterial,noseZ-.010,'Metal intake lip',intake);
    for(const offset of [-.34,-.255,-.17,-.085,0,.085,.17,.255,.34]){const fin=new THREE.Mesh(new THREE.BoxGeometry(.011,.10,.012),fins);fin.position.set(cx+offset,cy,back-.008);fin.name='Recessed cooling fin';intake.add(fin);}
  }
}
