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

function makeVisorReflection(){
  const width=128,height=64,pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5)/width,v=(y+.5)/height;
    const sky=THREE.MathUtils.smoothstep(v,.49,.82);
    const horizon=Math.exp(-Math.pow((v-.56)/.045,2));
    const highlight=Math.exp(-Math.pow((u-.25)/.16,2)-Math.pow((v-.67)/.09,2));
    const canopyRim=Math.exp(-Math.pow((v-.38)/.045,2));
    const light=Math.min(246,25+34*sky+164*horizon+113*highlight+178*canopyRim);
    const offset=(y*width+x)*4;
    pixels[offset]=light;
    pixels[offset+1]=light+3*sky;
    pixels[offset+2]=light+9*sky;
    pixels[offset+3]=255;
  }
  const reflection=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
  reflection.mapping=THREE.EquirectangularReflectionMapping;
  reflection.colorSpace=THREE.SRGBColorSpace;
  reflection.needsUpdate=true;
  return reflection;
}

function addJetPilot(parent,seatPosition,controlGrips){
  const pilot=new THREE.Group();pilot.name='Fast-Cessna pilot';parent.add(pilot);
  pilot.position.fromArray(seatPosition);
  const pitchAxis=new THREE.Vector3(1,0,0);
  function reclineAt(container,name,pivot,angle){
    const joint=new THREE.Group();joint.name=name;container.add(joint);
    joint.rotation.x=angle;
    joint.position.copy(pivot).sub(pivot.clone().applyAxisAngle(pitchAxis,angle));
    joint.updateMatrix();
    return joint;
  }
  const backrest=reclineAt(pilot,'Reclined seat and upper body',new THREE.Vector3(0,.24,-2.29),.17);
  const head=reclineAt(backrest,'Pilot head',new THREE.Vector3(0,.557,-2.247),-.07);
  head.position.y+=.052;
  head.position.z+=.018;
  head.updateMatrix();
  const material=(color,roughness,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const suit=material(0x565c43,.91),vest=material(0x66664d,.85),webbing=material(0x79857c,.90);
  const restraintWebbing=material(0x505a54,.90);
  webbing.side=restraintWebbing.side=THREE.DoubleSide;
  const gloves=material(0x262b2e,.75),helmet=material(0x283238,.33,.20);
  const rubber=material(0x151a1c,.69),hardware=material(0x909391,.42,.65);
  const amber=new THREE.MeshPhysicalMaterial({color:0xb87718,emissive:0x352008,emissiveIntensity:.24,
    roughness:.19,metalness:.38,clearcoat:.65,clearcoatRoughness:.14,envMap:makeVisorReflection(),envMapIntensity:.72});
  const sphere=new THREE.SphereGeometry(1,24,16);
  const torsoGeometry=sphere.clone(),torsoPositions=torsoGeometry.attributes.position;
  for(let i=0;i<torsoPositions.count;i++){
    const x=torsoPositions.getX(i),y=torsoPositions.getY(i);
    torsoPositions.setX(i,Math.sign(x)*Math.pow(Math.abs(x),.78));
    torsoPositions.setY(i,Math.sign(y)*Math.pow(Math.abs(y),.86));
  }
  torsoGeometry.computeVertexNormals();
  const up=new THREE.Vector3(0,1,0),forward=new THREE.Vector3(0,0,1);
  function part(name,geometry,finish,position,scale=[1,1,1],container=pilot){
    const mesh=new THREE.Mesh(geometry,finish);mesh.name=name;
    mesh.position.fromArray(position);mesh.scale.fromArray(scale);
    mesh.castShadow=mesh.receiveShadow=true;container.add(mesh);return mesh;
  }
  const ball=(name,position,scale,finish,container)=>part(name,sphere,finish,position,scale,container);
  function fabricBetween(name,a,b,width,depth,finish){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),axis=end.clone().sub(start);
    const length=axis.length(),middle=start.lerp(end,.5).toArray();
    const mesh=ball(name,middle,[width,length*.62,depth],finish);
    mesh.quaternion.setFromUnitVectors(up,axis.normalize());
  }
  const limbAxis=new THREE.Vector3();
  function poseSleeve(mesh,start,end){
    limbAxis.subVectors(end,start);
    mesh.position.copy(start);
    mesh.scale.y=limbAxis.length();
    mesh.quaternion.setFromUnitVectors(up,limbAxis.normalize());
  }
  function sleeve(name,a,b,profile,finish){
    const section=profile.map(([distance,radius])=>new THREE.Vector2(radius,distance));
    const geometry=new THREE.LatheGeometry(section,20).scale(1,1,.82);
    const mesh=part(name,geometry,finish,a);
    poseSleeve(mesh,new THREE.Vector3(...a),new THREE.Vector3(...b));
    return mesh;
  }
  const upperSleeve=[[0,.059],[.12,.068],[.30,.065],[.48,.060],[.63,.051],[.78,.052],[.85,.047],[1,.042]];
  const forearmSleeve=[[0,.042],[.11,.051],[.24,.046],[.39,.048],[.56,.041],[.72,.037],[.86,.032],[1,.029]];
  function strap(name,points,width,across,container){
    const curve=new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(...point)));
    const positions=[],indices=[],steps=18;
    for(let i=0;i<=steps;i++){
      const t=i/steps,center=curve.getPoint(t),tangent=curve.getTangent(t);
      const edge=across.clone().addScaledVector(tangent,-across.dot(tangent)).normalize().multiplyScalar(width/2);
      positions.push(...center.clone().sub(edge).toArray(),...center.add(edge).toArray());
      if(i<steps){
        const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    part(name,geometry,restraintWebbing,[0,0,0],undefined,container);
  }

  const torso=part('Flight suit torso',torsoGeometry,suit,[0,.390,-2.231],[.175,.187,.105],backrest);
  torso.rotation.x=.09;
  ball('Survival vest',[0,.398,-2.311],[.148,.132,.056],vest,backrest);
  const hipZ=-2.233;
  ball('Flight suit hip',[0,.236,hipZ],[.151,.087,.120],suit);
  ball('Flight suit collar',[0,.532,-2.239],[.081,.036,.077],vest,backrest);
  const neckSeal=part('Helmet neck seal',new THREE.CylinderGeometry(.043,.054,.092,20),material(0x333a37,.77),
    [0,.582,-2.235],undefined,backrest);
  const forearmShortening=.20;
  let updateRightArm;
  for(const [index,side] of [-1,1].entries()){
    const hand=controlGrips[index].map((value,axis)=>value-seatPosition[axis]);
    const elbow=side<0?[-.177,.237,-2.273]:[.198,.262,-2.421];
    const palm=side<0?hand:[hand[0]+.020,hand[1]+.003,hand[2]+.020];
    const wrist=[palm[0],palm[1]+.016,palm[2]+.043];
    const fittedElbow=new THREE.Vector3(...elbow).lerp(new THREE.Vector3(...wrist),forearmShortening).toArray();
    const knee=[side*.104,.205,-2.72];
    const shoulder=new THREE.Vector3(side*.137,.495,-2.224).applyMatrix4(backrest.matrix).toArray();
    const upperArm=sleeve('Shaped upper flight suit sleeve',shoulder,fittedElbow,upperSleeve,suit);
    const forearm=sleeve('Tapered flight suit forearm',fittedElbow,wrist,forearmSleeve,suit);
    const cuff=sleeve('Flight suit wrist cuff',wrist,palm,[[0,.031],[.42,.032],[.90,.027],[1,.026]],webbing);
    if(side<0){
      ball('Flight glove',hand,[.035,.037,.054],gloves);
    }else{
      const grasp=new THREE.Group();
      grasp.name='Flight glove';
      grasp.position.fromArray(hand);
      pilot.add(grasp);
      ball('Right glove palm',[.020,.003,.020],[.026,.030,.028],gloves,grasp);
      // The fingers curl around the forward face of the vertical grip.
      for(const y of [.021,.007,-.007,-.021]){
        const finger=new THREE.CatmullRomCurve3([
          [.027,y,.020],[.027,y,-.008],[.009,y,-.026],[-.015,y,-.022],
        ].map(point=>new THREE.Vector3(...point)));
        part('Right glove finger',new THREE.TubeGeometry(finger,12,.0075,8),gloves,[0,0,0],undefined,grasp);
        ball('Right glove fingertip',[-.015,y,-.022],[.0075,.0075,.0075],gloves,grasp);
      }
      const thumb=new THREE.CatmullRomCurve3([
        [.008,.021,.028],[-.012,.029,.025],[-.025,.027,.011],[-.026,.017,-.004],
      ].map(point=>new THREE.Vector3(...point)));
      part('Right glove thumb',new THREE.TubeGeometry(thumb,12,.009,8),gloves,[0,0,0],undefined,grasp);
      ball('Right glove thumb tip',[-.026,.017,-.004],[.009,.009,.009],gloves,grasp);
      const restHand=new THREE.Vector3(...hand),restElbow=new THREE.Vector3(...elbow);
      const shoulderPoint=new THREE.Vector3(...shoulder);
      const palmOffset=new THREE.Vector3(...palm).sub(restHand);
      const cuffLength=new THREE.Vector3(...wrist).distanceTo(new THREE.Vector3(...palm));
      const elbowPoint=new THREE.Vector3(),wristPoint=new THREE.Vector3(),palmPoint=new THREE.Vector3();
      updateRightArm=(gripOffset,gripRotation)=>{
        grasp.position.copy(restHand).add(gripOffset);
        grasp.quaternion.copy(gripRotation);
        elbowPoint.copy(restElbow).addScaledVector(gripOffset,.32);
        palmPoint.copy(palmOffset).applyQuaternion(gripRotation).add(grasp.position);
        // Keep the wrist on the elbow-to-palm line while the glove follows the stick.
        wristPoint.lerpVectors(palmPoint,elbowPoint,cuffLength/palmPoint.distanceTo(elbowPoint));
        elbowPoint.lerp(wristPoint,forearmShortening);
        poseSleeve(upperArm,shoulderPoint,elbowPoint);
        poseSleeve(forearm,elbowPoint,wristPoint);
        poseSleeve(cuff,wristPoint,palmPoint);
      };
      updateRightArm(new THREE.Vector3(),new THREE.Quaternion());
    }
    fabricBetween('Flight suit thigh',[side*.092,.226,hipZ+.014],knee,.087,.075,suit);
    fabricBetween('Flight suit shin',knee,[side*.112,.051,-2.94],.060,.059,suit);
    ball('Flight boot',[side*.112,.035,-2.955],[.057,.041,.109],gloves);
    const pad=ball('Padded shoulder harness',[side*.085,.413,-2.36],[.038,.104,.026],vest,backrest);
    pad.rotation.z=side*.14;
    const shoulderAnchor=[side*.112,.538,-2.128];
    part('Shoulder belt seat anchor',new THREE.BoxGeometry(.054,.039,.020),hardware,shoulderAnchor,undefined,backrest);
    strap('Shoulder restraint webbing',[
      shoulderAnchor,[side*.113,.541,-2.224],[side*.106,.499,-2.330],
      [side*.102,.445,-2.397],[side*.100,.370,-2.397],[side*.090,.327,-2.393],
    ],.041,pitchAxis,backrest);
    part('Shoulder belt adjuster',new THREE.BoxGeometry(.049,.038,.013),rubber,[side*.102,.444,-2.400],undefined,backrest);
    for(const y of [.451,.437]){
      part('Shoulder belt adjuster bar',new THREE.BoxGeometry(.049,.010,.014),hardware,
        [side*.102,y,-2.408],undefined,backrest);
    }
    const lapAnchor=[side*.186,.178,-2.212];
    part('Lap belt seat anchor',new THREE.BoxGeometry(.022,.033,.041),hardware,lapAnchor);
    strap('Lap restraint webbing',[
      lapAnchor,[side*.156,.244,-2.328],[side*.098,.281,-2.420],[side*.012,.274,-2.501],
    ],.047,up);
  }
  const lapRelease=part('Center harness release',new THREE.CylinderGeometry(.028,.031,.017,24),
    hardware,[0,.274,-2.512]);
  lapRelease.rotation.x=Math.PI/2;
  part('Harness release lever',new THREE.BoxGeometry(.032,.012,.011),rubber,[0,.277,-2.523]);

  ball('Helmet shell',[0,.662,-2.247],[.112,.122,.123],helmet,head);
  for(const side of [-1,1]){
    ball('Helmet ear housing',[side*.104,.645,-2.243],[.026,.048,.053],rubber,head);
    ball('Visor hinge',[side*.112,.673,-2.271],[.014,.019,.022],hardware,head);
  }
  const seal=new THREE.SphereGeometry(1,32,12,Math.PI*1.105,Math.PI*.79,Math.PI*.385,.70);
  part('Visor seal',seal,rubber,[0,.662,-2.251],[.116,.124,.127],head);
  const visor=new THREE.SphereGeometry(1,32,12,Math.PI*1.13,Math.PI*.74,Math.PI*.406,.60);
  part('Amber helmet visor',visor,amber,[0,.662,-2.251],[.118,.125,.130],head);
  ball('Oxygen mask',[0,.595,-2.351],[.061,.049,.045],rubber,head);
  ball('Oxygen mask valve',[0,.574,-2.383],[.023,.021,.021],hardware,head);
  const hosePath=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,.569,-2.394).applyMatrix4(head.matrix),
    new THREE.Vector3(.016,.546,-2.401),new THREE.Vector3(.048,.484,-2.421),
    new THREE.Vector3(.056,.395,-2.406),new THREE.Vector3(.024,.351,-2.384),
  ]);
  const hose=part('Oxygen hose',new THREE.TubeGeometry(hosePath,30,.011,9),rubber,[0,0,0],undefined,backrest);
  const hosePositions=hose.geometry.attributes.position,hoseUv=hose.geometry.attributes.uv;
  const restHose=hosePositions.array.slice();
  const hoseMotion=t=>1-THREE.MathUtils.smoothstep(t,0,.68);
  const rib=new THREE.TorusGeometry(.0113,.002,6,12),hoseRibs=[];
  for(let i=1;i<19;i++){
    const t=i/19,center=hosePath.getPointAt(t);
    const ring=part('Oxygen hose rib',rib,gloves,center.toArray(),undefined,backrest);
    ring.quaternion.setFromUnitVectors(forward,hosePath.getTangentAt(t));
    hoseRibs.push({ring,center,motion:hoseMotion(t)});
  }
  const restHead=head.position.clone(),restNeck=neckSeal.position.clone();
  function updateHead(shift,drop,press){
    head.position.copy(restHead);
    head.position.x+=shift;
    head.position.y-=drop;
    head.position.z+=press;
    limbAxis.set(shift,.092-drop,press);
    neckSeal.position.set(restNeck.x+shift/2,restNeck.y-drop/2,restNeck.z+press/2);
    neckSeal.scale.y=limbAxis.length()/.092;
    neckSeal.quaternion.setFromUnitVectors(up,limbAxis.normalize());
    // The mask end follows the head while the vest end stays anchored.
    for(let i=0;i<hosePositions.count;i++){
      const motion=hoseMotion(hoseUv.getX(i)),offset=i*3;
      hosePositions.setXYZ(i,restHose[offset]+shift*motion,restHose[offset+1]-drop*motion,restHose[offset+2]+press*motion);
    }
    hosePositions.needsUpdate=true;
    for(const {ring,center,motion} of hoseRibs){
      ring.position.set(center.x+shift*motion,center.y-drop*motion,center.z+press*motion);
    }
  }
  return {pilot,backrest,updateRightArm,updateHead};
}

