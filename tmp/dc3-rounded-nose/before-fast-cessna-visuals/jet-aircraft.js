import * as THREE from './vendor/three.module.js';
import {addAirframeWeathering,addPanelFasteners} from './airframe-detail.js';
import {JET} from './jet-flight.js';
import {roundedWingGeometry} from './rounded-wing.js';
import {glowTexture,addAircraftLights} from './aircraft-lights.js';
import {addLandingLights} from './landing-lights.js';
import {applyJetCamouflage} from './jet-camouflage.js';
import {paintIntakeWarning} from './jet-intake-markings.js';
import {AIRCRAFT_PAINT_OPACITY} from './paint-finish.js';

const tailGlyphs={
  M:[54,'M0 60V0H10L27 40 44 0H54V60H44V23L30 56H24L10 23V60Z'],
  N:[40,'M0 60V0H10L30 40V0H40V60H30L10 20V60Z'],
  A:[40,'M0 60L14 0H26L40 60H30L27 49H13L10 60ZM15 39H25L20 17Z'],
  F:[39,'M0 60V0H39V10H10V25H28V35H10V60Z'],
  2:[40,'M0 10L10 0H30L40 10V23L16 50H40V60H0V50L30 19V14L26 10H14L10 14H0Z'],
  3:[40,'M0 10L10 0H30L40 10V23L33 30 40 37V50L30 60H10L0 50V46H10L14 50H26L30 46V39L26 35H16V25H26L30 21V14L26 10H14L10 14H0Z'],
  5:[40,'M0 0H40V10H10V22H30L40 32V50L30 60H10L0 50V46H10L14 50H26L30 46V36L26 32H10L0 22Z'],
  6:[40,'M0 10L10 0H30L40 10V14H30L26 10H14L10 14V24H30L40 34V50L30 60H10L0 50ZM10 38V46L14 50H26L30 46V38L26 34H14Z'],
  8:[40,'M0 10L10 0H30L40 10V23L33 30 40 37V50L30 60H10L0 50V37L7 30 0 23ZM10 14V21L14 25H26L30 21V14L26 10H14ZM10 39V46L14 50H26L30 46V39L26 35H14Z'],
  9:[40,'M0 10L10 0H30L40 10V50L30 60H10L0 50V46H10L14 50H26L30 46V36H10L0 26ZM10 14V22L14 26H26L30 22V14L26 10H14Z']
};
const tailGlyphHeight=60,tailGlyphSpacing=8;
function tailTextWidth(text,height){
  const width=Array.from(text).reduce((sum,character)=>sum+tailGlyphs[character][0],0);
  return (width+(text.length-1)*tailGlyphSpacing)*height/tailGlyphHeight;
}

function drawTailText(context,text,center,baseline,height){
  context.save();
  context.translate(center-tailTextWidth(text,height)/2,baseline-height);
  const scale=height/tailGlyphHeight;
  context.scale(scale,scale);
  for(const character of text){
    const [width,outline]=tailGlyphs[character];
    context.fill(new Path2D(outline),'evenodd');
    context.translate(width+tailGlyphSpacing,0);
  }
  context.restore();
}

export const JET_NOZZLE_RADIUS=.56,JET_NOZZLE_HALF_LENGTH=.24;

export function createJetNozzleGeometry(){
  const r=JET_NOZZLE_RADIUS,z=JET_NOZZLE_HALF_LENGTH;
  const profile=[[r,-z],[.54,z],[.40,z],[.42,-z],[r,-z]].map(point=>new THREE.Vector2(...point));
  return new THREE.LatheGeometry(profile,64).rotateX(Math.PI/2);
}

