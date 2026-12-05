import * as THREE from './vendor/three.module.js';
import {HULL_PATTERN} from './hull-pattern.js';
import {REAR_WINDOW_PROFILE} from './rear-window-shape.js';
import {makeJetAircraft} from './jet-aircraft.js';
import {roundedWingGeometry} from './rounded-wing.js';
import {createAirportLighting} from './airport-lighting.js';
import {createHouseLights} from './house-lights.js';
import {createHangarLighting} from './hangar-lights.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addCessnaLandingLights} from './landing-lights.js';
import {addRudderDetails} from './rudder-details.js';
import {applyPaintFinish} from './paint-finish.js';
import {addRecessedIntakes} from './nose-intakes.js';
import {addReferenceSideStripe,addRedCowling} from './side-stripe.js';
import {applyReferenceProportions} from './aircraft-proportions.js';
import {AIRPORT,SECOND_AIRPORT,AIRPORTS,LANDING_SITES,AIRPORT_APRONS,SOUTH_STRIP,SOUTH_SETTLEMENT,GROUND_CLEARANCE,terrainHeight,riverX,riverWidth} from './flight.js';

export function randomGenerator(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
const standard=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.88,...extra});
function mesh(parent,geometry,material,x=0,y=0,z=0){const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);return m;}
function box(parent,w,h,d,material,x,y,z){return mesh(parent,new THREE.BoxGeometry(w,h,d),material,x,y,z);}