export function makeJetAircraft(){
  const group=new THREE.Group();group.name='Swept-wing jet';group.userData.livery='jet';group.rotation.order='YXZ';
  const below=new THREE.Vector3(0,-1,0),up=new THREE.Vector3(0,1,0);
  const paint=new THREE.MeshStandardMaterial({color:0x929fa8,roughness:.48,metalness:.21});
  const darkPaint=new THREE.MeshStandardMaterial({color:0x525f69,roughness:.53,metalness:.19});
  const plainPaint=paint.clone(),plainDarkPaint=darkPaint.clone();
  const controlPaint=paint.clone(),finPaint=paint.clone(),nosePaint=plainDarkPaint.clone();
  nosePaint.color.setHex(0x8799a8);
  const exteriorPaint=new Set([paint,darkPaint,controlPaint,finPaint]);
  const steel=new THREE.MeshStandardMaterial({color:0x66737a,roughness:.32,metalness:.8});
  const black=new THREE.MeshStandardMaterial({color:0x101719,roughness:.90});
  const canopyOpacity=.53;
  const glass=new THREE.MeshPhysicalMaterial({color:0x223744,roughness:.15,clearcoat:.76,
    clearcoatRoughness:.12,side:THREE.DoubleSide,transparent:true,depthWrite:false,opacity:canopyOpacity});
  glass.userData.exteriorOpacity=canopyOpacity;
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
  loft([[-7.2,.021,.022,-.25],[-7.13,.051,.043,-.247],[-6.96,.096,.078,-.24],
    [-6.64,.162,.132,-.226],[-6.28,.247,.198,-.205],[-5.72,.365,.296,-.175],[-5,.48,.40,-.16]],
  plainDarkPaint,'Pointed jet nose',nosePaint,1);
  const probeProfile=[[0,-.36],[.004,-.35],[.008,-.29],[.014,-.05],[.022,.08],[0,.08]];
  const probe=new THREE.LatheGeometry(probeProfile.map(([radius,offset])=>new THREE.Vector2(radius,offset)),16);
  probe.rotateX(Math.PI/2);
  add(group,probe,steel,'Jet nose probe',[0,-.25,-7.2]);
  const fuselageStations=[[-5,.48,.40,-.16],[-4.2,.62,.48,-.12],[-3.5,.75,.60,-.12],[-2.5,.83,.72,-.08],
    [-1.45,.90,.82,-.06],[0,.94,.85,-.09],[2.6,.815,.81,-.09],[3.5,.78,.80,-.09],
    [4.15,.76,.70,-.09],[4.55,.74,.57,-.09],[5.10,.73,.43,-.09]];
  const hull=loft(fuselageStations,paint,'Jet fuselage',plainPaint);
  const gearBays=[
    {x:0,z:-2.97,halfWidth:.195,halfLength:.58,split:true},
    {x:-.49,z:1.14,halfWidth:.21,halfLength:.46},
    {x:.49,z:1.14,halfWidth:.21,halfLength:.46},
  ];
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
      if(abs(jetSkinPosition.x)<canopyWidth-.038 && jetSkinPosition.y>mix(.12,.05,jetCabinView))discard;
      if(jetSkinPosition.y<-.28 && (${gearBays.map(({x,z,halfWidth,halfLength})=>
        `(abs(jetSkinPosition.x-(${x.toFixed(3)}))<${(halfWidth-.008).toFixed(3)} && abs(jetSkinPosition.z-(${z.toFixed(3)}))<${(halfLength-.008).toFixed(3)})`).join(' || ')}))discard;
    `);
  };
  paint.customProgramCacheKey=()=> 'jet-open-cockpit-and-gear-bays';
  const sections=[];
  for(let i=0;i<canopyProfile.length-1;i++)for(let j=0;j<8;j++)sections.push(canopyProfile[i].map((v,k)=>THREE.MathUtils.lerp(v,canopyProfile[i+1][k],j/8)));
  sections.push(canopyProfile.at(-1));
  function canopySkin(profile,inset=0){
    const positions=[],indices=[],arcSteps=24;
    for(const [z,width,base,top]of profile)for(let j=0;j<=arcSteps;j++){
      const angle=j/arcSteps*Math.PI;
      positions.push((width-inset)*Math.cos(angle),base+(top-base)*Math.sin(angle)+.008-inset,z);
    }
    for(let i=0;i<profile.length-1;i++)for(let j=0;j<arcSteps;j++){
      const a=i*(arcSteps+1)+j,b=a+arcSteps+1;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    return geometry;
  }
  const canopy=add(group,canopySkin(sections),glass,'Jet flush canopy');
  canopy.userData.glazing=true;canopy.castShadow=false;
  const rim=[...sections.map(([z,w,y])=>new THREE.Vector3(w,y+.008,z)),...sections.slice().reverse().map(([z,w,y])=>new THREE.Vector3(-w,y+.008,z))];rim.push(rim[0].clone());
  hull.updateMatrixWorld(true);const sillPositions=[],sillIndices=[];
  for(let i=0;i<rim.length;i++){
    const point=rim[i],hit=new THREE.Raycaster(new THREE.Vector3(point.x,3,point.z),new THREE.Vector3(0,-1,0)).intersectObject(hull,false)[0];
    sillPositions.push(point.x,point.y,point.z,point.x,Math.min(point.y-.005,(hit?.point.y??.10)-.005),point.z);
    if(i<rim.length-1){const a=i*2;sillIndices.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  const sill=new THREE.BufferGeometry();sill.setAttribute('position',new THREE.Float32BufferAttribute(sillPositions,3));sill.setIndex(sillIndices);sill.computeVertexNormals();add(group,sill,paint,'Fitted canopy saddle');
  add(group,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim),128,.018,8,true),darkPaint,'Canopy rim');
  const [frameZ,frameWidth,frameBase,frameTop]=sections.reduce((nearest,section)=>
    Math.abs(section[0]+3.84)<Math.abs(nearest[0]+3.84)?section:nearest);
  const windscreenFrame=Array.from({length:25},(_,i)=>{
    const theta=i*Math.PI/24;
    return new THREE.Vector3(frameWidth*Math.cos(theta),frameBase+(frameTop-frameBase)*Math.sin(theta)+.012,frameZ);
  });
  add(group,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(windscreenFrame),40,.021,8),plainDarkPaint,'Windscreen frame');
  const cockpitTrim=new THREE.MeshStandardMaterial({color:0x262d30,roughness:.78});
  const seatCushion=new THREE.MeshStandardMaterial({color:0x414536,roughness:.86});
  function cockpitPad(width,height,depth,radius){
    const x=width/2,y=height/2,r=radius,shape=new THREE.Shape();
    shape.moveTo(-x+r,-y);shape.lineTo(x-r,-y);shape.quadraticCurveTo(x,-y,x,-y+r);
    shape.lineTo(x,y-r);shape.quadraticCurveTo(x,y,x-r,y);
    shape.lineTo(-x+r,y);shape.quadraticCurveTo(-x,y,-x,y-r);
    shape.lineTo(-x,-y+r);shape.quadraticCurveTo(-x,-y,-x+r,-y);
    return new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:.009,bevelThickness:.009,
      bevelSegments:3,curveSegments:8}).translate(0,0,-depth/2);
  }
  add(group,new THREE.BoxGeometry(.76,.05,1.88),cockpitTrim,'Jet cockpit floor',[0,-.41,-2.77]);
  add(group,cockpitPad(.54,.19,.13,.04),cockpitTrim,'Forward instrument coaming',[0,.185,-4.22]);
  const [wallZ,wallWidth,wallSill,wallCrown]=sections.reduce((nearest,section)=>
    Math.abs(section[0]+2.48)<Math.abs(nearest[0]+2.48)?section:nearest);
  const wall=new THREE.Shape();
  wall.moveTo(-wallWidth*.88,-.45);wall.lineTo(wallWidth*.88,-.45);
  const wallRim=Array.from({length:33},(_,i)=>{
    const theta=i*Math.PI/32;
    const x=(wallWidth-.008)*Math.cos(theta),y=wallSill+.004+(wallCrown-wallSill)*Math.sin(theta);
    wall.lineTo(x,y);
    return new THREE.Vector3(x,y,wallZ);
  });
  wall.closePath();
  const wallFinish=cockpitTrim.clone();wallFinish.side=THREE.DoubleSide;
  add(group,new THREE.ShapeGeometry(wall),wallFinish,'Full cockpit rear bulkhead',[0,0,wallZ]);
  add(group,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wallRim),48,.009,8),cockpitTrim,'Rear bulkhead rim');
  add(group,canopySkin(sections.filter(([z])=>z>=wallZ),.010),wallFinish,'Opaque fairing behind rear bulkhead');
  const pilotPosition=[0,-.073,-.83],controlGrips=[[-.263,.157,-3.525],[0,.235,-3.51]];
  const {pilot,backrest,updateRightArm,updateHead}=addJetPilot(group,pilotPosition,controlGrips);
  add(pilot,cockpitPad(.37,.46,.10,.05).rotateX(-Math.PI/2),seatCushion,'Pilot seat cushion',[0,.16,-2.24]);
  const seatBack=add(backrest,cockpitPad(.38,.42,.104,.049),seatCushion,'Pilot seat back',[0,.38,-2.093]);
  seatBack.rotation.x=.11;
  add(backrest,cockpitPad(.35,.17,.053,.047),seatCushion,'Padded shoulder support',[0,.491,-2.124]);
  add(backrest,cockpitPad(.24,.136,.125,.035),cockpitTrim,'Pilot headrest',[0,.655,-2.071]);
  add(backrest,cockpitPad(.212,.088,.086,.031),seatCushion,'Upper pilot head support',[0,.748,-2.072]);
  // The exterior instrument cover sits above the pilot's shins.
  const instrumentCover=add(pilot,cockpitPad(.44,.59,.072,.060).rotateX(-Math.PI/2),cockpitTrim,
    'Forward instrument cover',[0,.218-pilotPosition[1],-3.93-pilotPosition[2]]);
  instrumentCover.rotation.x=.08;
  const sideControls=new THREE.Group();sideControls.name='Fast-Cessna side controls';group.add(sideControls);
  const leftConsole=cockpitPad(.132,.65,.065,.032).rotateX(-Math.PI/2);
  const consoleZ=-3.47;
  add(sideControls,leftConsole,cockpitTrim,'Left throttle console',[-.263,.007,consoleZ]);
  add(sideControls,leftConsole.clone(),cockpitTrim,'Right switch console',[.263,.007,consoleZ]);
  const [tx,,tz]=controlGrips[0];
  const leverCurve=new THREE.CatmullRomCurve3([
    [tx,.043,tz-.075],[tx,.100,tz-.046],controlGrips[0],
  ].map(point=>new THREE.Vector3(...point)));
  add(sideControls,new THREE.TubeGeometry(leverCurve,14,.014,10),steel,'Throttle lever');
  const throttle=add(sideControls,new THREE.CylinderGeometry(.024,.024,.076,14),black,'Left throttle grip',controlGrips[0]);
  throttle.rotation.z=Math.PI/2;
  const stickPivot=new THREE.Vector3(0,-.155,-3.55);
  add(sideControls,cockpitPad(.17,.18,.032,.015).rotateX(-Math.PI/2),cockpitTrim,
    'Center joystick mounting plate',[stickPivot.x,stickPivot.y-.027,stickPivot.z]);
  const bootProfile=[[0,-.019],[.066,-.019],[.066,-.006],[.052,.005],[.057,.010],
    [.043,.024],[.048,.029],[.033,.046],[.036,.051],[.021,.068],[0,.068]];
  const boot=new THREE.LatheGeometry(bootProfile.map(([r,y])=>new THREE.Vector2(r,y)),24);
  add(sideControls,boot,black,'Center joystick rubber boot',stickPivot.toArray());

  const centerStick=new THREE.Group();
  centerStick.name='Center flight joystick';
  centerStick.position.copy(stickPivot);
  sideControls.add(centerStick);
  const restGrip=new THREE.Vector3(...controlGrips[1]);
  const gripPoint=restGrip.clone().sub(stickPivot);
  const shaftTop=gripPoint.clone().add(new THREE.Vector3(0,-.051,0));
  const shaft=add(centerStick,new THREE.CylinderGeometry(.013,.016,shaftTop.length(),16),steel,
    'Center joystick shaft',shaftTop.clone().multiplyScalar(.5).toArray());
  shaft.quaternion.setFromUnitVectors(up,shaftTop.normalize());
  const gripProfile=[[0,-.056],[.024,-.056],[.026,-.047],[.020,-.033],[.019,.020],
    [.024,.037],[.029,.051],[.026,.061],[.016,.065],[0,.065]];
  const gripGeometry=new THREE.LatheGeometry(gripProfile.map(([r,y])=>new THREE.Vector2(r,y)),24);
  const stickGrip=add(centerStick,gripGeometry,black,'Center joystick grip',gripPoint.toArray());
  const switchHat=add(stickGrip,new THREE.CylinderGeometry(.011,.013,.010,12),steel,
    'Joystick thumb switch',[-.008,.064,.010]);
  switchHat.rotation.x=.15;
  const buttonFinish=new THREE.MeshStandardMaterial({color:0x9e3528,roughness:.64});
  add(stickGrip,new THREE.SphereGeometry(.008,12,8).scale(1,.5,1),buttonFinish,
    'Joystick top button',[.013,.060,-.008]);
  for(const side of [-1,1]){
    for(const z of [consoleZ-.30,consoleZ-.24])add(sideControls,new THREE.CylinderGeometry(.012,.016,.015,10),steel,
      'Side console knob',[side*.267,.047,z]);
  }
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
    add(group,roundedWingGeometry([[side*.65,-1.94],[side*.95,-1.76],[side*1.40,-1.34],[side*wingTip,1.55],
      [side*wingTip,hingeZ(wingTip)],[side*.75,.85],[side*.65,.70]],wingThickness,.27),
    paint,side<0?'Left swept jet wing':'Right swept jet wing',[0,-.28,0]);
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
    const label=side<0?'Left':'Right';
    const cx=side*.79,cy=-.235,mouthZ=-2.72,shape=new THREE.Shape();
    shape.absellipse(cx,cy,.30,.37,0,Math.PI*2,false,0);
    const hole=new THREE.Path();hole.absellipse(cx,cy,.272,.339,0,Math.PI*2,true,0);shape.holes.push(hole);
    add(group,new THREE.ExtrudeGeometry(shape,{depth:.035,bevelEnabled:true,bevelSize:.008,
      bevelThickness:.010,bevelSegments:3,curveSegments:32}),plainDarkPaint,label+' jet intake lip',[0,0,mouthZ]);
    const backX=side*.80,backY=cy+.045,backZ=-2.19,backWidth=.213,backHeight=.252;
    const back=new THREE.Shape();back.absellipse(backX,backY,backWidth,backHeight,0,Math.PI*2,false,0);
    add(group,new THREE.ShapeGeometry(back,32),new THREE.MeshBasicMaterial({color:0x080d10,side:THREE.DoubleSide}),
      label+' recessed jet intake',[0,0,backZ]);
    const angles=Array.from({length:48},(_,i)=>i*Math.PI/24);
    function intakeSurface(rings){
      const vertices=rings.flat(2),indices=[],count=angles.length;
      for(let ring=0;ring<rings.length-1;ring++)for(let j=0;j<count;j++){
        const next=(j+1)%count,a=ring*count+j,b=a+count,c=ring*count+next,d=c+count;
        indices.push(a,c,b,c,d,b);
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geometry.setIndex(indices);geometry.computeVertexNormals();
      return geometry;
    }
    const ellipse=(x,y,z,rx,ry)=>angles.map(angle=>[x+rx*Math.cos(angle),y+ry*Math.sin(angle),z]);
    const duct=intakeSurface([ellipse(cx,cy,mouthZ+.012,.271,.338),ellipse(cx,cy+.026,-2.56,.242,.282),
      ellipse(backX,backY,backZ,backWidth,backHeight)]);
    add(group,duct,new THREE.MeshStandardMaterial({color:0x252c30,metalness:.14,roughness:.79,side:THREE.DoubleSide}),
      label+' jet intake duct');
    // Feather the outboard lip into the wing root and bury the inboard edge in the hull.
    const ray=new THREE.Raycaster(),inward=new THREE.Vector3(-side,0,0);
    const housing=intakeSurface([ellipse(cx,cy,mouthZ+.031,.30,.37),...[[-2.47,.27],[-2.11,.23],
      [-1.69,.152],[-1.27,.075],[-.86,.024],[-.52,-.008]].map(([z,bulge])=>
      angles.map(angle=>{
        const y=cy+.37*Math.sin(angle);
        ray.set(new THREE.Vector3(side*3,y,z),inward);
        const skin=Math.abs(ray.intersectObject(hull,false)[0]?.point.x??.8);
        return [side*(skin+bulge*side*Math.cos(angle)-.006),y,z];
      }))]);
    const housingPaint=paint.clone();housingPaint.side=THREE.DoubleSide;
    paintIntakeWarning(housing,housingPaint,side);exteriorPaint.add(housingPaint);
    add(group,housing,housingPaint,label+' side intake housing');
  }
  const engineX=-.385,engineCenterY=-.09,engineScale=.64,nozzleZ=5.34;
  const nozzleFinish=new THREE.MeshStandardMaterial({color:0x55565b,roughness:.46,metalness:.68});
  const nozzle=add(group,createJetNozzleGeometry().scale(engineScale,engineScale,1),nozzleFinish,
    'Jet exhaust nozzle',[engineX,engineCenterY,nozzleZ]);
  const petals=new THREE.Group();
  petals.name='Overlapping exhaust nozzle petals';petals.position.copy(nozzle.position);group.add(petals);
  const petalFinishes=[0x68636a,0x766457,0x5f676c,0x716b64].map(color=>
    new THREE.MeshStandardMaterial({color,roughness:.46,metalness:.66,side:THREE.DoubleSide}));
  const petalCount=16;
  for(let i=0;i<petalCount;i++){
    const step=2*Math.PI/petalCount,theta=i*step,positions=[];
    for(const [z,radius,inset] of [[-.21,.361,.012],[.012,.357,.016],[.232,.350,.024]]){
      for(const angle of [theta+inset,theta+step-inset])positions.push(radius*Math.cos(angle),radius*Math.sin(angle),z);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex([0,1,2,1,3,2,2,3,4,3,5,4]);geometry.computeVertexNormals();
    add(petals,geometry,petalFinishes[i%petalFinishes.length],'Heat-tinted nozzle petal');
  }
  const engineFairing=[[4.07,.19,.25,-.09],[4.32,.27,.34,-.09],[4.63,.325,.371,-.09],
    [4.90,.358,.381,-.09],[5.14,.36,.36,-.09]];
  // Merge the two engine fairings into the fuselage behind the tail surfaces.
  for(const side of [-1,1]){
    const mount=loft(engineFairing,plainPaint,(side<0?'Left':'Right')+' exhaust fairing');
    mount.position.x=side*Math.abs(engineX);
  }
  for(const side of [-1,1]){
    addPanelFasteners(hull,'Wing root access fasteners',
      [-.05,.18,.40,.63,.85,1.08].map(z=>[0,-.29,z]),[side,0,0],.018);
    addPanelFasteners(hull,'Exhaust fairing access fasteners',
      [4.39,4.54,4.69,4.84,4.99].map(z=>[0,.12,z]),[side,0,0],.018);
  }
  const exhaustInterior=add(group,new THREE.CircleGeometry(.425*engineScale,40),
    new THREE.MeshBasicMaterial({color:0x141519,side:THREE.DoubleSide}),'Jet exhaust interior',[engineX,engineCenterY,5.145]);
  const coreMaterial=createJetCoreMaterial();
  const idleEmber=new THREE.Color(0xca5426),hotCore=new THREE.Color(0xffb678);
  coreMaterial.color.setHex(0x211814);coreMaterial.emissive.copy(idleEmber);coreMaterial.emissiveIntensity=.18;
  const ripplePhase={value:0},rippleStrength={value:.10};
  const ringProgress={value:.5},ringSpacing={value:.08};
  const engineCore=add(group,new THREE.CircleGeometry(.27*engineScale,40),coreMaterial,
    'Jet engine core',[engineX,engineCenterY,5.166]);
  const coreGlow=createJetCoreGlow();
  coreGlow.position.set(engineX,engineCenterY,5.176);
  coreGlow.scale.setScalar(engineScale);coreGlow.material.color.setHex(0xff8d46);coreGlow.material.opacity=.07;
  group.add(coreGlow);
  const centerbodyProfile=[[.145,0],[.141,.012],[.014,.202],[.008,.209],[0,.211]];
  const centerbodyGeometry=new THREE.LatheGeometry(centerbodyProfile.map(p=>new THREE.Vector2(...p)),48);
  centerbodyGeometry.rotateX(Math.PI/2);
  centerbodyGeometry.scale(.95,.95,.69);
  const centerbodyMaterial=new THREE.MeshStandardMaterial({color:0x53473f,roughness:.41,metalness:.68});
  const centerbody=add(group,centerbodyGeometry,centerbodyMaterial,'Jet exhaust centerbody',[engineX,engineCenterY,5.166]);
  function exhaustSprite(name,color,opacity,scale,z){
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color,transparent:true,opacity,
      blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
    glow.name=name;glow.position.set(engineX,engineCenterY,z);glow.scale.setScalar(scale);group.add(glow);
    return glow;
  }
  const exhaustGlow=exhaustSprite('Purple jet exhaust glow',0xff935d,.05,.48,5.33);
  const exhaustHalo=exhaustSprite('Purple jet exhaust outer halo',0x7a56a8,.018,.63,5.30);
  const exhaustLight=new THREE.PointLight(0xff8843,.045,1.8,2);
  exhaustLight.name='Purple jet exhaust illumination';exhaustLight.position.set(engineX,engineCenterY,5.48);group.add(exhaustLight);
  const nozzleExitZ=5.58,idleConeInset=.16,idleConeLength=.13;
  const plume=new THREE.Group();
  plume.name='Purple jet exhaust cone';plume.position.set(engineX,engineCenterY,nozzleExitZ);plume.visible=false;group.add(plume);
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
    [.245,1,0x8c6bcc,.46,false,false],
    [.141,.91,0xffb990,.58,true,false],
    [.141,.91,0xffd4a6,.13,false,true]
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
  const opposite=new Map([nozzle,petals,exhaustInterior,engineCore,coreGlow,centerbody,exhaustGlow,exhaustHalo,
    exhaustLight,plume].map(part=>{
    const right=part.clone();right.name='Right '+part.name;
    right.position.x=-part.position.x;group.add(right);
    return [part,right];
  }));
  const seamFinish=new THREE.MeshStandardMaterial({color:0x4d5963,roughness:.76,
    transparent:true,opacity:.32,depthWrite:false});
  for(const z of [-4.74,-.84,1.80,3.21,4.18]){
    const index=fuselageStations.findIndex(station=>station[0]>=z);
    const before=fuselageStations[index-1],after=fuselageStations[index];
    const fraction=(z-before[0])/(after[0]-before[0]);
    const [,width,height,center]=before.map((value,i)=>THREE.MathUtils.lerp(value,after[i],fraction));
    const points=Array.from({length:48},(_,i)=>{
      const theta=i*Math.PI/24;
      return new THREE.Vector3((width+.002)*Math.cos(theta),center+(height+.002)*Math.sin(theta),z);
    });
    const seam=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points,true),48,.005,5,true);
    add(group,seam,seamFinish,'Fuselage panel joint').castShadow=false;
  }
  // Lower the airframe over the existing ground-contact wheels to shorten the legs.
  for(const part of group.children)part.position.y-=.40;
  function gearLink(a,b,radius,finish,name){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),delta=end.clone().sub(start);
    const part=add(group,new THREE.CylinderGeometry(radius,radius,delta.length(),12),finish,name,
      start.clone().add(end).multiplyScalar(.5).toArray());
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
    return part;
  }
  const gearLegs=[];
  const pistonSteel=new THREE.MeshStandardMaterial({color:0xacb3b6,roughness:.24,metalness:.72});
  const hubFinish=new THREE.MeshStandardMaterial({color:0x727679,roughness:.48,metalness:.48});
  for(const [x,y,z,radius]of [[0,-1.81,-3.2,.25],[-1.15,-1.70,1.10,.36],[1.15,-1.70,1.10,.36]]){
    const pivot=new THREE.Group();pivot.name=x===0?'Nose gear pivot':x<0?'Left main gear pivot':'Right main gear pivot';pivot.position.set(x*.35,-1.05,z-.25);group.add(pivot);pivot.updateMatrixWorld(true);
    const attach=pivot.position.toArray(),axle=[x,y+.12,z];
    const along=t=>attach.map((value,i)=>THREE.MathUtils.lerp(value,axle[i],t));
    pivot.attach(gearLink(attach,along(.62),.058,steel,'Oleo shock strut'));
    pivot.attach(gearLink(along(.55),axle,.035,pistonSteel,'Polished oleo piston'));
    const elbow=along(.69);elbow[2]+=.09;
    pivot.attach(gearLink(along(.49),elbow,.016,steel,'Upper torque link'));
    pivot.attach(gearLink(elbow,along(.86),.016,steel,'Lower torque link'));

    const tire=add(group,new THREE.CylinderGeometry(radius,radius,.20,20),black,'Jet landing wheel',[x,y,z]);tire.rotation.z=Math.PI/2;wheels.push(tire);
    const hub=add(group,new THREE.CylinderGeometry(radius*.55,radius*.55,.211,20),hubFinish,'Jet wheel hub',[x,y,z]);
    hub.rotation.z=Math.PI/2;pivot.attach(tire);pivot.attach(hub);
    const side=Math.sign(x),deployedPosition=pivot.position.clone(),stowOffset=new THREE.Vector3();
    if(x!==0){const folded=tire.position.clone().applyAxisAngle(new THREE.Vector3(0,0,1),side*52*Math.PI/180).add(deployedPosition);stowOffset.set(side*.45,-.55,z).sub(folded);}
    gearLegs.push({pivot,side,nose:x===0,deployedPosition,stowOffset});
  }
  group.updateMatrixWorld(true);
  const bayDoors=[];
  function bayPanel(x0,x1,z0,z1,offset){
    const positions=[],indices=[],rows=10,columns=6;
    for(let i=0;i<=rows;i++)for(let j=0;j<=columns;j++){
      const x=THREE.MathUtils.lerp(x0,x1,j/columns),z=THREE.MathUtils.lerp(z0,z1,i/rows);
      positions.push(x,undersideY(hull,x,z)+offset,z);
      if(i<rows&&j<columns){
        const a=i*(columns+1)+j,b=a+columns+1;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    return geometry;
  }
  const bayFinish=new THREE.MeshStandardMaterial({color:0x343b40,roughness:.78,side:THREE.DoubleSide});
  const doorFinish=plainPaint.clone();doorFinish.side=THREE.DoubleSide;
  exteriorPaint.add(doorFinish);
  const bayStart=['Nose','Left main','Right main'];
  gearBays.forEach(({x,z,halfWidth,halfLength,split},index)=>{
    const name=bayStart[index],front=z-halfLength,aft=z+halfLength;
    const left=x-halfWidth,right=x+halfWidth;
    add(group,bayPanel(left,right,front,aft,.13),bayFinish,name+' gear bay interior');
    const leaves=split?[[left,x-.003,-1],[x+.003,right,1]]:[[left,right,Math.sign(x)]];
    for(const [x0,x1,direction] of leaves){
      const hingeX=direction<0?x0:x1;
      const hinge=new THREE.Group();hinge.name=name+' gear door hinge';
      hinge.position.set(hingeX,undersideY(hull,hingeX,z),z);group.add(hinge);
      const skin=bayPanel(x0,x1,front,aft,0);
      skin.translate(-hinge.position.x,-hinge.position.y,-hinge.position.z);
      add(hinge,skin,doorFinish,name+' gear door');
      bayDoors.push({hinge,direction});
    }
  });
  const propeller=new THREE.Group();propeller.name='Jet engine reference';propeller.visible=false;group.add(propeller);
  const identity=point=>point.slice();
  const aircraft={group,pilot,sideControls,propeller,flaps,ailerons,elevators,rudder,rudderAxis,wheels,bodyPoint:identity,reference:{wingPoint:identity,stabilizerPoint:identity,finPoint:identity},registration:tailCode+registrationNumber,
    floatFinish:{skin:plainPaint,hardware:steel},
    cameraSpan:15.5,chaseTargetHeight:-1.2,chaseTargetZ:-.8,chaseAimDrop:.08,cockpitEye:[0,.24,-2.85],pilotEye:[0,.80,-4.2],cockpitPitch:.25,cockpitFov:74,dashboardPose:{position:[0,-.72,-2.75],scale:[.78,.85,.75]}};
  let stickRoll=0,stickPitch=0,headShift=0,neckDrop=0,headPress=0;
  let previousPitchCommand;
  const gripOffset=new THREE.Vector3();
  aircraft.updatePilotControls=(dt,state)=>{
    if(dt<=0)return;
    const {aileron,elevator,elevatorTrim,bank,verticalSpeed,speed,onGround}=state;
    const rollCommand=THREE.MathUtils.clamp(aileron/JET.aileronLimit,-1,1);
    const pitchCommand=THREE.MathUtils.clamp((elevator-elevatorTrim)/JET.elevatorLimit,-1,1);
    const bankCue=onGround?0:-Math.sin(bank)*.52;
    const climbCue=onGround?0:THREE.MathUtils.clamp(verticalSpeed/Math.max(12,speed*.17),-1,1)*.58;
    // Active control inputs take precedence over the motion of a steady turn or climb.
    const rollTarget=rollCommand+bankCue*(1-Math.abs(rollCommand));
    const pitchTarget=pitchCommand+climbCue*(1-Math.abs(pitchCommand));
    stickRoll=THREE.MathUtils.damp(stickRoll,rollTarget,11,dt);
    stickPitch=THREE.MathUtils.damp(stickPitch,pitchTarget,11,dt);
    centerStick.rotation.set(stickPitch*.22,0,-stickRoll*.19);
    centerStick.updateMatrix();
    gripOffset.copy(stickGrip.position).applyMatrix4(centerStick.matrix).sub(restGrip);
    updateRightArm(gripOffset,centerStick.quaternion);

    const turnLoad=onGround?0:THREE.MathUtils.smoothstep(Math.abs(bank),.44,1.05);
    const nextShift=THREE.MathUtils.damp(headShift,Math.sign(bank)*turnLoad*.0564,6,dt);
    const nextDrop=THREE.MathUtils.damp(neckDrop,turnLoad*.0432,6,dt);
    const pullRate=(pitchCommand-(previousPitchCommand??pitchCommand))/dt;
    previousPitchCommand=pitchCommand;
    const quickPull=THREE.MathUtils.smoothstep(pullRate,.7,2)
      *THREE.MathUtils.smoothstep(pitchCommand,.06,.48);
    const pressTarget=.0264*quickPull;
    const nextPress=THREE.MathUtils.damp(headPress,pressTarget,pressTarget>headPress?22:5,dt);
    if(Math.abs(nextShift-headShift)+Math.abs(nextDrop-neckDrop)+Math.abs(nextPress-headPress)>1e-6){
      headShift=nextShift;
      neckDrop=nextDrop;
      headPress=nextPress;
      updateHead(headShift,neckDrop,headPress);
    }
  };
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
    const reheat=THREE.MathUtils.smoothstep(power,JET.afterburnerDetent,1);
    const step=Math.max(0,dt);
    ripplePhase.value=(ripplePhase.value+step*(6.5+power*4))%(2*Math.PI);
    // One ring travels five spacings from the nozzle to the fade-out point.
    ringProgress.value=(ringProgress.value+step*(5/45))%1;
    ringSpacing.value=THREE.MathUtils.lerp(.08,.16,power);
    rippleStrength.value=.10+power*.24;
    coreMaterial.emissive.lerpColors(idleEmber,hotCore,reheat);
    coreMaterial.emissiveIntensity=.18+power*.52+reheat*3.8;
    coreGlow.material.opacity=.07+power*.04+reheat*.22;
    exhaustGlow.material.opacity=.05+power*.05+reheat*.26;
    exhaustHalo.material.opacity=.018+reheat*.14;
    for(const [glow,scale] of [[exhaustGlow,.48+reheat*.22],[exhaustHalo,.63+reheat*.29]]){
      glow.scale.setScalar(scale);opposite.get(glow).scale.setScalar(scale);
    }
    exhaustLight.intensity=.045+power*.07+reheat*.48;
    opposite.get(exhaustLight).intensity=exhaustLight.intensity;
    if(reheat===0){
      plumeExtent=0;
      for(const cone of [plume,opposite.get(plume)]){
        cone.position.z=nozzleExitZ-idleConeInset;cone.scale.z=idleConeLength;cone.visible=true;
      }
      for(const {material,strength} of plumeLayers)material.uniforms.opacity.value=strength*(.025+power*.02);
      return;
    }
    const speedExtent=THREE.MathUtils.smoothstep(speed,18,180)*THREE.MathUtils.lerp(.08,1,power);
    const runwayExtent=onRunway?THREE.MathUtils.lerp(.24,.62,power):0;
    const targetExtent=Math.max(speedExtent,runwayExtent);
    plumeExtent=THREE.MathUtils.damp(plumeExtent,targetExtent,6,dt);
    for(const cone of [plume,opposite.get(plume)]){
      cone.position.z=nozzleExitZ;cone.visible=plumeExtent>.015;cone.scale.z=3.75*plumeExtent;
    }
    if(plume.visible){
      const ramp=THREE.MathUtils.smoothstep(plumeExtent,0,.25);
      const coneOpacity=.48*ramp*THREE.MathUtils.lerp(.16,1,reheat);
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
    const open=1-THREE.MathUtils.smoothstep(gearPosition,.73,1);
    for(const {hinge,direction} of bayDoors)hinge.rotation.z=direction*1.32*open;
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