export function createJetCoreMaterial(){
  const coreMaterial=new THREE.MeshStandardMaterial({color:0x220936,emissive:0x8018ff,emissiveIntensity:1.4,side:THREE.DoubleSide});
  coreMaterial.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 engineFacePoint;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nengineFacePoint=uv*2.-1.;');
    shader.fragmentShader='varying vec2 engineFacePoint;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      float radius=length(engineFacePoint);
      totalEmissiveRadiance*=mix(1.15,.30,smoothstep(0.,1.,radius));
    `);
  };
  return coreMaterial;
}

export function createJetCoreGlow(){
  const coreGlowGeometry=new THREE.RingGeometry(.19,.40,64,12);
  const glowPositions=coreGlowGeometry.attributes.position;
  const glowColors=new Float32Array(glowPositions.count*4);
  for(let i=0;i<glowPositions.count;i++){
    const radius=Math.hypot(glowPositions.getX(i),glowPositions.getY(i));
    const inner=THREE.MathUtils.smoothstep(radius,.19,.27);
    const outer=1-THREE.MathUtils.smoothstep(radius,.27,.40);
    glowColors.set([1,1,1,inner*outer],i*4);
  }
  coreGlowGeometry.setAttribute('color',new THREE.BufferAttribute(glowColors,4));
  const coreGlow=new THREE.Mesh(coreGlowGeometry,new THREE.MeshBasicMaterial({
    color:0xa764ff,vertexColors:true,transparent:true,opacity:.36,
    blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
  }));
  coreGlow.name='Purple jet engine ring glow';
  return coreGlow;
}

export function makeJetAircraft(){
  const group=new THREE.Group();group.name='Swept-wing jet';group.userData.livery='jet';group.rotation.order='YXZ';
  const paint=new THREE.MeshStandardMaterial({color:0x929fa8,roughness:.53,metalness:.17});
  const darkPaint=new THREE.MeshStandardMaterial({color:0x525f69,roughness:.59,metalness:.15});
  const plainPaint=paint.clone(),plainDarkPaint=darkPaint.clone();
  const controlPaint=paint.clone(),finPaint=paint.clone(),nosePaint=plainDarkPaint.clone();
  nosePaint.color.setHex(0x8799a8);
  const exteriorPaint=new Set([paint,darkPaint,controlPaint,finPaint]);
  const steel=new THREE.MeshStandardMaterial({color:0x66737a,roughness:.32,metalness:.8});
  const black=new THREE.MeshStandardMaterial({color:0x101719,roughness:.90});
  const glass=new THREE.MeshStandardMaterial({color:0x123c2b,roughness:.11,metalness:0,side:THREE.DoubleSide});
  const add=(parent,geometry,material,name,position=[0,0,0])=>{const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.position.set(...position);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;};
  function loft(stations,material,name,aftMaterial,aftStation=stations.length-2){
    const vertices=[],indices=[],uv=[],segments=40;
    for(let i=0;i<stations.length;i++){
      const [z,rx,ry,cy]=stations[i];
      for(let j=0;j<=segments;j++){const angle=j/segments*Math.PI*2;vertices.push(Math.cos(angle)*rx,cy+Math.sin(angle)*ry,z);uv.push(j/segments,i/(stations.length-1));}
    }
    for(let i=0;i<stations.length-1;i++)for(let j=0;j<segments;j++){const a=i*(segments+1)+j,b=a+segments+1;indices.push(a,a+1,b,a+1,b+1,b);}
    for(const [i,side] of [[0,-1],[stations.length-1,1]]){
      const [z,,,cy]=stations[i],center=vertices.length/3;vertices.push(0,cy,z);uv.push(.5,.5);
      for(let j=0;j<segments;j++){const a=i*(segments+1)+j;indices.push(center,side<0?a+1:a,side<0?a:a+1);}
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
    if(aftMaterial){
      const bandCount=segments*6,capCount=segments*3;
      const aftStart=aftStation*bandCount,frontCapStart=(stations.length-1)*bandCount;
      geometry.addGroup(0,aftStart,0);
      geometry.addGroup(aftStart,frontCapStart-aftStart,1);
      geometry.addGroup(frontCapStart,capCount,0);
      geometry.addGroup(frontCapStart+capCount,capCount,1);
      return add(group,geometry,[material,aftMaterial],name);
    }
    return add(group,geometry,material,name);
  }
  const noseMidTop=THREE.MathUtils.lerp(-.242,.24,.9/2.2),noseMidBottom=-.39;
  const noseFront=[-7.2,.006,.008,-.25],noseMiddle=[-6.3,.22,(noseMidTop-noseMidBottom)/2,(noseMidTop+noseMidBottom)/2];
  const noseTipEnd=noseFront.map((coordinate,i)=>THREE.MathUtils.lerp(coordinate,noseMiddle[i],1/3));
  loft([noseFront,noseTipEnd,noseMiddle,[-5,.48,.40,-.16]],plainDarkPaint,'Pointed jet nose',nosePaint,1);
  const probeProfile=[[0,-.86],[.005,-.85],[.009,-.70],[.016,-.17],[.026,.10],[0,.10]];
  const probe=new THREE.LatheGeometry(probeProfile.map(([radius,offset])=>new THREE.Vector2(radius,offset)),16);
  probe.rotateX(Math.PI/2);
  add(group,probe,steel,'Jet nose probe',[0,-.25,-7.2]);
  const hull=loft([[-5,.48,.40,-.16],[-4.2,.62,.48,-.12],[-3.5,.75,.60,-.12],[-2.5,.83,.72,-.08],[-1.45,.90,.82,-.06],[0,.94,.85,-.09],[2.6,.815,.81,-.09],[3.5,.78,.80,-.09],[4.4,.65625,.665,-.09],[5.10,.56,.56,-.09]],paint,'Jet fuselage',plainPaint);
  const canopyProfile=[[-4.85,.015,.16,.18],[-4.81,.095,.163,.213],[-4.70,.172,.171,.284],[-4.53,.250,.184,.382],[-4.30,.33,.20,.50],[-3.65,.52,.24,.77],[-3.10,.59,.25,.83],[-2.25,.64,.27,.81],[-1.45,.67,.30,.77]];
  paint.userData.cabinView={value:0};group.userData.cockpitShell=paint;group.userData.cockpitGlass=[glass];
  paint.onBeforeCompile=shader=>{
    shader.uniforms.jetCabinView=paint.userData.cabinView;shader.uniforms.jetCanopyProfile={value:canopyProfile.map(p=>new THREE.Vector4(...p))};
    shader.vertexShader='varying vec3 jetSkinPosition;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\njetSkinPosition=position;');
    shader.fragmentShader='varying vec3 jetSkinPosition; uniform float jetCabinView; uniform vec4 jetCanopyProfile['+canopyProfile.length+'];\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
      float canopyWidth=0.;
      for(int i=0;i<${canopyProfile.length-1};i++){
        vec4 a=jetCanopyProfile[i],b=jetCanopyProfile[i+1];
        if(jetSkinPosition.z>=a.x && jetSkinPosition.z<=b.x)canopyWidth=mix(a.y,b.y,(jetSkinPosition.z-a.x)/(b.x-a.x));
      }
      if(jetCabinView>.5 && abs(jetSkinPosition.x)<canopyWidth-.018 && jetSkinPosition.y>.05)discard;
    `);
  };
  paint.customProgramCacheKey=()=> 'jet-canopy-opening-v2';
  const sections=[];
  for(let i=0;i<canopyProfile.length-1;i++)for(let j=0;j<8;j++)sections.push(canopyProfile[i].map((v,k)=>THREE.MathUtils.lerp(v,canopyProfile[i+1][k],j/8)));
  sections.push(canopyProfile.at(-1));
  const canopyPositions=[],canopyIndices=[],arcSteps=24;
  for(const [z,width,base,top]of sections)for(let j=0;j<=arcSteps;j++){
    const angle=j/arcSteps*Math.PI;canopyPositions.push(width*Math.cos(angle),base+(top-base)*Math.sin(angle)+.008,z);
  }
  for(let i=0;i<sections.length-1;i++)for(let j=0;j<arcSteps;j++){const a=i*(arcSteps+1)+j,b=a+arcSteps+1;canopyIndices.push(a,a+1,b,a+1,b+1,b);}
  const canopyGeometry=new THREE.BufferGeometry();canopyGeometry.setAttribute('position',new THREE.Float32BufferAttribute(canopyPositions,3));canopyGeometry.setIndex(canopyIndices);canopyGeometry.computeVertexNormals();
  const canopy=add(group,canopyGeometry,glass,'Jet flush canopy');canopy.userData.glazing=true;
  const rim=[...sections.map(([z,w,y])=>new THREE.Vector3(w,y+.008,z)),...sections.slice().reverse().map(([z,w,y])=>new THREE.Vector3(-w,y+.008,z))];rim.push(rim[0].clone());
  hull.updateMatrixWorld(true);const sillPositions=[],sillIndices=[];
  for(let i=0;i<rim.length;i++){
    const point=rim[i],hit=new THREE.Raycaster(new THREE.Vector3(point.x,3,point.z),new THREE.Vector3(0,-1,0)).intersectObject(hull,false)[0];
    sillPositions.push(point.x,point.y,point.z,point.x,Math.min(point.y-.005,(hit?.point.y??.10)-.005),point.z);
    if(i<rim.length-1){const a=i*2;sillIndices.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const sill=new THREE.BufferGeometry();sill.setAttribute('position',new THREE.Float32BufferAttribute(sillPositions,3));sill.setIndex(sillIndices);sill.computeVertexNormals();add(group,sill,paint,'Fitted canopy saddle');
  add(group,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim),128,.018,8,true),darkPaint,'Canopy rim');
  function plateGeometry(points,thickness){
    const shape=new THREE.Shape();points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false});geometry.rotateX(-Math.PI/2);return geometry;
  }
  function hinged(name,outline,a,b,y,material,target,thickness=.10,leadingDepth=0){
    if(a[0]>b[0])[a,b]=[b,a];
    const hinge=new THREE.Group();hinge.rotation.order='YXZ';hinge.name=name;hinge.position.set((a[0]+b[0])/2,y,(a[1]+b[1])/2);hinge.rotation.y=-Math.atan2(b[1]-a[1],b[0]-a[0]);group.add(hinge);hinge.updateMatrixWorld(true);
    const geometry=leadingDepth?roundedWingGeometry(outline,thickness,leadingDepth):plateGeometry(outline,thickness);
    geometry.translate(0,y-thickness/2,0);geometry.applyMatrix4(hinge.matrixWorld.clone().invert());add(hinge,geometry,material,name+' skin');target.push(hinge);return hinge;
  }
  const flaps=[],ailerons=[],elevators=[],wheels=[];
  const wingTip=4.7,wingThickness=.11;
  const hingeZ=x=>.85+(x-.75)/(wingTip-.75)*1.2;
  for(const side of [-1,1]){
    add(group,roundedWingGeometry([[side*.65,-1.7],[side*.95,-1.55],[side*wingTip,1.55],[side*wingTip,hingeZ(wingTip)],[side*.75,.85],[side*.65,.70]],wingThickness),paint,side<0?'Left swept jet wing':'Right swept jet wing',[0,-.28,0]);
    for(const [name,x1,x2,d1,d2,target]of [['flap',.85,2.52,.8,.65,flaps],['aileron',2.58,wingTip,.65,.35,ailerons]]){
      const z1=hingeZ(x1),z2=hingeZ(x2);
      const aileron=name==='aileron';
      // Match the fixed wing thickness, with enough front clearance for the hinge to rotate.
      const gap=aileron?.024:.048;
      const outline=[[side*x1,z1+gap],[side*x2,z2+gap],[side*x2,z2+d2],[side*x1,z1+d1]];
      const control=hinged((side<0?'Left':'Right')+' jet '+name,outline,[side*x1,z1],[side*x2,z2],-.225,controlPaint,target,aileron?wingThickness:undefined);
      control.userData.side=side;
      if(!aileron)add(control,new THREE.BoxGeometry(Math.hypot(x2-x1,z2-z1)-.09,.014,.036),plainDarkPaint,'Jet flap hinge seal',[0,.05,.076]);
    }
    hinged((side<0?'Left':'Right')+' jet elevator',[[side*.62,3.35],[side*2.30,4.45],[side*2.30,5.35],[side*.62,4.80]],[side*.62,4.08],[side*2.30,4.82],-.10,controlPaint,elevators,.10,.135);
    add(group,new THREE.SphereGeometry(.055,12,8),paint,'Wingtip light',[side*4.60,-.17,1.80]);
  }
  function vertical(points,material,parent,name){
    const shape=new THREE.Shape();points.forEach(([z,y],i)=>i?shape.lineTo(-z,y):shape.moveTo(-z,y));shape.closePath();
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:.08,bevelEnabled:false});geometry.rotateY(Math.PI/2);geometry.translate(-.04,0,0);return add(parent,geometry,material,name);
  }
  const finSkin=roundedWingGeometry([[.70,1.5],[2.9,3.85],[2.9,4.65],[.64,3.95]],.08,.14);
  finSkin.translate(0,-.04,0).rotateZ(Math.PI/2);
  const fin=add(group,finSkin,finPaint,'Swept jet fin');
  const tailCode='MN',registrationNumber='89563';
  const tailDecal=new THREE.PlaneGeometry(2.34,1.56);
  for(const side of [-1,1]){
    const tailTexture=new THREE.Texture();
    tailTexture.colorSpace=THREE.SRGBColorSpace;
    tailTexture.anisotropy=8;
    if(typeof document!=='undefined'){
      const canvas=document.createElement('canvas');canvas.width=768;canvas.height=512;
      const context=canvas.getContext('2d');
      context.fillStyle='#d3d3d3';
      const codeHeight=120,numberHeight=86,prefixHeight=35;
      // Canvas row 195 lines up with the midpoint of the fin's vertical span.
      drawTailText(context,tailCode,384,195+codeHeight/2,codeHeight);

      // Keep the lower group toward the wider, forward part of the fin on both sides.
      const lowerCenter=384+side*112,gap=14;
      const prefixWidth=Math.max(tailTextWidth('AF',prefixHeight),tailTextWidth('26',prefixHeight));
      const numberWidth=tailTextWidth(registrationNumber,numberHeight);
      const left=lowerCenter-(prefixWidth+gap+numberWidth)/2;
      drawTailText(context,registrationNumber,left+prefixWidth+gap+numberWidth/2,428,numberHeight);
      drawTailText(context,'AF',left+prefixWidth/2,390,prefixHeight);
      drawTailText(context,'26',left+prefixWidth/2,428,prefixHeight);
      tailTexture.image=canvas;tailTexture.needsUpdate=true;
    }
    const tailLettering=new THREE.MeshStandardMaterial({map:tailTexture,roughness:.72,transparent:true,opacity:AIRCRAFT_PAINT_OPACITY,depthWrite:false});
    const marking=add(fin,tailDecal,tailLettering,(side<0?'Left':'Right')+' jet tail marking',[side*.042,1.585,3.60]);
    marking.rotation.y=side*Math.PI/2;
    marking.castShadow=false;
  }
  const rudder=new THREE.Group();rudder.name='Jet rudder';rudder.position.set(0,.77,3.95);group.add(rudder);
  const rudderSkin=vertical([[3.95,.77],[4.65,2.9],[5.2,2.9],[4.8,.67]],finPaint,rudder,'Jet rudder skin');rudderSkin.geometry.translate(0,-.77,-3.95);
  const rudderAxis=new THREE.Vector3(0,2.13,.7).normalize();
  for(const side of [-1,1]){
    const cx=side*.79,cy=-.235,shape=new THREE.Shape();shape.absellipse(cx,cy,.30,.38,0,Math.PI*2,false,0);
    const hole=new THREE.Path();hole.absellipse(cx,cy,.255,.325,0,Math.PI*2,true,0);shape.holes.push(hole);
    const outer=shape.getPoints(32).slice(0,-1).map(p=>[p.x,p.y]);
    add(group,new THREE.ExtrudeGeometry(shape,{depth:.24,bevelEnabled:true,bevelSize:.012,bevelThickness:.014,bevelSegments:3,curveSegments:32}),[plainPaint,plainDarkPaint],(side<0?'Left':'Right')+' jet intake lip',[0,0,-2.72]);
    const back=new THREE.Shape();back.absellipse(cx,cy,.255,.325,0,Math.PI*2,false,0);
    add(group,new THREE.ShapeGeometry(back,32),new THREE.MeshBasicMaterial({color:0x070e12,side:THREE.DoubleSide}),(side<0?'Left':'Right')+' recessed jet intake',[0,0,-2.495]);
    const vertices=[],indices=[];
    const fittedRing=(z,bulge,embed=0)=>outer.map(([x,y])=>{
      const hit=new THREE.Raycaster(new THREE.Vector3(side*3,y,z),new THREE.Vector3(-side,0,0)).intersectObject(hull,false)[0];
      const skin=Math.abs(hit?.point.x??.8),around=(Math.abs(x)-.79)/.30;
      return [side*(skin+around*bulge-embed),y,z];
    });
    // Blend the scoop into the fuselage one-third of the way along the wing root chord.
    const rings=[outer.map(([x,y])=>[x,y,-2.48]),fittedRing(-.88,.12),fittedRing(-.52,0,.008)],count=outer.length;
    for(const ring of rings)for(const point of ring)vertices.push(...point);
    for(let ring=0;ring<rings.length-1;ring++)for(let j=0;j<count;j++){
      const next=(j+1)%count,a=ring*count+j,b=a+count,c=ring*count+next,d=c+count;indices.push(a,c,b,c,d,b);
    }
    const housing=new THREE.BufferGeometry();housing.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));housing.setIndex(indices);housing.computeVertexNormals();
    const housingPaint=paint.clone();housingPaint.side=THREE.DoubleSide;
    paintIntakeWarning(housing,housingPaint,side);exteriorPaint.add(housingPaint);
    add(group,housing,housingPaint,(side<0?'Left':'Right')+' side intake housing');
  }
  const engineCenterY=-.09;
  const nozzleFinish=addAirframeWeathering(steel.clone(),[
    [[.31,0,.16],[.55,.63,.25],.56],
  ]);
  add(group,createJetNozzleGeometry(),nozzleFinish,'Jet exhaust nozzle',[0,engineCenterY,5.34]);
  for(const side of [-1,1]){
    addPanelFasteners(hull,'Wing root access fasteners',
      [-.05,.18,.40,.63,.85,1.08].map(z=>[0,-.29,z]),[side,0,0],.018);
    addPanelFasteners(hull,'Exhaust fairing access fasteners',
      [4.39,4.54,4.69,4.84,4.99].map(z=>[0,.12,z]),[side,0,0],.018);
  }
  add(group,new THREE.CircleGeometry(.425,40),new THREE.MeshBasicMaterial({color:0x080c14,side:THREE.DoubleSide}),'Jet exhaust interior',[0,engineCenterY,5.315]);
  const coreMaterial=createJetCoreMaterial();
  const ripplePhase={value:0},rippleStrength={value:.10};
  const ringProgress={value:.5},ringSpacing={value:.08};
  add(group,new THREE.CircleGeometry(.27,40),coreMaterial,'Jet engine core',[0,engineCenterY,5.36]);
  const coreGlow=createJetCoreGlow();
  coreGlow.position.set(0,engineCenterY,5.37);
  group.add(coreGlow);
  const centerbodyProfile=[[.145,0],[.141,.012],[.014,.202],[.008,.209],[0,.211]];
  const centerbodyGeometry=new THREE.LatheGeometry(centerbodyProfile.map(p=>new THREE.Vector2(...p)),48);
  centerbodyGeometry.rotateX(Math.PI/2);
  centerbodyGeometry.scale(1.44,1.44,.7225);
  const centerbodyMaterial=new THREE.MeshStandardMaterial({color:0x33404b,roughness:.32,metalness:.68});
  add(group,centerbodyGeometry,centerbodyMaterial,'Jet exhaust centerbody',[0,engineCenterY,5.355]);
  const exhaustGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color:0xaa55ff,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));exhaustGlow.name='Purple jet exhaust glow';exhaustGlow.position.set(0,engineCenterY,5.40);exhaustGlow.scale.setScalar(1.0);group.add(exhaustGlow);
  const exhaustLight=new THREE.PointLight(0x6e08ff,.25,2.8,2);exhaustLight.name='Purple jet exhaust illumination';exhaustLight.position.set(0,engineCenterY,5.42);group.add(exhaustLight);
  const exhaustHalo=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color:0x7022ff,transparent:true,opacity:.35,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));exhaustHalo.name='Purple jet exhaust outer halo';exhaustHalo.position.set(0,engineCenterY,5.40);exhaustHalo.scale.setScalar(1.5);group.add(exhaustHalo);
  const nozzleExitZ=5.58,idleConeInset=.16,idleConeLength=.13;
  const plume=new THREE.Group();
  plume.name='Purple jet exhaust cone';plume.position.set(0,engineCenterY,nozzleExitZ);plume.visible=false;group.add(plume);
  function exhaustGeometry(heightSegments){
    const geometry=new THREE.ConeGeometry(1,1,48,heightSegments,true);
    geometry.rotateX(Math.PI/2);geometry.translate(0,0,.5);
    return geometry;
  }
  const plumeGeometry=exhaustGeometry(1),innerPlumeGeometry=exhaustGeometry(40);
  const plumeWaves=`
    uniform float ripplePhase,rippleStrength,innerCone;
    float exhaustWave(vec3 point){
      float waveA=sin(39.*point.z-2.*ripplePhase);
      float waveB=sin(64.*point.z-3.*ripplePhase+dot(point.xy,vec2(3.1,-2.4)));
      float envelope=smoothstep(.02,.14,point.z)*(1.-smoothstep(.74,1.,point.z));
      return envelope*(.62*waveA+.38*waveB);
    }
  `;
  // The faint ring layer stays circular as the inner plume ripples around it.
  const plumeLayers=[
    [.39,1,0x913bff,.60,false,false],
    [.22,.91,0xd39bff,.65,true,false],
    [.22,.91,0xce9bff,.16,false,true]
  ].map(([radius,length,color,strength,inner,rings])=>{
    const material=new THREE.ShaderMaterial({
      defines:rings?{PLASMA_RINGS:1}:{},
      uniforms:{glowColor:{value:new THREE.Color(color)},opacity:{value:0},ripplePhase,rippleStrength,ringProgress,ringSpacing,innerCone:{value:inner?1:0}},
      vertexShader:`#include <common>
        #include <logdepthbuf_pars_vertex>
        ${plumeWaves}
        varying vec3 plumePoint,plumeNormal,plumeToCamera;
        void main(){
          plumePoint=position;
          vec3 shapedPoint=position;
          #ifndef PLASMA_RINGS
            shapedPoint.xy*=1.+.72*innerCone*rippleStrength*exhaustWave(plumePoint);
          #endif
          vec4 viewPoint=modelViewMatrix*vec4(shapedPoint,1.);
          plumeNormal=normalMatrix*normal;
          plumeToCamera=-viewPoint.xyz;
          gl_Position=projectionMatrix*viewPoint;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader:`#include <logdepthbuf_pars_fragment>
        uniform vec3 glowColor;
        uniform float opacity,ringProgress,ringSpacing;
        ${plumeWaves}
        varying vec3 plumePoint,plumeNormal,plumeToCamera;
        void main(){
          #include <logdepthbuf_fragment>
          float along=plumePoint.z;
          float fade=1.-smoothstep(.08,1.,along);
          float facing=abs(dot(normalize(plumeNormal),normalize(plumeToCamera)));
          float feather=smoothstep(.02,.70,facing);
          #ifdef PLASMA_RINGS
            float ringStart=.15-.5*ringSpacing;
            float ringIndex=clamp(floor((along-ringStart)/ringSpacing-ringProgress+.5),0.,4.);
            float progress=ringIndex+ringProgress;
            float offset=along-(ringStart+progress*ringSpacing);
            float core=offset/.025;
            float halo=offset/.042;
            // Fade the outgoing ring and the incoming ring at opposite ends of the stream.
            float ringFade=smoothstep(0.,.22,progress)*(1.-smoothstep(4.78,5.,progress));
            float light=ringFade*(.72*exp(-core*core)+.28*exp(-halo*halo));
            fade=smoothstep(.035,.11,along)*(1.-smoothstep(.46,1.,along));
          #else
            float contrast=rippleStrength*mix(1.,2.25,innerCone);
            float light=1.+contrast*exhaustWave(plumePoint);
          #endif
          gl_FragColor=vec4(glowColor,opacity*fade*feather*light);
          #include <colorspace_fragment>
        }`,
      side:rings?THREE.DoubleSide:THREE.FrontSide,forceSinglePass:rings,
      transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false
    });
    const shell=new THREE.Mesh(inner?innerPlumeGeometry:plumeGeometry,material);
    shell.scale.set(radius,radius,length);plume.add(shell);
    return {material,strength};
  });
  // Lower the airframe over the existing ground-contact wheels to shorten the legs.
  for(const part of group.children)part.position.y-=.40;
  function rod(a,b,radius){const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),delta=end.clone().sub(start),part=add(group,new THREE.CylinderGeometry(radius,radius,delta.length(),10),steel,'Jet landing gear strut',start.clone().add(end).multiplyScalar(.5).toArray());part.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());return part;}
  const gearLegs=[];
  for(const [x,y,z,radius]of [[0,-1.81,-3.2,.25],[-1.15,-1.70,1.10,.36],[1.15,-1.70,1.10,.36]]){
    const pivot=new THREE.Group();pivot.name=x===0?'Nose gear pivot':x<0?'Left main gear pivot':'Right main gear pivot';pivot.position.set(x*.35,-1.05,z-.25);group.add(pivot);pivot.updateMatrixWorld(true);
    const strut=rod([x*.35,-1.05,z-.25],[x,y+.12,z],.055);pivot.attach(strut);

    const tire=add(group,new THREE.CylinderGeometry(radius,radius,.20,20),black,'Jet landing wheel',[x,y,z]);tire.rotation.z=Math.PI/2;wheels.push(tire);
    const hub=add(group,new THREE.CylinderGeometry(radius*.45,radius*.45,.211,16),steel,'Jet wheel hub',[x,y,z]);hub.rotation.z=Math.PI/2;pivot.attach(tire);pivot.attach(hub);const side=Math.sign(x),deployedPosition=pivot.position.clone(),stowOffset=new THREE.Vector3();
    if(x!==0){const folded=tire.position.clone().applyAxisAngle(new THREE.Vector3(0,0,1),side*52*Math.PI/180).add(deployedPosition);stowOffset.set(side*.45,-.55,z).sub(folded);}
    gearLegs.push({pivot,side,nose:x===0,deployedPosition,stowOffset});
  }
  const propeller=new THREE.Group();propeller.name='Jet engine reference';propeller.visible=false;group.add(propeller);
  const identity=point=>point.slice();
  const aircraft={group,propeller,flaps,ailerons,elevators,rudder,rudderAxis,wheels,bodyPoint:identity,reference:{wingPoint:identity,stabilizerPoint:identity,finPoint:identity},registration:tailCode+registrationNumber,
    floatFinish:{skin:plainPaint,hardware:steel},
    cameraSpan:15.5,chaseTargetHeight:-1.2,chaseTargetZ:-.8,chaseAimDrop:.08,cockpitEye:[-.18,.24,-2.85],pilotEye:[0,.80,-4.2],cockpitPitch:.25,cockpitFov:74,dashboardPose:{position:[0,-.72,-2.75],scale:[.78,.85,.75]}};
  let plumeExtent=0;
  applyJetCamouflage(group,exteriorPaint,finPaint);
  addAirframeWeathering(paint,[
    [[.68,-.15,-1.41],[.40,.22,.82],.20],
    [[.67,.12,4.22],[.45,.53,.75],.26],
  ]);
  addAirframeWeathering(plainPaint,[
    [[.43,0,4.90],[.55,.65,.65],.41],
  ]);
  addAircraftLights(aircraft,{tailLights:false,rearStrobeZ:4.63});
  aircraft.updateEngine=(throttle,speed=0,dt=0,onRunway=false)=>{
    const power=THREE.MathUtils.clamp(throttle,0,1);
    const step=Math.max(0,dt);
    ripplePhase.value=(ripplePhase.value+step*(6.5+power*4))%(2*Math.PI);
    // One ring travels five spacings from the nozzle to the fade-out point.
    ringProgress.value=(ringProgress.value+step*(5/45))%1;
    ringSpacing.value=THREE.MathUtils.lerp(.08,.16,power);
    rippleStrength.value=.10+power*.24;
    coreMaterial.emissiveIntensity=1.4+power*4.6;exhaustGlow.material.opacity=.7+power*.3;exhaustGlow.scale.setScalar(1.0+power*.45);
    exhaustHalo.material.opacity=.35+power*.30;exhaustHalo.scale.setScalar(1.5+power*.7);exhaustLight.intensity=.25+power*.75;
    if(power===0){
      plumeExtent=0;
      plume.position.z=nozzleExitZ-idleConeInset;
      plume.scale.z=idleConeLength;
      plume.visible=true;
      for(const {material,strength} of plumeLayers)material.uniforms.opacity.value=strength*.045;
      return;
    }
    plume.position.z=nozzleExitZ;
    const speedExtent=THREE.MathUtils.smoothstep(speed,18,180)*THREE.MathUtils.lerp(.08,1,power);
    const runwayExtent=onRunway?THREE.MathUtils.lerp(.24,.62,power):0;
    const targetExtent=Math.max(speedExtent,runwayExtent);
    plumeExtent=THREE.MathUtils.damp(plumeExtent,targetExtent,6,dt);
    plume.visible=plumeExtent>.015;
    if(plume.visible){
      plume.scale.z=3.75*plumeExtent;
      const ramp=THREE.MathUtils.smoothstep(plumeExtent,0,.25);
      const coneOpacity=.5*ramp*THREE.MathUtils.lerp(.2,1,power);
      for(const {material,strength} of plumeLayers)material.uniforms.opacity.value=strength*coneOpacity;
    }
  };
  let gearPosition=0,manualGear=null;
  const mustExtendGear=(onGround,height,verticalSpeed,kias,autoApproach=false)=>onGround||
    (kias<=JET.gearLimit&&(autoApproach||height<12&&verticalSpeed<0));
  aircraft.gearControl=(onGround,height,verticalSpeed,airborneTime,kias,autoApproach=false)=>{
    const mustExtend=mustExtendGear(onGround,height,verticalSpeed,kias,autoApproach);
    const retracting=!mustExtend&&(manualGear==='up'||(manualGear===null&&airborneTime>=JET.gearRetractDelay));
    return {direction:retracting?'down':'up',enabled:!mustExtend&&(!retracting||kias<=JET.gearLimit)};
  };
  aircraft.toggleGear=(...conditions)=>{
    const {direction,enabled}=aircraft.gearControl(...conditions);
    if(enabled)manualGear=direction;
  };
  aircraft.gearLegs=gearLegs;
  aircraft.updateGear=(dt,onGround,height=100,verticalSpeed=0,airborneTime=0,kias=0,autoApproach=false)=>{
    const mustExtend=mustExtendGear(onGround,height,verticalSpeed,kias,autoApproach);
    if(onGround||(mustExtend&&manualGear==='up'))manualGear=null;
    const extend=mustExtend||manualGear==='down';
    const target=extend?0:1,step=Math.max(0,dt);
    const retractStep=manualGear==='up'?step:Math.min(step,Math.max(0,airborneTime-JET.gearRetractDelay));
    gearPosition=onGround?0:THREE.MathUtils.damp(gearPosition,target,extend?4:2.5,extend?step:retractStep);
    if(Math.abs(gearPosition-target)<.001)gearPosition=target;
    const fold=THREE.MathUtils.smoothstep(gearPosition,0,.72),drawIn=THREE.MathUtils.smoothstep(gearPosition,.25,1);
    for(const leg of gearLegs){
      leg.pivot.position.copy(leg.deployedPosition);
      if(leg.nose)leg.pivot.rotation.x=-Math.PI/2*fold;
      else{leg.pivot.rotation.z=leg.side*52*Math.PI/180*fold;leg.pivot.position.addScaledVector(leg.stowOffset,drawIn);}
      // The complete assembly is enclosed by the airframe once its bay closes.
      leg.pivot.visible=gearPosition<1;
    }
    aircraft.gearPosition=gearPosition;
  };
  aircraft.updateGear(0,true);
  group.updateMatrixWorld(true);
  const below=new THREE.Vector3(0,-1,0),up=new THREE.Vector3(0,1,0);
  const underwingX=1.75,underwingZ=-.15,noseLightZ=-3.85;
  function undersideY(mesh,x,z){
    const hit=new THREE.Raycaster(new THREE.Vector3(x,-4,z),up).intersectObject(mesh,false)[0];
    return hit.point.y-.012;
  }
  const wingLightY=undersideY(group.getObjectByName('Right swept jet wing'),underwingX,underwingZ);
  const noseLightY=undersideY(hull,0,noseLightZ);
  return addLandingLights(aircraft,'Jet landing light beams',[
    {name:'Left jet underwing light',point:[-underwingX,wingLightY,underwingZ],facing:below,radius:.078,down:8,yaw:-3,power:4500},
    {name:'Right jet underwing light',point:[underwingX,wingLightY,underwingZ],facing:below,radius:.078,down:8,yaw:3,power:4500},
    {name:'Jet nose light',point:[0,noseLightY,noseLightZ],facing:below,radius:.085,down:7,power:5500}
  ]);
}