export function makeAircraft({livery='classic'}={}){
  if(livery==='jet')return makeJetAircraft();
  const polished=livery==='silver-red';
  let reflection=null,roughnessTexture=null,bumpTexture=null;
  if(polished&&typeof document!=='undefined'){
    // A local sky/ground reflection gives the polished metal a readable finish without external assets.
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const c=canvas.getContext('2d'),gradient=c.createLinearGradient(0,0,0,256);
    for(const [stop,color] of [[0,'#e9f0f2'],[.3,'#91b7c8'],[.48,'#d9e7ec'],[.5,'#f3f6ef'],[.53,'#575f5c'],[.75,'#8f8877'],[1,'#c9c3b3']])gradient.addColorStop(stop,color);
    c.fillStyle=gradient;c.fillRect(0,0,512,256);c.fillStyle='#ffffff2b';c.fillRect(35,12,22,180);c.fillRect(290,5,42,165);
    reflection=new THREE.CanvasTexture(canvas);reflection.mapping=THREE.EquirectangularReflectionMapping;reflection.colorSpace=THREE.SRGBColorSpace;
    const grain=document.createElement('canvas');grain.width=256;grain.height=256;const gc=grain.getContext('2d'),image=gc.createImageData(256,256),noise=randomGenerator(8721);
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){const i=(y*256+x)*4,value=220+Math.round((noise()-.5)*18+Math.sin(y*.24)*5);image.data[i]=image.data[i+1]=image.data[i+2]=value;image.data[i+3]=255;}
    gc.putImageData(image,0,0);roughnessTexture=new THREE.CanvasTexture(grain);roughnessTexture.wrapS=roughnessTexture.wrapT=THREE.RepeatWrapping;roughnessTexture.repeat.set(5,2);roughnessTexture.anisotropy=4;
    bumpTexture=roughnessTexture.clone();bumpTexture.needsUpdate=true;
  }
  const metal={metalness:.87,roughness:.29,roughnessMap:roughnessTexture,bumpMap:bumpTexture,bumpScale:.0007,envMap:reflection,envMapIntensity:1.05};
  const group=new THREE.Group(),cream=polished?standard(0xcbd0d4,metal):standard(0xf0dfb8),teal=standard(polished?0xbd1825:0x235d59,polished?{roughness:.3,metalness:.25,envMap:reflection}:{}),gold=standard(polished?0xcf1e29:0xdf8747),dark=standard(0x262b2a),glass=standard(0x123c2b,{metalness:.25,roughness:.1,envMap:reflection,envMapIntensity:.75,side:THREE.DoubleSide});
  const panelSeam=polished?standard(0x707b80,{metalness:.5,roughness:.4,envMap:reflection}):cream;
  group.userData.livery=livery;
  group.name='Strut-braced high-wing tourer';
  function panel(parent,points,material){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
    const indices=[];for(let i=1;i<points.length-1;i++)indices.push(0,i,i+1);g.setIndex(indices);g.computeVertexNormals();return mesh(parent,g,material);
  }
  function horizontal(parent,points,thickness,material,y){
    const shape=new THREE.Shape();points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
    const g=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false});g.rotateX(-Math.PI/2);return mesh(parent,g,material,0,y,0);
  }
  function fin(points,material,parent=group){
    const shape=new THREE.Shape();points.forEach(([z,y],i)=>i?shape.lineTo(-z,y):shape.moveTo(-z,y));shape.closePath();
    const g=new THREE.ExtrudeGeometry(shape,{depth:.13,bevelEnabled:false});g.rotateY(Math.PI/2);g.translate(-.065,0,0);return mesh(parent,g,material);
  }
  function rod(parent,a,b,r,material){
    const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),delta=to.clone().sub(from);
    const m=mesh(parent,new THREE.CylinderGeometry(r,r,delta.length(),8),material);m.position.copy(from.add(to).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());m.userData.rodEnds=[a,b];return m;
  }
  // Octagonal cross-sections give the cabin flat sides and the tail a long, clean taper.
  const sections=[[-3.4,.47,.49,-.43],[-3.05,.61,.58,-.56],[-1.85,.73,.65,-.63],[-.95,.73,1.22,-.64],[.2,.715625,1.22,-.61125],[.65,.71,1.22,-.6],[1.4,.53,.63,-.44],[3.8,.17,.2,-.1],[4.10,.136,.172,-.074]];
  const vertices=[],indices=[],bodyUV=[];
  // Duplicate the UV seam so the final face wraps to V=1 instead of stretching back to V=0.
  for(const [z,w,top,bottom] of sections){
    const bevel=(top-bottom)*.18,ring=[[w*.77,top],[-w*.77,top],[-w,top-bevel],[-w,bottom+bevel],[-w*.7,bottom],[w*.7,bottom],[w,bottom+bevel],[w,top-bevel]];
    for(let i=0;i<=8;i++){const [x,y]=ring[i%8];vertices.push(x,y,z);bodyUV.push((z+3.4)/7.95,i/8);}
  }
  for(let ring=0;ring<sections.length-1;ring++)for(let p=0;p<8;p++){const a=ring*9+p,b=a+1,c=a+9,d=b+9;indices.push(a,b,c,b,d,c);}
  // Separate, planar cap UVs keep the image readable across the nose and tail ends.
  for(const ring of [0,sections.length-1]){
    const offset=vertices.length/3;
    for(let i=0;i<8;i++){const j=(ring*9+i)*3;vertices.push(vertices[j],vertices[j+1],vertices[j+2]);bodyUV.push((vertices[j]+.73)/7.95,(vertices[j+1]+.64)/5);}
    for(let i=1;i<7;i++)indices.push(offset,offset+(ring===0?i+1:i),offset+(ring===0?i:i+1));
  }
  const fuselageGeometry=new THREE.BufferGeometry();fuselageGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));fuselageGeometry.setIndex(indices);fuselageGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(bodyUV,2));fuselageGeometry.computeVertexNormals();
  const normals=fuselageGeometry.attributes.normal;
  for(let ring=0;ring<sections.length;ring++){
    const a=ring*9,b=a+8,n=new THREE.Vector3().fromBufferAttribute(normals,a).add(new THREE.Vector3().fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,n.x,n.y,n.z);normals.setXYZ(b,n.x,n.y,n.z);
  }
  const hullMaterial=cream.clone();
  if(polished){
    const texture=new THREE.Texture();texture.name='Supplied repeating riveted hull image';
    texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(8,5);texture.anisotropy=8;
    // Embedded image avoids local-file texture loading restrictions.
    if(typeof Image!=='undefined'){
      const image=new Image();image.onload=()=>{
        const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
        const context=canvas.getContext('2d');context.fillStyle='#bfc2c1';context.fillRect(0,0,canvas.width,canvas.height);
        // Blend the pattern at 70% opacity over silver, keeping the aircraft skin solid.
        context.globalAlpha=.7;context.drawImage(image,0,0);texture.image=canvas;texture.needsUpdate=true;
      };image.src=HULL_PATTERN;
    }
    hullMaterial.map=texture;hullMaterial.color.set(0xffffff);hullMaterial.roughness=.55;hullMaterial.envMapIntensity=.55;
  }
  const fuselage=mesh(group,fuselageGeometry,hullMaterial);fuselage.name='Tapered fuselage';
  // Sweep the reference red band along the polished fuselage; preserve the parked aircraft's classic livery.
  if(!polished)for(const side of [-1,1])for(const [material,offset,height] of [[teal,0,.12],[gold,.11,.025]]){
    const points=[],stripIndices=[];sections.forEach(([z,w],i)=>{const center=polished?(z<1.4?.26:.07):(z<1.4?-.12:.02),scale=polished?Math.max(.1,w/.73):1-i/sections.length*.65;points.push(side*(w+.009),center+(polished?offset*scale:offset)-height*scale,z,side*(w+.009),center+(polished?offset*scale:offset)+height*scale,z);if(i<sections.length-1){const p=i*2;stripIndices.push(p,p+1,p+2,p+1,p+3,p+2);}});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setIndex(stripIndices);g.computeVertexNormals();const m=material.clone();m.side=THREE.DoubleSide;mesh(group,g,m);
  }
  if(polished)addReferenceSideStripe(group,fuselage,teal,hullMaterial);
  // Angular windscreen, cabin windows, and door seams replace the bubble canopy.
  const seam=standard(0x486d62,{transparent:true,opacity:.65,depthWrite:false,side:THREE.DoubleSide});
  function addSeam(name,points,width,material,paired=false){
    const vertices=[],indices=[],offset=new THREE.Vector3(),normal=new THREE.Vector3();
    for(let i=0;i<points.length-1;i+=paired?2:1){
      const a=points[i],b=points[i+1],x=(a.x+b.x)/2,y=(a.y+b.y)/2;
      if(Math.abs(x)>.85&&y>1.25)normal.set(0,1,0);
      else normal.set(Math.sign(x)||1,0,0);
      offset.subVectors(b,a).cross(normal).normalize().multiplyScalar(width/2);
      if(offset.lengthSq()===0)continue;
      const first=vertices.length/3;
      vertices.push(...a.clone().sub(offset).toArray(),...a.clone().add(offset).toArray(),
        ...b.clone().add(offset).toArray(),...b.clone().sub(offset).toArray());
      indices.push(first,first+1,first+2,first,first+2,first+3);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    const line=mesh(group,geometry,material);line.name=name;line.userData.noShadow=true;
  }
  function sideSurface(side,y,z){
    const index=Math.max(0,sections.findIndex((section,i)=>i<sections.length-1&&z>=section[0]&&z<=sections[i+1][0]));
    const a=sections[index],b=sections[index+1],t=(z-a[0])/(b[0]-a[0]);
    const w=a[1]+(b[1]-a[1])*t,top=a[2]+(b[2]-a[2])*t,bottom=a[3]+(b[3]-a[3])*t,bevel=(top-bottom)*.18;
    const width=y>top-bevel?w*(.77+.23*(top-y)/bevel):y<bottom+bevel?w*(.7+.3*(y-bottom)/bevel):w;
    return [side*(width+.012),y,z];
  }
  // Fit the glazing to the actual faceted skin so it cannot disappear inside the cabin.
  fuselage.updateMatrixWorld(true);
  const windowGlass=glass.clone();windowGlass.color.set(0x123c2b);windowGlass.emissive.set(0x051a0e);windowGlass.emissiveIntensity=.15;
  const windowFrame=standard(0xb8bfbd,{metalness:.7,roughness:.4,envMap:reflection});
  const surroundMaterial=hullMaterial.clone();surroundMaterial.name='Fitted window surround';surroundMaterial.side=THREE.DoubleSide;surroundMaterial.polygonOffset=true;surroundMaterial.polygonOffsetFactor=-1;surroundMaterial.polygonOffsetUnits=-1;
  function windowBezel(border,name){
    // A narrow flanged skin joins the raised bezel to the actual fuselage.
    const rim=border.slice(0,-1).map(p=>new THREE.Vector3(...p)),front=name==='Continuous front windshield',center=new THREE.Vector3();
    for(const point of rim)center.add(point);center.multiplyScalar(1/rim.length);
    const vertices=[],uv=[],indices=[];
    function skinAt(point){
      const sign=Math.sign(point.x)||1,origin=front?new THREE.Vector3(point.x,3,point.z):new THREE.Vector3(sign*3,point.y,point.z),direction=front?new THREE.Vector3(0,-1,0):new THREE.Vector3(-sign,0,0);
      return new THREE.Raycaster(origin,direction).intersectObject(fuselage,false)[0];
    }
    for(let i=0;i<rim.length;i++){
      const p=rim[i],normal=front?new THREE.Vector3(0,1,0):new THREE.Vector3(Math.sign(p.x),0,0),tangent=rim[(i+1)%rim.length].clone().sub(rim[(i+rim.length-1)%rim.length]).normalize();
      const outward=new THREE.Vector3().crossVectors(tangent,normal).normalize();if(outward.dot(p.clone().sub(center))<0)outward.negate();
      const inner=p.clone().addScaledVector(outward,.010),outer=p.clone().addScaledVector(outward,.028),innerHit=skinAt(p),outerHit=skinAt(outer);
      if(outerHit)outer.copy(outerHit.point).addScaledVector(normal,.0008);
      else outer.addScaledVector(normal,front?-.025:-.017);
      vertices.push(...inner.toArray(),...outer.toArray());
      uv.push(innerHit?.uv?.x??0,innerHit?.uv?.y??0,outerHit?.uv?.x??0,outerHit?.uv?.y??0);
      const a=i*2,b=((i+1)%rim.length)*2;indices.push(a,a+1,b,a+1,b+1,b);
    }
    const surroundGeometry=new THREE.BufferGeometry();surroundGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));surroundGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));surroundGeometry.setIndex(indices);surroundGeometry.computeVertexNormals();
    const surround=mesh(group,surroundGeometry,surroundMaterial);surround.name=name+' fitted surround';surround.userData.windowSurround=true;surround.userData.noShadow=true;
    const path=new THREE.CurvePath();
    for(let i=0;i<border.length-1;i++)path.add(new THREE.LineCurve3(new THREE.Vector3(...border[i]),new THREE.Vector3(...border[i+1])));
    const frame=mesh(group,new THREE.TubeGeometry(path,Math.max(120,border.length*2),.013,8,true),windowFrame);
    frame.name=name+' bezel';frame.userData.windowBezel=true;frame.userData.noShadow=true;
  }
  function windowPoint(side,y,z){
    const ray=new THREE.Raycaster(new THREE.Vector3(side*2,y,z),new THREE.Vector3(-side,0,0));
    const hit=ray.intersectObject(fuselage,false)[0];
    return [hit?hit.point.x+side*.018:sideSurface(side,y,z)[0],y,z];
  }
  function sideWindow(side,profile,name){
    const columns=[];
    for(let segment=0;segment<profile.length-1;segment++){
      const a=profile[segment],b=profile[segment+1],steps=Math.ceil((b[0]-a[0])/.09);
      for(let i=0;i<steps;i++){const t=i/steps;columns.push(a.map((v,j)=>v+(b[j]-v)*t));}
    }
    columns.push(profile[profile.length-1]);
    const vertices=[],indices=[],rows=6;
    columns.forEach(([z,bottom,top],column)=>{
      for(let row=0;row<=rows;row++)vertices.push(...windowPoint(side,bottom+(top-bottom)*row/rows,z));
      if(column<columns.length-1)for(let row=0;row<rows;row++){const a=column*(rows+1)+row,b=a+rows+1;indices.push(a,a+1,b,a+1,b+1,b);}
    });
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();
    const window=mesh(group,geometry,windowGlass);window.name=name;window.userData.glazing=true;
    const border=[...columns.map(([z,bottom])=>windowPoint(side,bottom,z)),...columns.slice().reverse().map(([z,,top])=>windowPoint(side,top,z))];border.push(border[0]);
    windowBezel(border,name);
  }
  // One continuous windshield, fitted across the full front with no center post.
  function windshieldPoint(x,z){
    const ray=new THREE.Raycaster(new THREE.Vector3(x,3,z),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObject(fuselage,false)[0];
    const clearance=.008+.018*THREE.MathUtils.clamp((z+1.78)/.79,0,1);
    return [x,(hit?hit.point.y:1)+clearance,z];
  }
  {
    const points=[],indices=[],rows=16,columns=24;
    for(let row=0;row<=rows;row++){
      const t=row/rows,z=-1.78+t*.79,outer=.66-t*.10;
      for(let col=0;col<=columns;col++)points.push(...windshieldPoint(-outer+2*outer*col/columns,z));
      if(row<rows)for(let col=0;col<columns;col++){const a=row*(columns+1)+col,b=a+columns+1;indices.push(a,b,a+1,a+1,b,b+1);}
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geometry.setIndex(indices);geometry.computeVertexNormals();
    const pane=mesh(group,geometry,windowGlass);pane.name='Continuous front windshield';pane.userData.glazing=true;
    const border=[];
    for(let i=0;i<=columns;i++)border.push(windshieldPoint(-.66+1.32*i/columns,-1.78));
    for(let i=1;i<=rows;i++){const t=i/rows;border.push(windshieldPoint(.66-t*.10,-1.78+t*.79));}
    for(let i=1;i<=columns;i++)border.push(windshieldPoint(.56-1.12*i/columns,-.99));
    for(let i=1;i<=rows;i++){const t=1-i/rows;border.push(windshieldPoint(-.66+t*.10,-1.78+t*.79));}
    windowBezel(border,'Continuous front windshield');
  }
  for(const side of [-1,1]){
    const label=side<0?'Left':'Right';
    sideWindow(side,[[-.88,.48,.99],[-.70,.48,1.06],[.04,.48,1.06]],label+' front side window');
    sideWindow(side,REAR_WINDOW_PROFILE,label+' rear side window');
    const doorPoints=[[side*.744,.67,-1.72],[side*.744,-.43,-1.48],[side*.733,-.43,.2],[side*.733,1.06,.2]];
    addSeam(label+' door seam',doorPoints.map(([,y,z])=>new THREE.Vector3(...sideSurface(side,y,z))),.012,seam);
    box(group,.035,.035,.18,teal,side*.746,.25,-.03);
  }
  // The wing's outer panels taper and round off as in the three-view drawing.
  // Split the skin at the paint boundary: overlapping red shells caused depth fighting.
  const tipJoin=5.98,tipLeading=-.95+(tipJoin-2.75)/(6.14-2.75)*.18;
  const wing=mesh(group,roundedWingGeometry([[-tipJoin,tipLeading],[-2.75,-.95],[2.75,-.95],[tipJoin,tipLeading],[tipJoin,.38],[-tipJoin,.38]],.14,.07),cream,0,1.27,0);wing.name='Tapered high wing';wing.userData.roundedLeadingEdge=true;
  const flaps=[],ailerons=[],elevators=[];
  for(const side of [-1,1]){
    const hinge=new THREE.Group();hinge.name=side<0?'Left flap':'Right flap';hinge.position.set(0,1.34,.4);group.add(hinge);
    const flap=horizontal(hinge,[[side*.74,0],[side*2.75,0],[side*2.75,.5],[side*.74,.5]],.12,polished?cream:teal,-.06);flap.name='Inboard flap panel';
    for(let x=.9;x<2.7;x+=.24){const depth=x<=2.75?.45:.45-(x-2.75)/(6.08-2.75)*.2;box(hinge,.012,.008,depth,panelSeam,side*x,.064,depth/2+.02);}
    hinge.userData.side=side;flaps.push(hinge);
    const aileron=new THREE.Group();aileron.name=side<0?'Left aileron':'Right aileron';aileron.userData.side=side;aileron.position.set(0,1.34,.4);group.add(aileron);
    horizontal(aileron,[[side*2.78,0],[side*6.08,0],[side*6.08,.3],[side*2.78,.5]],.12,cream,-.06);
    ailerons.push(aileron);
    const tip=mesh(group,roundedWingGeometry([[side*tipJoin,tipLeading],[side*6.24,tipLeading],[side*6.24,.38],[side*tipJoin,.38]],.14,.07),gold,0,1.27,0);tip.name=(side<0?'Left':'Right')+' red wingtip';tip.userData.roundedLeadingEdge=true;
    rod(group,[side*.62,-.46,.05],[side*2.85,1.27,-.55],.035,polished?cream:teal);
    rod(group,[side*.62,-.46,.05],[side*2.85,1.27,.38],.028,polished?cream:teal);
    const light=mesh(group,new THREE.SphereGeometry(.055,8,6),standard(side<0?0xe35e3e:0x8ecb96,{emissive:side<0?0x8e2113:0x2b6e38}),side*6.1492,1.421,(tipLeading+.38)/2);light.name='Wingtip light';
  }
  // Fixed stabilizers and separately hinged elevators/rudder.
  const stabilizer=horizontal(group,[[-.14,3.22],[-1.85,3.53],[-2.02,3.72],[-2,4.08],[2,4.08],[2.02,3.72],[1.85,3.53],[.14,3.22]],.1,cream,.18);stabilizer.name='Horizontal stabilizer';
  for(const side of [-1,1]){
    const elevator=new THREE.Group();elevator.name=side<0?'Left elevator':'Right elevator';elevator.position.set(0,.23,4.11);group.add(elevator);
    horizontal(elevator,[[side*.15,0],[side*1.99,0],[side*1.98,.23],[side*.15,.47]],.1,polished?cream:teal,-.05);
    for(let x=.30;x<1.95;x+=.24){
      const depth=.47-(x-.15)/(1.98-.15)*.24;
      const rib=box(elevator,.012,.008,depth-.04,panelSeam,side*x,.054,depth/2);rib.name='Elevator rib';
    }
    horizontal(elevator,[[side*.15,.39],[side*1.98,.17],[side*1.98,.23],[side*.15,.47]],.012,teal,.051);elevators.push(elevator);
  }
  // Rounded leading crown, upright hinge, swept rear edge and rounded lower tip.
  function quadratic(a,control,b,steps=10){return Array.from({length:steps},(_,i)=>{const t=(i+1)/steps;return a.map((v,k)=>(1-t)*(1-t)*v+2*(1-t)*t*control[k]+t*t*b[k]);});}
  function capProfile(points,upper){
    const result=[],height=1.9;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],inside=p=>upper?p[1]>=height:p[1]<=height;
      if(inside(a))result.push(a);
      if(inside(a)!==inside(b)){const t=(height-a[1])/(b[1]-a[1]);result.push([a[0]+(b[0]-a[0])*t,height]);}
    }
    return result;
  }
  const tailOutline=[[2.40,.44],[2.80,.45],...quadratic([2.80,.45],[3.20,.43],[3.27,.65]),[3.70,1.94],...quadratic([3.70,1.94],[3.72,2.06],[3.89,2.06]),[4.17,2.06],[4.17,.10]];
  const tail=fin(capProfile(tailOutline,false),polished?cream:teal);tail.name='Swept vertical tail';
  const tailCap=fin(capProfile(tailOutline,true),gold);tailCap.name='Red vertical tail tip';
  const rudder=new THREE.Group();rudder.name='Rudder';rudder.position.set(0,.15,4.17);group.add(rudder);
  const rudderAxis=new THREE.Vector3(0,1,0);
  const rudderOutline=[[4.17,-.12],[4.17,2.06],[4.64,1.99],...quadratic([4.64,1.99],[4.70,1.98],[4.71,1.91]),[4.94,.24],...quadratic([4.94,.24],[4.99,-.08],[4.76,-.08]),...quadratic([4.76,-.08],[4.42,-.09],[4.17,-.12])];
  const rudderMesh=fin(capProfile(rudderOutline,false),polished?cream:teal,rudder);rudderMesh.name='Plain rudder skin';rudderMesh.geometry.translate(0,-.15,-4.17);
  const rudderCap=fin(capProfile(rudderOutline,true),gold,rudder);rudderCap.name='Red rudder tip';rudderCap.geometry.translate(0,-.15,-4.17);
  addSeam('Rudder hinge seam',[new THREE.Vector3(.073,-.12,4.175),new THREE.Vector3(.073,2.06,4.175)],.009,seam);
  // Tricycle landing gear with streamlined fairings and visible lower tires.
  const wheels=[],gearWhite=standard(0xffffff,{metalness:.05,roughness:.5});
  for(const side of [-1,1]){
    rod(group,[side*.4,-.48,.28],[side*1.22,-1.48,.82],.065,gearWhite);
    const tire=mesh(group,new THREE.CylinderGeometry(.45,.45,.25,16),dark,side*1.22,-1.55,.82);tire.rotation.z=Math.PI/2;wheels.push(tire);
    if(polished){const hub=mesh(group,new THREE.CylinderGeometry(.22,.22,.27,16),gold,side*1.22,-1.55,.82);hub.rotation.z=Math.PI/2;hub.name='Wheel hub';}
    const fairing=mesh(group,new THREE.SphereGeometry(1,24,16),cream,side*1.22,-1.36,.82);fairing.scale.set(.28,.34,.72);fairing.name='Main wheel fairing';
    const bandStart=Math.acos(.06/.34);
    const stripe=mesh(group,new THREE.SphereGeometry(1,24,4,0,Math.PI*2,bandStart,Math.PI/2-bandStart),teal,side*1.22,-1.36,.82);stripe.scale.set(.282,.342,.722);stripe.name='Wheel fairing stripe';
  }
  rod(group,[0,-.48,-2.52],[0,-1.57,-2.52],.055,gearWhite);
  const noseTire=mesh(group,new THREE.CylinderGeometry(.36,.36,.2,16),dark,0,-1.64,-2.52);noseTire.rotation.z=Math.PI/2;wheels.push(noseTire);
  const noseFairing=mesh(group,new THREE.SphereGeometry(1,24,16),cream,0,-1.48,-2.52);noseFairing.scale.set(.235,.29,.58);noseFairing.name='Nose wheel fairing';
  // A single two-blade propeller, with the original orange spinner.
  addRecessedIntakes(group,fuselage,hullMaterial);
  if(polished)addRedCowling(group,fuselage,teal);
  const propeller=new THREE.Group();propeller.position.set(0,.02,-3.52);propeller.rotation.z=.5;group.add(propeller);
  for(const side of [-1,1]){
    const blade=mesh(propeller,new THREE.SphereGeometry(1,12,8),dark,0,side*.73,0);blade.scale.set(.095,.77,.035);blade.rotation.z=side*.06;blade.name='Propeller blade';
  }
  // The propeller plane stays fixed; the spinner equator meets the nose skin.
  const spinner=mesh(propeller,new THREE.SphereGeometry(1,14,10),gold,0,0,.16);spinner.scale.set(.18,.18,.29);spinner.name='Recessed propeller spinner';
  if(polished){
    // Keep panel seam lines; rivet heads are supplied by the metal image only.
    group.updateMatrixWorld(true);
    const panelLine=standard(0x53636a,{transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide});
    const seamPoints=[];
    function skinPoint(side,y,z,target=fuselage){
      const ray=new THREE.Raycaster(new THREE.Vector3(side*3,y,z),new THREE.Vector3(-side,0,0)),hit=ray.intersectObject(target,false)[0];
      if(!hit)return null;const normal=hit.face.normal.clone().transformDirection(target.matrixWorld);return{position:hit.point.clone().addScaledVector(normal,.002),normal};
    }
    function row(points){let previous=null;for(const point of points){if(point){if(previous)seamPoints.push(...previous.position.toArray(),...point.position.toArray());previous=point;}else previous=null;}}
    function profile(z){let i=sections.findIndex((p,i)=>i<sections.length-1&&z>=p[0]&&z<=sections[i+1][0]);i=Math.max(0,i);const a=sections[i],b=sections[i+1],t=(z-a[0])/(b[0]-a[0]);return{bottom:a[3]+(b[3]-a[3])*t,top:a[2]+(b[2]-a[2])*t};}
    const inWindow=(y,z)=>y>.32&&z>-1.58&&z<1.08;
    for(const side of [-1,1]){
      for(const fraction of [.18,.43,.78]){const points=[];for(let z=-3.23;z<4.38;z+=.12){const p=profile(z),y=p.bottom+(p.top-p.bottom)*fraction;points.push(inWindow(y,z)?null:skinPoint(side,y,z));}row(points);}
      for(const z of [-3.02,-1.86,-.94,.64,1.41,2.6,3.8]){const p=profile(z),points=[];for(let y=p.bottom+.06;y<p.top-.04;y+=.095)points.push(inWindow(y,z)?null:skinPoint(side,y,z));row(points);}
      for(const z of [3.78,4.1]){const points=[];for(let y=.4;y<1.8;y+=.12)points.push(skinPoint(side,y,z,tail));row(points);}
    }
    for(const x of [-4.5,-2.75,2.75,4.5])seamPoints.push(x,1.413,-.72,x,1.413,.35);
    const joinPoints=[];
    for(let i=0;i<seamPoints.length;i+=3)joinPoints.push(new THREE.Vector3().fromArray(seamPoints,i));
    addSeam('Metal panel seams',joinPoints,.008,panelLine,true);
  }
  if(polished){
    const controlSkin=cream.clone();controlSkin.name='Plain silver control surfaces';
    controlSkin.color.set(0xbfc2c1);controlSkin.roughness=.55;controlSkin.envMapIntensity=.55;
    const movingSurfaces=new Set([...flaps,...ailerons,...elevators,rudder]);
    // Keep the same physical tile size on fixed wings, tail surfaces, struts, and gear.
    group.traverse(part=>{
      if(!part.isMesh||part===fuselage||![cream,gearWhite].includes(part.material))return;
      for(let ancestor=part.parent;ancestor;ancestor=ancestor.parent){
        if(movingSurfaces.has(ancestor)){part.material=controlSkin;return;}
      }
      if(part.userData.roundedLeadingEdge){part.material=hullMaterial;return;}
      const geometry=part.geometry,positions=geometry.attributes.position,normals=geometry.attributes.normal,oldUV=geometry.attributes.uv,uv=[];
      for(let i=0;i<positions.count;i++){
        let u,v;
        if(geometry.type==='CylinderGeometry'){
          const radius=geometry.parameters.radiusTop;
          u=oldUV.getX(i)*2*Math.PI*radius/2;v=oldUV.getY(i)*geometry.parameters.height/2;
        }else{
          const x=positions.getX(i)*part.scale.x,y=positions.getY(i)*part.scale.y,z=positions.getZ(i)*part.scale.z;
          const nx=Math.abs(normals.getX(i)),ny=Math.abs(normals.getY(i)),nz=Math.abs(normals.getZ(i));
          if(ny>=nx&&ny>=nz){u=x/2;v=z/2;}
          else if(nx>=nz){u=z/2;v=y/2;}
          else{u=x/2;v=y/2;}
        }
        // Normalize against the original hull scale; doubled repeat halves the tile size.
        uv.push(u/4,v/2.5);
      }
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));part.material=hullMaterial;
    });
  }
  group.traverse(o=>{if(o.isMesh){o.castShadow=!o.userData.noShadow;o.receiveShadow=true;}});group.rotation.order='YXZ';
  if(polished)applyPaintFinish(group,fuselage,hullMaterial);
  return addCessnaLandingLights(addAircraftLights(addRudderDetails(applyReferenceProportions({group,propeller,flaps,ailerons,elevators,rudder,rudderAxis,wheels}))));
}

export function buildWorld(scene){
  const random=randomGenerator(2401),obstacles=[];
  const sunDir=new THREE.Vector3(-.55,.42,-.55).normalize();
  const sky=mesh(scene,new THREE.SphereGeometry(24000,24,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{sun:{value:sunDir}},vertexShader:'varying vec3 vPosition; void main(){vPosition=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'varying vec3 vPosition; uniform vec3 sun; void main(){vec3 d=normalize(vPosition);float t=pow(max(0.0,d.y),0.45);vec3 c=mix(vec3(0.90,0.83,0.68),vec3(0.31,0.63,0.73),t);float s=max(0.0,dot(d,sun));c+=vec3(1.0,0.66,0.26)*pow(s,20.0)*0.22;c+=vec3(1.0,0.80,0.45)*pow(s,900.0)*1.1;gl_FragColor=vec4(c,1.0);}'}));
  sky.renderOrder=-1;sky.material.depthTest=false;
  scene.fog=new THREE.FogExp2(0xc6d3c1,.000075);
  scene.add(new THREE.HemisphereLight(0xc8ebf0,0x587156,1.8));
  const sun=new THREE.DirectionalLight(0xffd4a0,3.1);sun.position.set(-1600,2200,-2300);sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-200;sun.shadow.camera.right=200;sun.shadow.camera.top=200;sun.shadow.camera.bottom=-200;sun.shadow.camera.near=10;sun.shadow.camera.far=6500;sun.shadow.bias=-.00025;sun.shadow.normalBias=.35;scene.add(sun,sun.target);
  // Continuous faceted terrain, with meadows below, granite above, and snow on the ridges.
  let geo=new THREE.PlaneGeometry(14000,34000,112,280);geo.rotateX(-Math.PI/2);geo.translate(0,0,7500);
  const vertices=geo.attributes.position;for(let i=0;i<vertices.count;i++)vertices.setY(i,terrainHeight(vertices.getX(i),vertices.getZ(i)));
  geo=geo.toNonIndexed();geo.computeVertexNormals();const positions=geo.attributes.position,colors=new Float32Array(positions.count*3),color=new THREE.Color();
  const southernTerrainRandom=randomGenerator(9731);
  const northernTerrainVertices=112*140*6;
  for(let i=0;i<positions.count;i+=3){
    const y=(positions.getY(i)+positions.getY(i+1)+positions.getY(i+2))/3,x=positions.getX(i),z=positions.getZ(i);
    if(y+Math.sin(x*.004+z*.003)*85>1580)color.set(0xe9e9db);
    else if(y>1050)color.set(0x829589).lerp(new THREE.Color(0xb9bcb1),Math.min(1,(y-1050)/500));
    else if(y>420)color.set(0x4f7964).lerp(new THREE.Color(0x798b6c),(y-420)/800);
    else color.set(0x83a66d).lerp(new THREE.Color(0xb4bd7f),Math.sin(x*.0009+z*.001)*.25+.25);
    color.multiplyScalar(.91+(i<northernTerrainVertices?random():southernTerrainRandom())*.16);for(let j=0;j<3;j++)color.toArray(colors,(i+j)*3);
  }
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));const terrain=mesh(scene,geo,standard(0xffffff,{vertexColors:true,flatShading:true}));terrain.receiveShadow=true;
  // A sinuous, reflective river is cut into the valley floor.
  const waterPositions=[],waterIndices=[];
  for(let i=0;i<=445;i++){const z=23875-i*75,x=riverX(z),width=riverWidth(z)*.92;waterPositions.push(x-width,18.25,z,x+width,18.25,z);if(i<445){const a=i*2;waterIndices.push(a,a+1,a+2,a+1,a+3,a+2);}}
  const waterGeo=new THREE.BufferGeometry();waterGeo.setAttribute('position',new THREE.Float32BufferAttribute(waterPositions,3));waterGeo.setIndex(waterIndices);waterGeo.computeVertexNormals();
  const water=mesh(scene,waterGeo,new THREE.MeshPhongMaterial({color:0x3bafb2,specular:0xffe0ab,shininess:110,transparent:true,opacity:.88,side:THREE.DoubleSide}));
  const rippleGeometry=new THREE.BufferGeometry(),ripples=[];
  for(let i=0;i<450;i++){const z=random()*14000-8000,x=riverX(z)+(random()-.5)*155,len=5+random()*35;ripples.push(x,18.4,z,x+len,18.4,z+3);}
  for(let i=0;i<450;i++){
    const z=6000+southernTerrainRandom()*16600,x=riverX(z)+(southernTerrainRandom()-.5)*155,len=5+southernTerrainRandom()*35;
    ripples.push(x,18.4,z,x+len,18.4,z+3);
  }
  rippleGeometry.setAttribute('position',new THREE.Float32BufferAttribute(ripples,3));scene.add(new THREE.LineSegments(rippleGeometry,new THREE.LineBasicMaterial({color:0xe7ead4,transparent:true,opacity:.18})));
  // Fields and landing strip. Airport buildings and the town sit on the same flat apron.
  const taxiPaint=standard(0xe2c34b,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}),asphalt=standard(0x4d5851),paint=standard(0xe8e3ce,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),grass=standard(0x9fae70),road=standard(0x9b9882),roof=standard(0x9f6751),stone=standard(0xd9c4a0),glass=standard(0x446c70,{roughness:.3});
  function pavedRunway(parent,airport,x,y,z,edgeOffset,endOffsets,numberInset,reverseNumber){
    const {width,length}=airport;
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=4096;
    const context=canvas.getContext('2d');
    context.fillStyle='#4d5851';context.fillRect(0,0,canvas.width,canvas.height);
    context.translate(canvas.width/2,canvas.height/2);
    context.scale(canvas.width/width,canvas.height/length);
    context.fillStyle='#e8e3ce';
    const rectangle=(centerX,centerZ,w,d)=>context.fillRect(centerX-w/2,centerZ-d/2,w,d);
    for(const side of [-1,1])rectangle(side*edgeOffset,0,.7,length-20);
    for(let stripe=-length/2+(airport===AIRPORT?55:45);stripe<length/2-(airport===AIRPORT?40:30);stripe+=65)rectangle(0,stripe,1.8,29);
    for(const end of [-length/2+25,length/2-25])for(const offset of endOffsets)rectangle(offset,end,airport===AIRPORT?3.5:3,22);
    for(const [label,at,angle] of [['36',length/2-numberInset,0],[reverseNumber,-length/2+numberInset,Math.PI]]){
      context.save();
      context.translate(0,at);context.rotate(angle);context.scale(22/256,30/256);
      context.font='bold 125px Arial';context.textAlign='center';
      context.fillText(label,0,41);
      context.restore();
    }

    const texture=new THREE.CanvasTexture(canvas);
    texture.name=airport.name+' runway paint';texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
    const surface=asphalt.clone();surface.color.setHex(0xffffff);surface.map=texture;
    surface.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
        .replace('#include <opaque_fragment>',`
          // Give the paint and the asphalt between markings the same cast-shadow contrast.
          outgoingLight*=mix(.48,1.,getShadowMask());
          #include <opaque_fragment>
        `);
    };
    const runway=box(parent,width,.22,length,[asphalt,asphalt,surface,asphalt,asphalt,asphalt],x,y,z);
    runway.name=airport.name+' paved runway';runway.receiveShadow=true;
  }
  pavedRunway(scene,AIRPORT,AIRPORT.x,20.13,AIRPORT.z,25,[-19,-13,-7,7,13,19],93,'36');
  box(scene,83,.04,1140,grass,AIRPORT.x,20.02,550).receiveShadow=true;
  box(scene,120,.12,240,asphalt,-418,20.12,835).receiveShadow=true;box(scene,30,.22,20,asphalt,-343,20.13,795).receiveShadow=true;
  // Yellow taxi centerlines connect the runway, apron, and marked parking bays.
  box(scene,118,.04,.35,taxiPaint,-359,20.27,795);box(scene,.35,.04,170,taxiPaint,-418,20.27,835);
  for(const z of [755,815,925]){box(scene,34,.04,.3,taxiPaint,-433,20.28,z);box(scene,.3,.04,16,taxiPaint,-447,20.28,z);}
  // Hangars, terminal, and watchtower.
  const hangars=[],metal=standard(0x8b9c98,{metalness:.35,roughness:.6}),trim=standard(0xd9dccb),interior=standard(0x303c3b),roofMetal=standard(0x49635f,{metalness:.45}),safetyYellow=standard(0xe8b34f),lamp=standard(0xffe6ab,{emissive:0xffc66d,emissiveIntensity:.8});
  for(const [index,z] of [780,900].entries()){
    const hangar=new THREE.Group();hangar.name='Hangar '+(index+1);hangar.position.set(-475,20.2,z);scene.add(hangar);hangars.push(hangar);
    box(hangar,51,.4,56,stone,0,0,0);
    box(hangar,1,18,52,metal,-24,9,0);
    for(const side of [-1,1]){
      box(hangar,48,18,1,metal,0,9,side*26);
      // Raised seams, contrasting sill, and clerestory windows along both sides.
      box(hangar,49,1.3,1.4,trim,0,1,side*26);
      for(let x=-22;x<=22;x+=4)box(hangar,.18,17,.35,trim,x,9,side*26.6);
      for(let x=-16;x<=16;x+=8){box(hangar,5.8,3,.15,glass,x,14.5,side*26.7);box(hangar,.16,3.2,.3,trim,x,14.5,side*26.8);}
      const panel=box(hangar,51,.6,27.1,roofMetal,0,21.5,side*13);panel.rotation.x=side*Math.atan2(7,26);
      box(hangar,51,.5,.6,trim,0,18,side*26.4);
      // Sliding door leaves frame a recessed, open central bay.
      box(hangar,1.2,18,2,trim,24,9,side*25);
      box(hangar,.65,15,12,metal,24.4,7.5,side*18);
      for(let doorZ=13;doorZ<=23;doorZ+=2)box(hangar,.2,14,.18,trim,24.85,7.5,side*doorZ);
      box(hangar,.2,2.2,8,glass,24.85,11.7,side*18);
      box(hangar,.4,1,2,lamp,25.1,17,side*17);
      box(hangar,.22,.1,17,paint,42,.15,side*11);
      const bollard=mesh(hangar,new THREE.CylinderGeometry(.4,.4,2.3,8),safetyYellow,28,1.15,side*25);bollard.castShadow=true;
    }
    box(hangar,1,16,25,interior,-22,8,0);
    box(hangar,1.8,2,52,trim,24,17,0);
    box(hangar,51,.55,1.1,trim,0,25,0);
    // Exposed roof trusses and a triangular gable above the door track.
    const gable=new THREE.Shape();gable.moveTo(-26,18);gable.lineTo(26,18);gable.lineTo(0,25);gable.closePath();
    const face=mesh(hangar,new THREE.ShapeGeometry(gable),metal,24.3,0,0);face.rotation.y=Math.PI/2;
    for(const x of [-20,-5,10,23]){
      const points=[new THREE.Vector3(x,18,-25),new THREE.Vector3(x,24.7,0),new THREE.Vector3(x,18,25),new THREE.Vector3(x,18,-25)];
      hangar.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0xc5cdbf})));
    }
    box(hangar,.25,7,3.5,roofMetal,-24.6,3.5,17);box(hangar,.3,.2,.5,trim,-24.8,3.6,16);
    box(hangar,5,2,5,metal,-10,25.5,0);box(hangar,6,.4,6,trim,-10,26.7,0);
    const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=96;
    const sign=signCanvas.getContext('2d');sign.fillStyle='#234a47';sign.fillRect(0,0,512,96);sign.strokeStyle='#e8dfbd';sign.lineWidth=6;sign.strokeRect(5,5,502,86);sign.fillStyle='#fff1cd';sign.font='bold 30px Arial';sign.textAlign='center';sign.fillText('CLOUDREST  /  HANGAR 0'+(index+1),256,59);
    const plaque=mesh(hangar,new THREE.PlaneGeometry(20,3.75),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(signCanvas)}),25,20,0);plaque.rotation.y=Math.PI/2;plaque.name='Hangar sign';
    box(hangar,26,.08,.25,paint,41,.15,0);
    hangar.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    obstacles.push({x:-475,z,w:52,d:56,top:47.5});
  }
  box(scene,36,11,25,stone,-430,25.5,600).castShadow=true;box(scene,38,1,28,roof,-430,31.5,600);
  box(scene,9,25,9,stone,-458,32.5,600);box(scene,13,7,13,glass,-458,48.5,600);box(scene,15,1,15,roof,-458,52.5,600);
  obstacles.push({x:-430,z:600,w:42,d:28,top:32},{x:-458,z:600,w:16,d:16,top:54});
  const parked=makeAircraft().group;parked.position.set(-414,AIRPORT.elevation+GROUND_CLEARANCE,850);parked.rotation.y=Math.PI/2;scene.add(parked);
  // Ridgeview, a second landable airfield north-east along the river.
  const remote=new THREE.Group(),a=SECOND_AIRPORT;remote.name=a.name;remote.position.set(a.x,a.elevation,a.z);scene.add(remote);
  box(remote,a.width+24,.04,a.length+40,grass,0,.02,0).receiveShadow=true;
  pavedRunway(remote,a,0,.13,0,a.width/2-3,[-16,-10,-4,4,10,16],90,'18');
  box(remote,140,.12,230,asphalt,100,.12,100).receiveShadow=true;
  box(remote,5,.22,20,asphalt,27.5,.13,80).receiveShadow=true;
  box(remote,100,.04,.35,taxiPaint,50,.26,80);box(remote,.35,.04,180,taxiPaint,100,.26,100);
  const remoteHangar=hangars[0].clone(true);remoteHangar.name='Ridgeview Hangar';remoteHangar.position.set(a.x+175,a.elevation+.2,a.z+100);remoteHangar.rotation.y=Math.PI;scene.add(remoteHangar);
  // Give the cloned hangar its own airport sign.
  remoteHangar.traverse(o=>{if(o.isMesh&&o.geometry.type==='PlaneGeometry'&&o.material.map){const c=document.createElement('canvas');c.width=512;c.height=96;const ctx=c.getContext('2d');ctx.fillStyle='#234a47';ctx.fillRect(0,0,512,96);ctx.fillStyle='#fff1cd';ctx.font='bold 32px Arial';ctx.textAlign='center';ctx.fillText('RIDGEVIEW / HANGAR',256,59);o.material=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c)});}});
  hangars.push(remoteHangar);
  box(remote,34,10,24,stone,155,5,-15).castShadow=true;box(remote,37,1,27,roofMetal,155,10.5,-15);
  box(remote,26,3,.2,glass,155,6,-27.2);box(remote,9,23,9,stone,190,11.5,-15);box(remote,13,6,13,glass,190,26,-15);box(remote,15,1,15,roofMetal,190,29.5,-15);
  const remoteParked=makeAircraft().group;remoteParked.position.set(95,GROUND_CLEARANCE,130);remoteParked.rotation.y=-Math.PI/2;remote.add(remoteParked);
  // A bright windsock and segmented parking lines make the apron easy to spot.
  box(remote,.3,12,.3,trim,75,6,-75);const sock=mesh(remote,new THREE.CylinderGeometry(1.1,.55,5,12,1,true),safetyYellow,77,12,-75);sock.rotation.z=Math.PI/2;
  for(const z of [45,95,145]){box(remote,35,.04,.25,paint,100,.24,z);box(remote,.25,.04,18,paint,87,.24,z);}
  obstacles.push({x:a.x+175,z:a.z+100,w:52,d:56,top:a.elevation+27.5},{x:a.x+155,z:a.z-15,w:38,d:28,top:a.elevation+12},{x:a.x+190,z:a.z-15,w:16,d:16,top:a.elevation+31});
  remote.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
  // A little town: warm plaster, terracotta roofs, gardens, a church, and tree-lined roads.
  for(const x of [-1060,-895,-730,-565])box(scene,11,.05,1100,road,x,20.08,665).receiveShadow=true;
  for(const z of [240,460,680,900,1120])box(scene,520,.05,10,road,-810,20.09,z).receiveShadow=true;
  const houseLights=createHouseLights(scene,randomGenerator(86753));
  const houseMaterials=[0xe1c89d,0xc9c6aa,0xe3d4b6,0xd4ba8c,0xc3c6ae].map(c=>standard(c));
  for(let row=0;row<5;row++)for(let col=0;col<8;col++){
    const x=-1025+col*58+(random()-.5)*13,z=300+row*180+random()*50,w=15+random()*9,d=18+random()*10,h=8+random()*7;
    box(scene,w+5,.08,d+7,grass,x,20.1,z);const home=box(scene,w,h,d,houseMaterials[Math.floor(random()*houseMaterials.length)],x,20+h/2,z);home.castShadow=true;home.receiveShadow=true;
    const roofMesh=mesh(scene,new THREE.ConeGeometry(Math.max(w,d)*.77,h*.55,4),roof,x,20+h+h*.275,z);roofMesh.rotation.y=Math.PI/4;roofMesh.scale.z=d/w;roofMesh.castShadow=true;
    box(scene,w*.75,h*.25,.06,glass,x,20+h*.65,z-d/2-.04);box(scene,2,4,2,stone,x+w*.2,20+h+4,z);
    houseLights.addHouse({x,z,w,d,h});
    obstacles.push({x,z,w,d,top:20+h*1.6});
  }
  box(scene,30,15,45,stone,-815,27.5,1105).castShadow=true;box(scene,10,36,10,stone,-815,38,1078).castShadow=true;
  mesh(scene,new THREE.ConeGeometry(8,20,4),standard(0x4d746e),-815,66,1078).rotation.y=Math.PI/4;
  obstacles.push({x:-815,z:1095,w:32,d:65,top:76});
  const south=new THREE.Group(),strip=SOUTH_STRIP,village=SOUTH_SETTLEMENT;
  south.name='Southdell settlement and dirt strip';south.position.y=strip.elevation;scene.add(south);
  const dirt=standard(0x9f7550),wheelTrack=standard(0x906e50),markerPaint=standard(0xe4d8b9),barnRoof=standard(0x6b6051);
  const dirtRunway=box(south,strip.width,.08,strip.length,dirt,strip.x,.07,strip.z);
  dirtRunway.name='Southdell dirt runway';dirtRunway.receiveShadow=true;
  for(const offset of [-5,5])box(south,1.45,.012,strip.length-20,wheelTrack,strip.x+offset,.113,strip.z).receiveShadow=true;
  for(const side of [-1,1]){
    for(const end of [-1,1])box(south,2.4,.075,6,markerPaint,strip.x+side*(strip.width/2+2),.08,strip.z+end*(strip.length/2-9));
    for(let dz=-350;dz<=350;dz+=100)box(south,1.6,.065,2.5,markerPaint,strip.x+side*(strip.width/2+2),.07,strip.z+dz);
  }
  const turnout=AIRPORT_APRONS.find(apron=>apron.airport===strip);
  box(south,turnout.w,.075,turnout.d,dirt,turnout.x,.045,turnout.z).receiveShadow=true;
  box(south,turnout.taxiW,.07,turnout.taxiD,dirt,turnout.taxiX,.05,turnout.taxiZ).receiveShadow=true;
  box(south,11,.05,366,road,village.x,.07,village.z+17).receiveShadow=true;
  box(south,260,.05,9,road,village.x+84,.07,village.z+156).receiveShadow=true;
  for(let row=0;row<2;row++)for(let col=0;col<6;col++){
    const x=village.x+(row===0?-1:1)*(32+southernTerrainRandom()*24),z=village.z-140+col*52+southernTerrainRandom()*14;
    const w=13+southernTerrainRandom()*7,d=17+southernTerrainRandom()*7,h=7+southernTerrainRandom()*4;
    const home=box(south,w,h,d,houseMaterials[(row+col)%houseMaterials.length],x,h/2,z);
    home.castShadow=home.receiveShadow=true;
    const cap=mesh(south,new THREE.ConeGeometry(Math.max(w,d)*.77,h*.54,4),row===0?roof:barnRoof,x,h*1.27,z);
    cap.rotation.y=Math.PI/4;cap.scale.z=d/w;cap.castShadow=true;
    houseLights.addHouse({x,z,w,d,h,baseY:strip.elevation});
    obstacles.push({x,z,w,d,top:strip.elevation+h*1.55});
  }
  box(south,29,9,24,metal,turnout.x-32,4.5,turnout.z).castShadow=true;
  box(south,32,1.3,27,barnRoof,turnout.x-32,9.65,turnout.z).castShadow=true;
  obstacles.push({x:turnout.x-32,z:turnout.z,w:32,d:27,top:strip.elevation+10.3});
  const sockX=strip.x-41,sockZ=strip.z-125;
  box(south,.35,7,.35,trim,sockX,3.5,sockZ);
  const southSock=mesh(south,new THREE.CylinderGeometry(.46,.92,3.6,12,1,true),safetyYellow,sockX-1.8,6.8,sockZ);
  southSock.rotation.z=Math.PI/2;
  obstacles.push({x:sockX,z:sockZ,w:.45,d:.45,top:strip.elevation+7});
  const southBridgeZ=strip.z-750,southBridgeX=riverX(southBridgeZ),southBridgeLength=2*riverWidth(southBridgeZ)+72;
  const westBank=southBridgeX-southBridgeLength/2,eastBank=southBridgeX+southBridgeLength/2;
  const crossing=new THREE.Group();crossing.name='Southdell timber bridge';scene.add(crossing);
  const timber=standard(0x80634b),deckTimber=standard(0xa48665);
  terrain.updateMatrixWorld(true);
  const roadRay=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  function roadHeight(x,z){
    roadRay.ray.origin.set(x,2500,z);
    return roadRay.intersectObject(terrain,false)[0]?.point.y??terrainHeight(x,z);
  }
  const deckTop=Math.max(roadHeight(westBank,southBridgeZ),roadHeight(eastBank,southBridgeZ))+2.6;
  const bridgeRoadWidth=12,deckBottom=deckTop-2.2,southBridgeObstacles=[];
  function bridgePart(x,z,w,d,bottom,top,material,kind){
    const part=box(crossing,w,top-bottom,d,material,x,(bottom+top)/2,z);
    part.castShadow=part.receiveShadow=true;
    if(kind)southBridgeObstacles.push({x,z,w,d,bottom,top,kind});
    return part;
  }
  bridgePart(southBridgeX,southBridgeZ,southBridgeLength,bridgeRoadWidth,deckBottom,deckTop,deckTimber,'bridge deck');
  for(const side of [-1,1]){
    const railZ=southBridgeZ+side*(bridgeRoadWidth/2-.3);
    bridgePart(southBridgeX,railZ,southBridgeLength,.45,deckTop+1.15,deckTop+1.65,timber);
    southBridgeObstacles.push({x:southBridgeX,z:railZ,w:southBridgeLength,d:.55,bottom:deckTop,top:deckTop+1.65,kind:'bridge railing'});
    for(let x=westBank+3;x<eastBank;x+=15)bridgePart(x,railZ,.55,.55,deckTop,deckTop+1.65,timber);
  }
  for(const offset of [-.25,.25]){
    const x=southBridgeX+southBridgeLength*offset;
    bridgePart(x,southBridgeZ,6,10,roadHeight(x,southBridgeZ)-.6,deckBottom,stone,'bridge pillar');
  }
  obstacles.push(...southBridgeObstacles);
  const southBridge={x:southBridgeX,z:southBridgeZ,length:southBridgeLength,obstacles:southBridgeObstacles};

  function bridgeRoad(from,to){
    const dx=to[0]-from[0],dz=to[1]-from[1],length=Math.hypot(dx,dz),sections=Math.ceil(length/18);
    const positions=[],indices=[];
    for(let i=0;i<=sections;i++){
      const f=i/sections,cx=from[0]+dx*f,cz=from[1]+dz*f;
      for(const side of [-1,1]){
        const x=cx+side*dz/length*5.5,z=cz-side*dx/length*5.5;
        const ground=roadHeight(x,z)+.30,raised=from[2]??to[2];
        const y=raised===undefined?ground:THREE.MathUtils.lerp(ground,raised,from[2]===undefined?f:1-f);
        positions.push(x,y,z);
      }
      if(i<sections){
        const a=2*i;indices.push(a,a+2,a+1,a+1,a+2,a+3);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
    mesh(scene,geometry,road).receiveShadow=true;
  }
  const westApproach=[
    [village.x,village.z-163],[village.x,southBridgeZ+58],[village.x+58,southBridgeZ],
    [westBank-55,southBridgeZ],[westBank,southBridgeZ,deckTop]
  ];
  const eastApproach=[[eastBank,southBridgeZ,deckTop],[eastBank+55,southBridgeZ],[eastBank+225,southBridgeZ+40]];
  for(const approach of [westApproach,eastApproach])for(let i=1;i<approach.length;i++)bridgeRoad(approach[i-1],approach[i]);
  // Pine forests are instanced, keeping thousands of trees inexpensive to draw.
  const treeCount=4800,trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.65,1,6,5),standard(0x705d3e),treeCount),pines=new THREE.InstancedMesh(new THREE.ConeGeometry(5,19,7),standard(0x346553),treeCount),tops=new THREE.InstancedMesh(new THREE.ConeGeometry(3.8,14,6),standard(0x52826a),treeCount),dummy=new THREE.Object3D();
  let count=0;
  function plantTrees(target,minZ,maxZ,nextRandom){
    let attempts=0;
    while(count<target&&attempts++<30000){
      const x=(nextRandom()-.5)*10500,z=minZ+nextRandom()*(maxZ-minZ),y=terrainHeight(x,z),riverDistance=Math.abs(x-riverX(z));
      if(LANDING_SITES.some(a=>Math.abs(x-a.x)<280&&Math.abs(z-a.z)<a.length/2+140)||y>1450||riverDistance<riverWidth(z)+45||x> -1160&&x< -210&&z> -30&&z<1320)continue;
      if(Math.abs(x-village.x)<225&&Math.abs(z-village.z)<265)continue;
      if(Math.abs(z-southBridgeZ)<62&&x>village.x-18&&x<eastBank+240||Math.abs(x-village.x)<18&&z>southBridgeZ&&z<village.z)continue;
      const s=.7+nextRandom()*1.35;dummy.position.set(x,y+3*s,z);dummy.scale.setScalar(s);dummy.rotation.y=nextRandom()*Math.PI;dummy.updateMatrix();trunks.setMatrixAt(count,dummy.matrix);
      dummy.position.y=y+12*s;dummy.updateMatrix();pines.setMatrixAt(count,dummy.matrix);dummy.position.y=y+22*s;dummy.updateMatrix();tops.setMatrixAt(count,dummy.matrix);
      const tint=new THREE.Color().setHSL(.39+nextRandom()*.035,.18+nextRandom()*.12,.27+nextRandom()*.17);pines.setColorAt(count,tint);tops.setColorAt(count,tint.clone().multiplyScalar(1.15));count++;
    }
  }
  plantTrees(2400,-7500,6000,random);
  plantTrees(treeCount,6000,22300,southernTerrainRandom);
  for(const m of [trunks,pines,tops]){m.name='Forest trees';m.count=count;m.castShadow=false;m.receiveShadow=false;scene.add(m);}
  // A timber bridge across the river adds a landmark on the northern circuit.
  const bridgeZ=-1200,bridgeX=riverX(bridgeZ),wood=standard(0x956b47);
  box(scene,360,3,18,wood,bridgeX,32,bridgeZ).castShadow=true;
  for(const z of [bridgeZ-10,bridgeZ+10]){box(scene,365,1,1,wood,bridgeX,37,z);for(let x=bridgeX-170;x<bridgeX+180;x+=22)box(scene,1,6,1,wood,x,34,z);}
  for(const x of [bridgeX-120,bridgeX,bridgeX+120])box(scene,5,19,13,stone,x,22,bridgeZ);
  const bridgeObstacles=[
    {x:bridgeX,z:bridgeZ,w:360,d:18,bottom:30.5,top:33.5,kind:'bridge deck'},
    ...[-1,1].map(side=>({x:bridgeX,z:bridgeZ+side*10,w:365,d:1,bottom:31,top:37.5,kind:'bridge railing'})),
    ...[-120,0,120].map(offset=>({x:bridgeX+offset,z:bridgeZ,w:5,d:13,bottom:12.5,top:31.5,kind:'bridge pillar'}))
  ];
  obstacles.push(...bridgeObstacles);
  const bridge={x:bridgeX,z:bridgeZ,length:360,obstacles:bridgeObstacles};
  const gates=[];
  const airportMarkers=LANDING_SITES.map(a=>{
    const markerCanvas=document.createElement('canvas');markerCanvas.width=512;markerCanvas.height=96;const mc=markerCanvas.getContext('2d');mc.fillStyle='#133d3bc9';mc.beginPath();mc.roundRect(3,3,506,90,18);mc.fill();mc.strokeStyle='#e3d1a887';mc.stroke();mc.fillStyle='#ffedbe';mc.font='24px Arial';mc.textAlign='center';mc.fillText(a.name.toUpperCase(),256,58);
    const marker=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(markerCanvas),transparent:true,depthTest:false,opacity:.85}));marker.position.set(a.x,a.elevation+75,a.z);marker.scale.set(130,24,1);scene.add(marker);return marker;
  });
  const parkedAircraft=[parked,remoteParked],parkedVariants=parkedAircraft.map(plane=>new Map([['classic',plane]]));
  function setParkedLivery(livery){
    if(!['classic','silver-red'].includes(livery))throw new Error('Unknown parked aircraft livery: '+livery);
    for(let i=0;i<parkedAircraft.length;i++){
      const previous=parkedAircraft[i];if(previous.userData.livery===livery)continue;
      let next=parkedVariants[i].get(livery);
      if(!next){next=makeAircraft({livery}).group;parkedVariants[i].set(livery,next);}
      next.position.copy(previous.position);next.quaternion.copy(previous.quaternion);next.scale.copy(previous.scale);
      const parent=previous.parent;parent.remove(previous);parent.add(next);parkedAircraft[i]=next;
    }
  }
  const markingMaterials=new Set([paint,taxiPaint,markerPaint]);
  scene.traverse(part=>{
    if(part.isMesh&&markingMaterials.has(part.material))part.receiveShadow=true;
  });
  const homeMarker=airportMarkers[0],airportLighting=createAirportLighting(scene,AIRPORTS),hangarLighting=createHangarLighting(scene,hangars);
  obstacles.push({x:-449,z:861,w:.5,d:.5,top:45.5},{x:SECOND_AIRPORT.x+148,z:SECOND_AIRPORT.z+60,w:.5,d:.5,top:SECOND_AIRPORT.elevation+25.5});
  return {sky,sun,water,bridge,southBridge,airportLighting,houseLights,hangarLighting,hangars,parkedAircraft,setParkedLivery,remoteAirport:remote,southSettlement:south,dirtRunway,airportMarkers,gates,homeMarker,obstacles,terrain,trees:count};
}


