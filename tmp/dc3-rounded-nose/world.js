import * as THREE from './vendor/three.module.js';
import {FRONT_SIDE_WINDOW_PROFILE,REAR_WINDOW_PROFILE,WINDSHIELD_SILL,WINDSHIELD_COLUMNS,windshieldHeader,windshieldSillZ,windshieldSillHeight} from './rear-window-shape.js';
import {makeJetAircraft} from './jet-aircraft.js';
import {makeDC3Aircraft} from './dc3-aircraft.js';
import {makeMax8Aircraft} from './max8-aircraft.js';
import {makeC130Aircraft} from './c130-aircraft.js';
import {makeGooneyAircraft} from './gooney-aircraft.js';
import {cessnaWingGeometry,cessnaControlGeometry,horizontalTailGeometry,verticalTailGeometry,CESSNA_CONTROL_SECTION} from './rounded-wing.js';
import {createAirportLighting,PAPI_THRESHOLD_INSET} from './airport-lighting.js';
import {createHouseLights,isLowLightScenery} from './house-lights.js';
import {createHangarLighting} from './hangar-lights.js';
import {HANGAR_SIDE_WALL_TEXTURE,HANGAR_BACK_WALL_TEXTURE} from './hangar-wall-texture.js';
import {addAircraftLights} from './aircraft-lights.js';
import {addDeliveryParking,makeHomePickup,HOME_PICKUP_WHEELS} from './delivery-trucks.js';
import {makeDirtRunwaySurface} from './dirt-runway.js';
import {addCessnaLandingLights} from './landing-lights.js';
import {addRudderDetails} from './rudder-details.js';
import {addControlSurfaceRibs,applyPaintFinish,createBareMetalFinish,createRivetedMetalTexture} from './paint-finish.js';
import {addAirframeWeathering,addPanelFasteners,addRotorBlur,addStrutFitting} from './airframe-detail.js';
import {addRecessedIntakes,roundCowling,SPINNER_RING_COLOR} from './nose-intakes.js';
import {addRedCowling} from './side-stripe.js';
import {applyReferenceProportions,bodyPoint,bodySourceYAt,bodySourceZAt,CABIN_KEEL_BREAK,CESSNA_PROPELLER_SCALE,CESSNA_PROPELLER_Z,FIN_HEIGHT_SCALE,wingPoint} from './aircraft-proportions.js';
import {AIRPORT,SECOND_AIRPORT,AIRPORTS,LANDING_SITES,RUNWAYS,AIRPORT_APRONS,CLOUDREST_FIELD_Z,CLOUDREST_CROSS_RUNWAY,CLOUDREST_TAXIWAYS,CLOUDREST_HANGAR_02,CLOUDREST_TAXIWAY_LIGHT,MAX8_CLOUDREST_RUNWAY,VALLEY_WIDTH_SCALE,cloudrestRunwayRise,FIR_HOLLOW_AVENUE,SOUTH_STRIP,SOUTH_SETTLEMENT,SOUTHDELL_HILL,GROUND_CLEARANCE,RIVER_LEVEL,RUNWAY_DECK,terrainHeight,riverX,riverWidth,withinRunway,cloudrestTaxiwayAt} from './flight.js';
import {courseHangar,obstacleGates} from './flight-challenges.js';
import {addLakeDock} from './floatplane.js';
import {createFloatWaterEffects} from './float-water-effects.js';
import {addSouthdellLakeSurface} from './lake-surface-ripples.js';
import {groveCover,makeValleyConiferCrown} from './valley-plus.js';
import {cloudrestAsphaltTileSize,cloudrestCrossStreetWidth,cloudrestStreets,createCloudrestHouseRoofs,createCloudrestValleyPlus,layoutCloudrestHouses,makeCloudrestHouseMaterials,makeDetailedConiferCrown,mapCloudrestAsphalt} from './cloudrest-valley-plus.js';
import {bakeCloudrestShadows,receiveCloudrestShadows} from './cloudrest-shadows.js';
import {createCloudrestPickup} from './cloudrest-pickup.js';
import {lakeDock} from './water-landing.js';
import {nearSouthdellWaterBank,southdellBridgeZ,southdellLakeCenter,southdellLakeLevel,southdellLakeShore,southdellReflectionBlend,southdellStreams,southdellWaterSurface} from './southdell-water.js';

export function randomGenerator(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
const standard=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.88,...extra});
function mesh(parent,geometry,material,x=0,y=0,z=0){const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);return m;}
function box(parent,w,h,d,material,x,y,z){return mesh(parent,new THREE.BoxGeometry(w,h,d),material,x,y,z);}

function makeTirePaintTexture(profile, paintLine) {
  const random = randomGenerator(312691);
  const { lerp, smoothstep } = THREE.MathUtils;
  function noiseField(columns, rows) {
    const samples = Float32Array.from({ length: columns * (rows + 1) }, random);
    return (u, v) => {
      const x = u * columns, y = v * rows;
      const left = Math.floor(x) % columns, right = (left + 1) % columns;
      const bottom = Math.min(rows - 1, Math.floor(y));
      const tx = smoothstep(x - Math.floor(x), 0, 1);
      const ty = smoothstep(y - bottom, 0, 1);
      const a = bottom * columns, b = a + columns;
      return lerp(lerp(samples[a + left], samples[a + right], tx),
        lerp(samples[b + left], samples[b + right], tx), ty);
    };
  }

  const unevenEdge = noiseField(17, 3);
  const wear = noiseField(29, 15);
  const brush = noiseField(80, 11);
  const grain = noiseField(186, 61);
  const width = 512, height = 128;
  const pixels = new Uint8Array(width * height * 4);
  const paint = [244, 242, 234], rubber = [43, 43, 41];
  for (let py = 0; py < height; py++) {
    const v = (py + .5) / height;
    // Lathe UVs divide the cross-section by profile point, rather than by height.
    const profileIndex = v * (profile.length - 1);
    const lower = Math.floor(profileIndex);
    const sidewallHeight = lerp(profile[lower].y, profile[lower + 1].y, profileIndex - lower);
    for (let px = 0; px < width; px++) {
      const u = (px + .5) / width;
      const patch = wear(u, v), stroke = brush(u, v), fleck = grain(u, v);
      const border = paintLine + (unevenEdge(u, v) - .5) * .032 + (stroke - .5) * .010;
      const painted = smoothstep(sidewallHeight, border - .004, border + .006);
      const thinPaint = .99 - .28 * smoothstep(patch, .36, .77) - .06 * stroke;
      const chips = smoothstep(.64 * patch + .24 * stroke + .12 * fleck, .65, .82);
      const coverage = painted * thinPaint * (1 - chips);
      const offset = (py * width + px) * 4;
      for (let channel = 0; channel < 3; channel++) {
        pixels[offset + channel] = Math.round(lerp(rubber[channel], paint[channel], coverage));
      }
      pixels[offset + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(pixels, width, height);
  texture.name = 'Uneven white paint on Southdell tire rubber';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function addDirtRunwayMarkers(parent, strip, turnout) {
  const random = randomGenerator(63019);
  const jitter = (range) => (2 * random() - 1) * range;
  const conesPerSide = 40;
  const tiresPerRow = 16;
  const batch = (name, geometry, color, count) => {
    const markers = new THREE.InstancedMesh(geometry, standard(color), count);
    markers.name = name;
    markers.castShadow = markers.receiveShadow = true;
    parent.add(markers);
    return markers;
  };
  const coneBases = batch('Southdell cone bases', new THREE.BoxGeometry(.61, .07, .61), 0xc54a19, 2 * conesPerSide);
  const cones = batch('Southdell orange runway cones', new THREE.CylinderGeometry(.045, .25, .84, 12).translate(0, .42, 0), 0xff6214, 2 * conesPerSide);
  const bands = batch('Southdell cone reflective bands', new THREE.CylinderGeometry(.106, .133, .105, 12, 1, true).translate(0, .555, 0), 0xffeed4, 2 * conesPerSide);
  const pose = new THREE.Object3D();
  const start = strip.z - strip.length / 2 + 8;
  const finish = strip.z + strip.length / 2 - 8;
  // Leave the west apron connector clear, with room for cone placement variation.
  const gapStart = turnout.taxiZ - turnout.taxiD / 2 - 3;
  const gapEnd = turnout.taxiZ + turnout.taxiD / 2 + 3;
  let index = 0;
  for (const side of [-1, 1]) {
    const gap = side < 0 ? gapEnd - gapStart : 0;
    for (let i = 0; i < conesPerSide; i++) {
      let z = start + (finish - start - gap) * i / (conesPerSide - 1);
      if (z >= gapStart) z += gap;
      pose.position.set(strip.x + side * (strip.width / 2 + .9) + jitter(.35), .04, z + jitter(1.8));
      pose.rotation.y = random() * Math.PI / 2;
      pose.updateMatrix();
      coneBases.setMatrixAt(index, pose.matrix);
      cones.setMatrixAt(index, pose.matrix);
      bands.setMatrixAt(index, pose.matrix);
      index++;
    }
  }

  const tireBottom = .02;
  const tireTop = .325;
  const paintLine = tireBottom + (tireTop - tireBottom) / 3;
  const tireProfile = [
    [.31, .045], [.41, tireBottom], [.53, .035], [.59, .095], [.59, .23],
    [.54, .30], [.42, tireTop], [.31, .30], [.30, .25], [.30, .09], [.31, .045]
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  const tireGeometry = new THREE.LatheGeometry(tireProfile, 28);
  const rowOffsets = [2, 4.8];
  const tires = batch('Southdell white-painted threshold tires', tireGeometry, 0xffffff, 2 * rowOffsets.length * tiresPerRow);
  tires.material.map = makeTirePaintTexture(tireProfile, paintLine);
  const tireRotation = randomGenerator(76553);
  index = 0;
  for (const rowOffset of rowOffsets) {
    for (const end of [-1, 1]) {
      for (let i = 0; i < tiresPerRow; i++) {
        const x = strip.x + strip.width * ((i + .5) / tiresPerRow - .5) + jitter(.45);
        const z = strip.z + end * (strip.length / 2 + rowOffset) + jitter(.55);
        pose.position.set(x, 0, z);
        pose.scale.setScalar(1 + jitter(.09));
        pose.rotation.y = tireRotation() * Math.PI * 2;
        pose.updateMatrix();
        tires.setMatrixAt(index++, pose.matrix);
      }
    }
  }
}

export function makeAircraft({livery='classic'}={}){
  if(livery==='jet')return makeJetAircraft();
  if(livery==='dc3')return makeDC3Aircraft();
  if(livery==='max8')return makeMax8Aircraft();
  if(livery==='c130')return makeC130Aircraft();
  if(livery==='gooney')return makeGooneyAircraft();
  const polished=livery==='silver-red';
  const metal=polished?createBareMetalFinish():null;
  const group=new THREE.Group(),cream=polished?standard(0xcbd0d4,metal):standard(0xf0dfb8),teal=standard(polished?0xbd1825:0x235d59,polished?{roughness:.3,metalness:.25}:{}),gold=standard(polished?0xcf1e29:0xdf8747),dark=standard(0x262b2a),glass=standard(0x123c2b,{metalness:.25,roughness:.1,envMapIntensity:.75,side:THREE.DoubleSide});
  glass.userData.cessnaEnvironment=polished;
  cream.userData.cessnaCoat=polished?.36:.10;
  if(!polished)teal.userData.cessnaCoat=gold.userData.cessnaCoat=.15;
  group.userData.livery=livery;
  group.name='Strut-braced high-wing tourer';
  function panel(parent,points,material){
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
    const indices=[];for(let i=1;i<points.length-1;i++)indices.push(0,i,i+1);g.setIndex(indices);g.computeVertexNormals();return mesh(parent,g,material);
  }
  function rod(parent,a,b,r,material){
    const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),delta=to.clone().sub(from);
    const m=mesh(parent,new THREE.CylinderGeometry(r,r,delta.length(),8),material);m.position.copy(from.add(to).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());m.userData.rodEnds=[a,b];return m;
  }
  // Octagonal cross-sections give the cabin flat sides and the tail a long, clean taper.
  const cabinRear=[.65,.71,1.22,-.60],tailplaneRootZ=3.38,tailplaneRootWidth=.19;
  const aftTailcone=[3.8,.15,.20,-.10];
  // Interpolate width in finished coordinates so the plan taper is straight across the cabin break.
  const [cabinZ,shoulderZ,tailZ]=[cabinRear[0],1.4,tailplaneRootZ].map(z=>bodyPoint([0,0,z])[2]);
  const shoulderWidth=THREE.MathUtils.lerp(cabinRear[1],tailplaneRootWidth,(shoulderZ-cabinZ)/(tailZ-cabinZ));
  const tailSection=(tailplaneRootZ-1.4)/(aftTailcone[0]-1.4);
  const sections=[
    [-3.4,.47,.49,-.43],[-3.05,.610,.58,-.56],[-1.85,.689,.65,-.63],[-1.70,.705,.67,-.632],
    [-.95,.73,1.22,-.64],CABIN_KEEL_BREAK,[.2,.715625,1.22,-.61125],cabinRear,[1.4,shoulderWidth,.63,-.44],
    [tailplaneRootZ,tailplaneRootWidth,THREE.MathUtils.lerp(.63,aftTailcone[2],tailSection),THREE.MathUtils.lerp(-.44,aftTailcone[3],tailSection)],
    aftTailcone,[4.10,.136,.172,-.074],
  ];
  const cabinRoofRatio=z=>z>=-.95&&z<=.20?.90:z===.65?.85:.77;
  const vertices=[],indices=[],bodyUV=[];
  // Duplicate the UV seam so the final face wraps to V=1 instead of stretching back to V=0.
  for(const [z,w,top,bottom] of sections){
    const bevel=(top-bottom)*.18,roofWidth=w*cabinRoofRatio(z),ring=[[roofWidth,top],[-roofWidth,top],[-w,top-bevel],[-w,bottom+bevel],[-w*.7,bottom],[w*.7,bottom],[w,bottom+bevel],[w,top-bevel]];
    for(let i=0;i<=8;i++){
      const [x,y]=ring[i%8];
      let v=i/8;
      if(polished){
        // Project rivet rows by finished height so they stay level through the tapered rings.
        const height=(bodyPoint([x,y,z])[1]+.78)/9;
        v=x<0?.3125-height:.8125+height-(i===0?1:0);
      }
      vertices.push(x,y,z);bodyUV.push((z+3.4)/7.95,v);
    }
  }
  // The crown uses lateral position, independently of height and section width.
  const roofStart=vertices.length/3,roofNormalPairs=[];
  if(polished)for(let ring=0;ring<sections.length;ring++)for(let edge=0;edge<2;edge++){
    const original=ring*9+edge,[x,y,z]=vertices.slice(original*3,original*3+3);
    const [finishedX,,finishedZ]=bodyPoint([x,y,z]);
    roofNormalPairs.push([vertices.length/3,ring*9+(edge===0?8:1)]);
    vertices.push(x,y,z);bodyUV.push((finishedZ+3.4)/7.95,.0625-finishedX/9);
  }
  for(let ring=0;ring<sections.length-1;ring++)for(let p=0;p<8;p++){
    const roof=polished&&p===0;
    const a=roof?roofStart+ring*2:ring*9+p,c=a+(roof?2:9);
    indices.push(a,a+1,c,a+1,c+1,c);
  }
  // Separate, planar cap UVs keep the image readable across the nose and tail ends.
  for(const ring of [0,sections.length-1]){
    const offset=vertices.length/3;
    for(let i=0;i<8;i++){const j=(ring*9+i)*3;vertices.push(vertices[j],vertices[j+1],vertices[j+2]);bodyUV.push((vertices[j]+.73)/7.95,(vertices[j+1]+.64)/5);}
    for(let i=1;i<7;i++)indices.push(offset,offset+(ring===0?i+1:i),offset+(ring===0?i:i+1));
  }
  const fuselageGeometry=new THREE.BufferGeometry();fuselageGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));fuselageGeometry.setIndex(indices);fuselageGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(bodyUV,2));fuselageGeometry.computeVertexNormals();
  fuselageGeometry.userData.roofNormalPairs=roofNormalPairs;
  const normals=fuselageGeometry.attributes.normal;
  for(let ring=0;ring<sections.length;ring++){
    const a=ring*9,b=a+8,n=new THREE.Vector3().fromBufferAttribute(normals,a).add(new THREE.Vector3().fromBufferAttribute(normals,b)).normalize();
    normals.setXYZ(a,n.x,n.y,n.z);normals.setXYZ(b,n.x,n.y,n.z);
  }
  roundCowling(fuselageGeometry,sections[0],sections[1],polished);
  const hullMaterial=cream.clone();
  if(polished){
    hullMaterial.map=createRivetedMetalTexture();
    hullMaterial.color.set(0xffffff);
  }
  const fuselageMaterial=hullMaterial.clone();
  // Use the sun-facing skin so shadow bias doesn't clip the tapered tail's silhouette.
  fuselageMaterial.shadowSide=THREE.FrontSide;
  const fuselage=mesh(group,fuselageGeometry,fuselageMaterial);fuselage.name='Tapered fuselage';
  // Keep track of the classic paint strips when fitting the door seam.
  const classicStripes=[];
  if(!polished)for(const side of [-1,1])for(const [material,offset,height] of [[teal,0,.12],[gold,.11,.025]]){
    const points=[],stripIndices=[];sections.forEach(([z,w],i)=>{const center=polished?(z<1.4?.26:.07):(z<1.4?-.12:.02),scale=polished?Math.max(.1,w/.73):1-i/sections.length*.65;points.push(side*(w+.009),center+(polished?offset*scale:offset)-height*scale,z,side*(w+.009),center+(polished?offset*scale:offset)+height*scale,z);if(i<sections.length-1){const p=i*2;stripIndices.push(p,p+1,p+2,p+1,p+3,p+2);}});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setIndex(stripIndices);g.computeVertexNormals();const m=material.clone();m.side=THREE.DoubleSide;classicStripes.push(mesh(group,g,m));
  }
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
    const roofWidth=THREE.MathUtils.lerp(a[1]*cabinRoofRatio(a[0]),b[1]*cabinRoofRatio(b[0]),t);
    const width=y>top-bevel?THREE.MathUtils.lerp(roofWidth,w,(top-y)/bevel):y<bottom+bevel?w*(.7+.3*(y-bottom)/bevel):w;
    return [side*(width+.012),y,z];
  }
  // Fit the glazing to the actual faceted skin so it cannot disappear inside the cabin.
  fuselage.updateMatrixWorld(true);
  const windowGlass=glass.clone();windowGlass.color.set(0x123c2b);windowGlass.emissive.set(0x051a0e);windowGlass.emissiveIntensity=.15;
  const windowGlassInset=.008;
  const windowFrame=standard(0xb8bfbd,{metalness:.7,roughness:.4,userData:{cessnaEnvironment:polished}});
  const surroundMaterial=hullMaterial.clone();surroundMaterial.name='Fitted window surround';surroundMaterial.side=THREE.DoubleSide;surroundMaterial.polygonOffset=true;surroundMaterial.polygonOffsetFactor=-1;surroundMaterial.polygonOffsetUnits=-1;
  function skinAt(point,normal){
    const origin=point.clone().addScaledVector(normal,3);
    return new THREE.Raycaster(origin,normal.clone().negate()).intersectObject(fuselage,false)[0];
  }
  function windowBezel(border,name,projectionNormals,paintSill=false){
    // A narrow flanged skin joins the raised bezel to the actual fuselage.
    const corners=border.slice(0,-1).map(p=>new THREE.Vector3(...p)),center=new THREE.Vector3();
    for(const point of corners)center.add(point);center.multiplyScalar(1/corners.length);
    const rim=[],normals=[];
    let sillIndexCount=0;
    const normalAt=i=>projectionNormals?.[i]??new THREE.Vector3(Math.sign(corners[i].x),0,0);
    for(let i=0;i<corners.length;i++){
      const next=(i+1)%corners.length,a=corners[i],b=corners[next];
      const steps=Math.max(1,Math.ceil(a.distanceTo(b)/.014));
      const normal=normalAt(i),nextNormal=normalAt(next);
      for(let step=0;step<steps;step++){
        const t=step/steps;
        rim.push(a.clone().lerp(b,t));normals.push(normal.clone().lerp(nextNormal,t).normalize());
      }
      if(paintSill&&i<WINDSHIELD_COLUMNS)sillIndexCount=rim.length*6;
    }
    const vertices=[],uv=[],indices=[];
    for(let i=0;i<rim.length;i++){
      const p=rim[i],normal=normals[i];
      const tangent=rim[(i+1)%rim.length].clone().sub(rim[(i+rim.length-1)%rim.length]).normalize();
      const outward=new THREE.Vector3().crossVectors(tangent,normal).normalize();if(outward.dot(p.clone().sub(center))<0)outward.negate();
      const inner=p.clone().addScaledVector(outward,.010),outer=p.clone().addScaledVector(outward,.028),innerHit=skinAt(p,normal),outerHit=skinAt(outer,normal);
      if(outerHit)outer.copy(outerHit.point).addScaledVector(normal,.0025);
      else outer.addScaledVector(normal,-.017);
      vertices.push(...inner.toArray(),...outer.toArray());
      uv.push(innerHit?.uv?.x??0,innerHit?.uv?.y??0,outerHit?.uv?.x??0,outerHit?.uv?.y??0);
      const a=i*2,b=((i+1)%rim.length)*2;indices.push(a,a+1,b,a+1,b+1,b);
    }
    const surroundGeometry=new THREE.BufferGeometry();surroundGeometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));surroundGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    if(sillIndexCount){
      const sillGeometry=surroundGeometry.clone();
      sillGeometry.setIndex(indices.slice(0,sillIndexCount));sillGeometry.computeVertexNormals();
      const sillMaterial=teal.clone();
      sillMaterial.side=THREE.DoubleSide;
      const sill=mesh(group,sillGeometry,sillMaterial);sill.name='Painted windshield sill';
      sill.userData.fittedPaintUV=true;sill.userData.noShadow=true;
    }
    surroundGeometry.setIndex(indices.slice(sillIndexCount));surroundGeometry.computeVertexNormals();
    const surround=mesh(group,surroundGeometry,surroundMaterial);surround.name=name+' fitted surround';surround.userData.windowSurround=true;surround.userData.noShadow=true;
    // Fillet the joints within the bezel radius so the frame still covers the glass perimeter.
    const fillets=corners.map((point,i)=>{
      const before=corners[(i+corners.length-1)%corners.length],after=corners[(i+1)%corners.length];
      const inLength=point.distanceTo(before),outLength=point.distanceTo(after);
      const radius=Math.min(.009,inLength*.3,outLength*.3);
      const entry=point.clone().lerp(before,inLength>0?radius/inLength:0);
      const exit=point.clone().lerp(after,outLength>0?radius/outLength:0);
      return {entry,point,exit};
    });
    const path=new THREE.CurvePath();
    let previous=fillets.at(-1).exit;
    for(const {entry,point,exit} of fillets){
      if(previous.distanceToSquared(entry)>1e-12)path.add(new THREE.LineCurve3(previous,entry));
      if(entry.distanceToSquared(exit)>1e-12)path.add(new THREE.QuadraticBezierCurve3(entry,point,exit));
      previous=exit;
    }
    const segments=Math.max(160,Math.ceil(path.getLength()/.006));
    const frame=mesh(group,new THREE.TubeGeometry(path,segments,.013,16,true),windowFrame);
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
      for(let row=0;row<=rows;row++){
        const point=windowPoint(side,bottom+(top-bottom)*row/rows,z);
        point[0]-=side*windowGlassInset;
        vertices.push(...point);
      }
      if(column<columns.length-1)for(let row=0;row<rows;row++){const a=column*(rows+1)+row,b=a+rows+1;indices.push(a,a+1,b,a+1,b+1,b);}
    });
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();
    const window=mesh(group,geometry,windowGlass);window.name=name;window.userData.glazing=true;
    const border=[...columns.map(([z,bottom])=>windowPoint(side,bottom,z)),...columns.slice().reverse().map(([z,,top])=>windowPoint(side,top,z))];border.push(border[0]);
    windowBezel(border,name);
  }
  // Sweep the lower edge aft around the cowl and finish on the same side face as the door glass.
  function windshieldPoint(u,t){
    const lateral=Math.abs(u),angle=u*Math.PI/2;
    const lowerZ=windshieldSillZ(lateral),header=windshieldHeader(lateral);
    const z=THREE.MathUtils.lerp(lowerZ,header.z,t),y=THREE.MathUtils.lerp(windshieldSillHeight(lowerZ),header.height,t);
    const normal=new THREE.Vector3(Math.sin(angle),Math.cos(angle),0);
    const hit=skinAt(new THREE.Vector3(0,y,z),normal);
    if(!hit)throw new Error('The windshield must fit the cabin skin');
    // Set the same vertical clearance across the level header and none at the side-glass joints.
    const clearance=normal.clone();
    clearance.y=THREE.MathUtils.lerp(normal.y,1-header.corner,t);
    const point=hit.point.clone().addScaledVector(clearance,.023);
    return {point:point.toArray(),normal,clearance};
  }
  {
    const points=[],indices=[],rows=18,columns=WINDSHIELD_COLUMNS,grid=[];
    for(let row=0;row<=rows;row++){
      const samples=Array.from({length:columns+1},(_,col)=>windshieldPoint(-1+2*col/columns,row/rows));
      const blend=Math.max(0,1-row/6)/16;
      for(let col=0;col<=columns;col++){
        const {point,normal,clearance}=samples[col];
        // Round the lower trim across the skin facets while keeping its center and corners seated.
        const smooth=blend>0&&col>1&&col<columns-1&&col!==columns/2;
        let fitted=smooth?point.map((value,i)=>value+blend*(
          samples[col-2].point[i]+4*samples[col-1].point[i]+4*samples[col+1].point[i]+samples[col+2].point[i]-10*value
        )):point;
        if(smooth){
          const rounded=new THREE.Vector3(...fitted),skin=skinAt(rounded,normal);
          if(skin){
            const clearance=rounded.clone().sub(skin.point).dot(normal);
            fitted=rounded.addScaledVector(normal,Math.max(0,.012-clearance)).toArray();
          }
        }
        grid.push({point:fitted,normal});
        // Crown the pane above the faceted skin, returning to the recessed edge at the bezel.
        const lateral=Math.abs(2*col/columns-1),height=row/rows;
        const crown=.050*4*height*(1-height)*(1-lateral**12);
        points.push(...fitted.map((value,i)=>value+clearance.getComponent(i)*(crown-windowGlassInset)));
      }
      if(row<rows)for(let col=0;col<columns;col++){const a=row*(columns+1)+col,b=a+columns+1;indices.push(a,b,a+1,a+1,b,b+1);}
    }
    const geometry=new THREE.BufferGeometry();
    geometry.userData.windshieldGrid={rows,columns};
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    const windshieldGlass=windowGlass.clone();
    windshieldGlass.roughness=.34;
    const pane=mesh(group,geometry,windshieldGlass);pane.name='Continuous front windshield';pane.userData.glazing=true;
    const border=grid.slice(0,columns+1);
    for(let row=1;row<=rows;row++)border.push(grid[row*(columns+1)+columns]);
    for(let col=columns-1;col>=0;col--)border.push(grid[rows*(columns+1)+col]);
    for(let row=rows-1;row>=0;row--)border.push(grid[row*(columns+1)]);
    windowBezel(border.map(({point})=>point),'Continuous front windshield',border.map(({normal})=>normal),polished);
  }
  const doorSillY=bodyPoint([0,-.43,-.60])[1];
  const panelLine=standard(0x53636a,{transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide});
  function addDoorOutlines(){
    // Trace the door in finished coordinates and fit both edges of the seam to the cabin skin.
    const path=new THREE.Path(),front=-1.678;
    path.moveTo(-.80,.073);
    path.lineTo(front+.078,.073);
    path.quadraticCurveTo(front,.073,front,-.005);
    path.lineTo(front,doorSillY+.12);
    path.quadraticCurveTo(front,doorSillY,front+.12,doorSillY);
    path.lineTo(-.815,doorSillY);
    path.quadraticCurveTo(-.69,doorSillY,-.69,doorSillY+.13);
    path.lineTo(-.69,-.033);
    path.quadraticCurveTo(-.69,.073,-.80,.073);
    const samples=path.getSpacedPoints(Math.ceil(path.getLength()/.012)).slice(0,-1);
    const skin=[fuselage,...classicStripes];
    for(const side of [-1,1]){
      const vertices=[],indices=[];
      const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(-side,0,0));
      for(let i=0;i<samples.length;i++){
        const point=samples[i],previous=samples[(i+samples.length-1)%samples.length],next=samples[(i+1)%samples.length];
        const tangent=next.clone().sub(previous).normalize();
        for(const offset of [-.0045,.0045]){
          const y=point.y+tangent.x*offset,z=point.x-tangent.y*offset;
          ray.ray.origin.set(side*2,y,z);
          const hit=ray.intersectObjects(skin,false)[0];
          if(!hit)throw new Error('The door outline must fit the cabin skin');
          vertices.push(hit.point.x+side*.008,y,z);
        }
        const a=i*2,b=((i+1)%samples.length)*2;
        indices.push(a,a+1,b,a+1,b+1,b);
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const outline=mesh(group,geometry,panelLine);outline.name=(side<0?'Left':'Right')+' door seam';
      outline.userData.noShadow=true;
      outline.receiveShadow=true;
    }
  }
  for(const side of [-1,1]){
    const label=side<0?'Left':'Right';
    sideWindow(side,FRONT_SIDE_WINDOW_PROFILE,label+' front side window');
    sideWindow(side,REAR_WINDOW_PROFILE,label+' rear side window');
    box(group,.035,.035,.18,teal,side*.746,.25,-.03);
  }
  // The wing's outer panels taper and round off as in the three-view drawing.
  // Split the skin at the paint boundary: overlapping red shells caused depth fighting.
  const wingBaseY=1.27,flapChord=.5;
  const {hingeGap,hingeCenter}=CESSNA_CONTROL_SECTION;
  const hingeY=wingBaseY+hingeCenter,tipJoin=5.98;
  const wingLeadingAt=x=>-.95+Math.max(0,x-2.75)/(6.14-2.75)*.18;
  const tipLeading=wingLeadingAt(tipJoin);
  const flapBreak=2.75,flapHingeZ=.4,aileronTipSpan=6.18,aileronTipHingeZ=.02,aileronTipTrailingZ=.48;
  const aileronSlope=(aileronTipHingeZ-flapHingeZ)/(aileronTipSpan-flapBreak);
  const aileronHingeAt=x=>flapHingeZ+(x-flapBreak)*aileronSlope;
  const aileronPivotZ=aileronHingeAt(0),tipRootTrailing=aileronHingeAt(tipJoin)-hingeGap;
  const flapTrailing=flapHingeZ-hingeGap,tipTrailing=aileronTipHingeZ-hingeGap;
  const tipApexZ=(tipLeading+tipTrailing)/2;
  const aileronRoot=2.78,aileronEnd=tipJoin-.018;
  const aileronTrailingAt=x=>THREE.MathUtils.lerp(aileronHingeAt(aileronRoot)+.5,aileronTipTrailingZ,(x-aileronRoot)/(aileronTipSpan-aileronRoot));
  const wingTrailingAt=x=>x<=flapBreak?flapHingeZ+flapChord:aileronTrailingAt(x);
  const trailingInset=.21;
  const tipSweepPower=Math.log((6.24-aileronTipSpan)/trailingInset)/Math.log((tipTrailing-tipApexZ)/(aileronTipTrailingZ-tipApexZ));
  // The red cap is a fixed airfoil from the leading edge through the trailing edge.
  function wingtipEdge(z){
    if(z<=tipApexZ){
      const t=(z-tipLeading)/(tipApexZ-tipLeading);
      return 6.24-.185*(1-Math.sqrt(Math.max(0,t*(2-t))));
    }
    const t=(z-tipApexZ)/(aileronTipTrailingZ-tipApexZ);
    return 6.24-trailingInset*t**tipSweepPower;
  }
  const wing=mesh(group,cessnaWingGeometry([[-tipJoin,tipLeading],[-2.75,-.95],[2.75,-.95],[tipJoin,tipLeading],[tipJoin,tipRootTrailing],[flapBreak,flapTrailing],[-flapBreak,flapTrailing],[-tipJoin,tipRootTrailing]],wingTrailingAt),cream,0,wingBaseY,0);wing.name='Tapered high wing';wing.userData.roundedLeadingEdge=true;
  const flaps=[],ailerons=[],elevators=[],ribbedControls=new Map();
  wing.updateMatrixWorld(true);
  for(const side of [-1,1]){
    const hinge=new THREE.Group();hinge.name=side<0?'Left flap':'Right flap';hinge.position.set(0,hingeY,flapHingeZ);group.add(hinge);
    const rootLeading=.588,rootTrailing=.625;
    const flapPlanform=[[side*rootLeading,0],[side*flapBreak,0],[side*flapBreak,flapChord],[side*rootLeading,flapChord]];
    const flapGeometry=cessnaControlGeometry(flapPlanform,x=>wingLeadingAt(x)-flapHingeZ);
    // Sweep the inboard edge back out slightly so the trailing corner clears the cabin at full flap.
    const {position,uv}=flapGeometry.attributes;
    for(let i=0;i<position.count;i++){
      if(Math.abs(position.getX(i))>=flapBreak-.001)continue;
      const x=side*THREE.MathUtils.lerp(rootLeading,rootTrailing,position.getZ(i)/flapChord);
      position.setX(i,x);uv.setX(i,x/8);
    }
    flapGeometry.computeVertexNormals();
    const flap=mesh(hinge,flapGeometry,polished?cream:teal,0,-hingeCenter);
    flap.name='Inboard flap panel';
    if(polished)ribbedControls.set(flap,flapPlanform);
    hinge.userData.side=side;flaps.push(hinge);
    const aileron=new THREE.Group();aileron.name=side<0?'Left aileron':'Right aileron';aileron.userData.side=side;aileron.position.set(0,hingeY,aileronPivotZ);group.add(aileron);
    const innerHinge=aileronHingeAt(aileronRoot)-aileronPivotZ;
    const outerHinge=aileronHingeAt(aileronEnd)-aileronPivotZ;
    const axisStart=new THREE.Vector3(...wingPoint([0,hingeY,aileronPivotZ]));
    const axisEnd=new THREE.Vector3(...wingPoint([1,hingeY,aileronPivotZ+side*aileronSlope]));
    aileron.userData.hingeAxis=axisEnd.sub(axisStart).normalize();
    const aileronPlanform=[[side*aileronRoot,innerHinge],[side*aileronEnd,outerHinge],
      [side*aileronEnd,aileronTrailingAt(aileronEnd)-aileronPivotZ],[side*aileronRoot,innerHinge+.5]];
    const aileronSkin=mesh(aileron,cessnaControlGeometry(aileronPlanform,x=>wingLeadingAt(x)-aileronPivotZ),cream,0,-hingeCenter);
    if(polished)ribbedControls.set(aileronSkin,aileronPlanform);
    ailerons.push(aileron);
    const tipPlanform=[[side*tipJoin,tipLeading],[side*6.24,tipLeading],[side*6.24,tipTrailing],[side*tipJoin,tipRootTrailing]];
    const tipTrailingAt=x=>THREE.MathUtils.lerp(aileronTrailingAt(tipJoin),aileronTipTrailingZ,(x-tipJoin)/(6.24-tipJoin));
    const tip=mesh(group,cessnaWingGeometry(tipPlanform,tipTrailingAt,wingtipEdge),gold,0,wingBaseY,0);tip.name=(side<0?'Left':'Right')+' red wingtip';tip.userData.roundedLeadingEdge=true;
    const strutSpan=side*2.85,strutZ=wingLeadingAt(Math.abs(strutSpan))+.12;
    // Match the finished fore-aft position even though wing and body use different station maps.
    const strutMountZ=bodySourceZAt(wingPoint([strutSpan,0,strutZ])[2]),strutMountY=doorSillY+.12;
    const doorMount=sideSurface(side,bodySourceYAt(strutMountZ,strutMountY),strutMountZ);
    doorMount[0]-=side*.042;
    const wingSeat=new THREE.Raycaster(new THREE.Vector3(strutSpan,0,strutZ),new THREE.Vector3(0,1,0)).intersectObject(wing,false)[0];
    if(!wingSeat)throw new Error('The strut needs a wing mounting surface');
    const strut=rod(group,doorMount,[strutSpan,wingSeat.point.y+.025,strutZ],.045,polished?cream:teal);
    strut.name=(side<0?'Left':'Right')+' wing strut';
    strut.userData.wingStrut=true;
    const lightX=side*6.1492,lightZ=tipApexZ;
    tip.updateMatrixWorld(true);
    const lightMount=new THREE.Raycaster(new THREE.Vector3(lightX,2,lightZ),new THREE.Vector3(0,-1,0)).intersectObject(tip,false)[0];
    if(!lightMount)throw new Error('The navigation lens needs a wingtip mounting surface');
    const light=mesh(group,new THREE.SphereGeometry(.055,8,6),
      standard(side<0?0xe35e3e:0x8ecb96,{emissive:side<0?0x8e2113:0x2b6e38}),lightX,lightMount.point.y,lightZ);
    light.name='Wingtip light';
  }
  const tailY=.23,tailHinge=4.10,tailControlChordScale=.75*.90;
  const rootCorner=.37,paintLine=1.79,trailingCorner=1.84;
  const trailingAt=x=>THREE.MathUtils.lerp(4.96,4.70,(x-rootCorner)/(trailingCorner-rootCorner));
  const outerHingeSpan=1.99,outerHingeEnd=4.116;
  const outerSpanAt=z=>THREE.MathUtils.lerp(trailingCorner,outerHingeSpan,(4.70-z)/(4.70-outerHingeEnd));
  // Keep the elevator's outboard edge straight between its trailing corner and the hinge.
  const tailStations=[
    [0,3.20,4.62],
    [.15,3.22,4.132],
    [rootCorner,3.233,4.62,trailingAt(rootCorner)],
    [.72,3.33,4.55,trailingAt(.72)],
    [paintLine,3.5115,4.444,trailingAt(paintLine)],
    [trailingCorner,3.522,4.43,trailingAt(trailingCorner)],
    [outerSpanAt(4.57),3.53,4.34,4.57],
    [outerSpanAt(4.39),3.545,4.24,4.39],
    [outerHingeSpan,3.62,outerHingeEnd],
  ].map(([x,leading,sectionEnd,movingEnd=sectionEnd])=>[x,leading,tailHinge,sectionEnd,movingEnd-sectionEnd]);
  // The widest part of the rounded edge is ahead of the hinge.
  const elevatorTipStations=tailStations.filter(([x])=>x>=paintLine);
  const fixedTipStations=[
    ...elevatorTipStations,
    [1.995,3.635,4.02,4.116],
    [2.012,3.69,3.935,4.116],
    [2.02,3.77,3.82,4.116],
  ];
  const stationsOnSide=(stations,side)=>side>0?stations:stations.map(([x,...chord])=>[-x,...chord]).reverse();
  const inboardStations=tailStations.filter(([x])=>x<=paintLine);
  const stabilizerStations=[...stationsOnSide(inboardStations.slice(1),-1),...inboardStations];
  const stabilizer=mesh(group,horizontalTailGeometry(stabilizerStations,false,1,{capStart:false,capEnd:false}),cream,0,tailY);
  stabilizer.name='Horizontal stabilizer';
  for(const side of [-1,1]){
    const label=side<0?'Left':'Right';
    // The fixed and moving paint start at the same span station without overlapping faces.
    const tipCaps={capStart:side<0,capEnd:side>0};
    const innerCaps={capStart:side>0,capEnd:side<0};
    const fixedTip=mesh(stabilizer,horizontalTailGeometry(stationsOnSide(fixedTipStations,side),false,1,tipCaps),gold);
    fixedTip.name=label+' red stabilizer tip';
    const elevator=new THREE.Group();
    elevator.name=label+' elevator';
    elevator.position.set(0,tailY,tailHinge);group.add(elevator);
    const elevatorGeometry=(stations,caps)=>horizontalTailGeometry(stationsOnSide(stations,side),true,tailControlChordScale,caps).translate(0,0,-tailHinge);
    const elevatorSkin=mesh(elevator,elevatorGeometry(inboardStations.slice(1),innerCaps),polished?cream:teal);
    elevatorSkin.name='Elevator airfoil';
    if(polished)ribbedControls.set(elevatorSkin,null);
    const elevatorTip=mesh(elevator,elevatorGeometry(elevatorTipStations,tipCaps),gold);
    elevatorTip.name=label+' red elevator tip';
    elevators.push(elevator);
  }
  // The side trace has a low dorsal fillet, a steep rounded crown, and a tapered rudder.
  function quadratic(a,control,b,steps=10){return Array.from({length:steps},(_,i)=>{const t=(i+1)/steps;return a.map((v,k)=>(1-t)*(1-t)*v+2*(1-t)*t*control[k]+t*t*b[k]);});}
  const rudderHinge=4.179,finCrown=1.97,paintEdge=1.84;
  const dorsalHeight=.57,finFoot=[3.25,.83],leadingSlope=3.84,shoulderHeight=1.72;
  const finShoulder=[finFoot[0]+(shoulderHeight-finFoot[1])/leadingSlope,shoulderHeight];
  // Match the fillets' tangents to the level dorsal edge and the straight leading edge.
  const dorsalControl=[finFoot[0]-(finFoot[1]-dorsalHeight)/leadingSlope,dorsalHeight];
  const crownControl=[finShoulder[0]+(finCrown-finShoulder[1])/leadingSlope,finCrown];
  const tailOutline=[[1.62,dorsalHeight],[2.76,dorsalHeight],...quadratic([2.76,dorsalHeight],dorsalControl,finFoot),
    finShoulder,...quadratic(finShoulder,crownControl,[3.685,finCrown]),[rudderHinge,finCrown],[rudderHinge,.10]];
  function tailCrownGeometry(outline,min,max,isRudder=false){
    const geometry=verticalTailGeometry(outline,min,max,isRudder),position=geometry.attributes.position;
    // Rake both crowns along the same line while holding the rest of the fin profile.
    for(let i=0;i<position.count;i++){
      const y=position.getY(i),z=position.getZ(i);
      const blend=THREE.MathUtils.clamp((y-1.70)/(finCrown-1.70),0,1);
      position.setY(i,y+.18*(3.77-z)*blend);
    }
    geometry.computeVertexNormals();
    return geometry;
  }
  const tail=mesh(group,tailCrownGeometry(tailOutline,.10,paintEdge),polished?cream:teal);tail.name='Swept vertical tail';
  const tailCap=mesh(group,tailCrownGeometry(tailOutline,paintEdge,finCrown),gold);tailCap.name='Red vertical tail tip';
  const rudder=new THREE.Group();rudder.name='Rudder';rudder.position.set(0,.15,rudderHinge);group.add(rudder);
  const rudderAxis=new THREE.Vector3(0,1,0);
  const keelY=bodyPoint([0,-.074,4.10])[1];
  const rudderBottom=.15+(keelY+.48)/FIN_HEIGHT_SCALE;
  const lowerCurve=[4.93,rudderBottom+.045];
  const rudderOutline=[[rudderHinge,rudderBottom],[rudderHinge,finCrown],[4.57,finCrown],
    ...quadratic([4.57,finCrown],[4.72,finCrown],[4.77,1.80]),[5.19,.40],
    ...quadratic([5.19,.40],[5.26,rudderBottom+.15],lowerCurve),
    ...quadratic(lowerCurve,[4.65,rudderBottom],[rudderHinge,rudderBottom])]
    .map(([z,y])=>[rudderHinge+(z-rudderHinge)*tailControlChordScale,y]);
  const rudderMesh=mesh(rudder,tailCrownGeometry(rudderOutline,rudderBottom,paintEdge,true).translate(0,-.15,-rudderHinge),polished?cream:teal);rudderMesh.name='Plain rudder skin';
  const rudderCap=mesh(rudder,tailCrownGeometry(rudderOutline,paintEdge,finCrown,true).translate(0,-.15,-rudderHinge),gold);rudderCap.name='Red rudder tip';
  // Tricycle landing gear with streamlined fairings and visible lower tires.
  const wheelGearStart=group.children.length;
  const wheels=[],gearWhite=standard(0xffffff,{metalness:.05,roughness:.5});
  function addWheelFairing(name,[x,y,z],[width,height,length]){
    const fairing=mesh(group,new THREE.SphereGeometry(1,24,16),cream,x,y,z);
    fairing.scale.set(width,height,length);fairing.name=name;
    const bandStart=Math.acos(.06/height);
    const stripe=mesh(group,new THREE.SphereGeometry(1,24,4,0,Math.PI*2,bandStart,Math.PI/2-bandStart),teal,x,y,z);
    stripe.scale.set(width+.002,height+.002,length+.002);stripe.name='Wheel fairing stripe';
  }
  for(const side of [-1,1]){
    rod(group,[side*.4,-.48,.28],[side*1.22,-1.48,.82],.065,gearWhite);
    const tire=mesh(group,new THREE.CylinderGeometry(.45,.45,.25,16),dark,side*1.22,-1.55,.82);tire.rotation.z=Math.PI/2;wheels.push(tire);
    if(polished){const hub=mesh(group,new THREE.CylinderGeometry(.22,.22,.27,16),gold,side*1.22,-1.55,.82);hub.rotation.z=Math.PI/2;hub.name='Wheel hub';}
    addWheelFairing('Main wheel fairing',[side*1.22,-1.36,.82],[.28,.34,.72]);
  }
  rod(group,[0,-.48,-2.52],[0,-1.57,-2.52],.055,gearWhite);
  const noseTire=mesh(group,new THREE.CylinderGeometry(.36,.36,.2,16),dark,0,-1.64,-2.52);noseTire.rotation.z=Math.PI/2;wheels.push(noseTire);
  addWheelFairing('Nose wheel fairing',[0,-1.48,-2.52],[.235,.29,.58]);
  const wheelGear=group.children.slice(wheelGearStart);
  // A single two-blade propeller, with the original orange spinner.
  const spinnerRadius=.225;
  addRecessedIntakes(group,fuselage,hullMaterial,spinnerRadius*CESSNA_PROPELLER_SCALE);
  if(polished)addRedCowling(group,fuselage,teal);
  const propeller=new THREE.Group();propeller.position.set(0,.02,CESSNA_PROPELLER_Z);propeller.rotation.z=.5;group.add(propeller);
  const bladeProfile=[
    [0,-1],[.38,-.924],[.707,-.707],[.924,-.383],[1,0],
    [.924,.383],[.707,.707],[.615,.79],[.57,.94],[.515,.985],[.445,1],[0,1],
  ].map(point=>new THREE.Vector2(...point));
  const bladeSegments=16,bladeGeometry=new THREE.LatheGeometry(bladeProfile,bladeSegments);
  const tipStart=bladeProfile.findIndex(point=>point.y===.79)*6,segmentLength=(bladeProfile.length-1)*6;
  const bladeIndices=bladeGeometry.index.array,darkIndices=[],tipIndices=[];
  for(let i=0;i<bladeSegments;i++){
    const start=i*segmentLength;
    darkIndices.push(...bladeIndices.subarray(start,start+tipStart));
    tipIndices.push(...bladeIndices.subarray(start+tipStart,start+segmentLength));
  }
  bladeGeometry.setIndex([...darkIndices,...tipIndices]);
  bladeGeometry.addGroup(0,darkIndices.length,0);
  bladeGeometry.addGroup(darkIndices.length,tipIndices.length,1);
  const bladeMaterials=[dark,standard(0xf2f2ed,{roughness:.55})];
  const propellerBlades=[];
  for(const side of [-1,1]){
    const geometry=side<0?bladeGeometry.clone().rotateX(Math.PI):bladeGeometry;
    const blade=mesh(propeller,geometry,bladeMaterials,0,side*.73,0);blade.scale.set(.095,.77,.035);blade.rotation.z=side*.06;blade.name='Propeller blade';
    propellerBlades.push(blade);
  }
  // Align the spinner shoulder with the cowling and keep its original forward reach.
  const cowlingFace=(bodyPoint([0,0,sections[0][0]])[2]-CESSNA_PROPELLER_Z)/CESSNA_PROPELLER_SCALE;
  const spinnerDepth=.405;
  const spinnerGeometry=new THREE.SphereGeometry(1,24,16);
  const spinnerPositions=spinnerGeometry.attributes.position;
  const spinnerProfile=[];
  for(let i=0;i<spinnerPositions.count;i++){
    const z=spinnerPositions.getZ(i);
    const shapedZ=z*(z<0?1.5:.29);
    spinnerPositions.setZ(i,shapedZ);
    spinnerProfile.push(cowlingFace+shapedZ*spinnerDepth);
  }
  spinnerGeometry.setAttribute('spinnerProfile',new THREE.Float32BufferAttribute(spinnerProfile,1));
  spinnerGeometry.computeVertexNormals();
  // Keep the spinner smooth and carry the dark ring right to the cowling plane.
  const spinnerMaterial=gold.clone(),ringColor=new THREE.Color(SPINNER_RING_COLOR);
  spinnerMaterial.userData.solidPaint=true;
  const ringWidth=.019;
  spinnerMaterial.onBeforeCompile=shader=>{
    shader.uniforms.spinnerRingColor={value:ringColor};
    shader.vertexShader='attribute float spinnerProfile; varying float spinnerAxial;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nspinnerAxial=spinnerProfile;');
    shader.fragmentShader='uniform vec3 spinnerRingColor; varying float spinnerAxial;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float ringDistance=${(cowlingFace-ringWidth).toFixed(3)}-spinnerAxial;
      float feather=max(fwidth(ringDistance),1e-6);
      float paintedSpinner=smoothstep(-feather,feather,ringDistance);
      diffuseColor.rgb=mix(spinnerRingColor,diffuseColor.rgb,paintedSpinner);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(.58,roughnessFactor,paintedSpinner);
    `);
  };
  const spinner=mesh(propeller,spinnerGeometry,spinnerMaterial,0,0,cowlingFace);spinner.scale.set(spinnerRadius,spinnerRadius,spinnerDepth);spinner.name='Recessed propeller spinner';
  if(polished){
    // Keep panel seam lines; rivet heads are supplied by the metal image only.
    group.updateMatrixWorld(true);
    const seamPoints=[];
    function skinPoint(side,y,z,target=fuselage){
      const ray=new THREE.Raycaster(new THREE.Vector3(side*3,y,z),new THREE.Vector3(-side,0,0)),hit=ray.intersectObject(target,false)[0];
      if(!hit)return null;const normal=hit.face.normal.clone().transformDirection(target.matrixWorld);return{position:hit.point.clone().addScaledVector(normal,.002),normal};
    }
    function row(points){let previous=null;for(const point of points){if(point){if(previous)seamPoints.push(...previous.position.toArray(),...point.position.toArray());previous=point;}else previous=null;}}
    function profile(z){let i=sections.findIndex((p,i)=>i<sections.length-1&&z>=p[0]&&z<=sections[i+1][0]);i=Math.max(0,i);const a=sections[i],b=sections[i+1],t=(z-a[0])/(b[0]-a[0]);return{bottom:a[3]+(b[3]-a[3])*t,top:a[2]+(b[2]-a[2])*t};}
    const inWindow=(y,z)=>y>.32&&z>WINDSHIELD_SILL.z&&z<1.08;
    for(const side of [-1,1]){
      const cabin=profile(-.6);
      for(const fraction of [.18,.43,.78]){
        const height=bodyPoint([0,THREE.MathUtils.lerp(cabin.bottom,cabin.top,fraction),-.6])[1];
        const points=[];
        for(let z=-3.23;z<4.10;z+=.12){
          const p=profile(z);
          const y=fraction<.5?bodySourceYAt(z,height):THREE.MathUtils.lerp(p.bottom,p.top,fraction);
          points.push(y<=p.bottom||y>=p.top||inWindow(y,z)?null:skinPoint(side,y,z));
        }
        row(points);
      }
      for(const z of [-3.02,-1.86,-.94,.64,1.41,2.6,3.8]){const p=profile(z),points=[];for(let y=p.bottom+.06;y<p.top-.04;y+=.095)points.push(inWindow(y,z)?null:skinPoint(side,y,z));row(points);}
      for(const z of [3.78,4.1]){const points=[];for(let y=.4;y<1.8;y+=.12)points.push(skinPoint(side,y,z,tail));row(points);}
    }
    const down=new THREE.Vector3(0,-1,0);
    for(const x of [-4.5,-2.75,2.75,4.5]){
      const points=[];
      for(let i=0;i<=16;i++){
        const z=-.72+1.07*i/16;
        const hit=new THREE.Raycaster(new THREE.Vector3(x,wingBaseY+.3,z),down).intersectObject(wing,false)[0];
        points.push(hit?{position:hit.point.clone().addScaledVector(down,-.003)}:null);
      }
      row(points);
    }
    const joinPoints=[];
    for(let i=0;i<seamPoints.length;i+=3)joinPoints.push(new THREE.Vector3().fromArray(seamPoints,i));
    addSeam('Metal panel seams',joinPoints,.008,panelLine,true);
  }
  if(polished){
    const controlSkin=cream.clone();controlSkin.name='Plain silver control surfaces';
    controlSkin.color.set(0xbfc2c1);controlSkin.roughness=.24;controlSkin.envMapIntensity=1.18;
    controlSkin.userData.neutralCessnaControlReflections=true;
    const movingSurfaces=new Set([...flaps,...ailerons,...elevators,rudder]);
    // Keep the same physical tile size on fixed wings, tail surfaces, struts, and gear.
    group.traverse(part=>{
      if(!part.isMesh||part===fuselage||![cream,gearWhite].includes(part.material))return;
      for(let ancestor=part.parent;ancestor;ancestor=ancestor.parent){
        if(movingSurfaces.has(ancestor)){
          if(ribbedControls.has(part)){
            part.material=controlSkin.clone();
            addControlSurfaceRibs(part.material,part.geometry,ribbedControls.get(part));
          }else part.material=controlSkin;
          return;
        }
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
  const aircraft=applyReferenceProportions({group,propeller,flaps,ailerons,elevators,rudder,rudderAxis,wheels,wheelGear,
    floatFinish:{skin:hullMaterial,hardware:polished?cream:teal,redTrim:polished?gold:null,stripe:polished?null:teal,pinstripe:polished?null:gold}});
  aircraft.updatePropellerBlur=addRotorBlur(propeller,propellerBlades,{
    radius:1.15,from:1000,to:2050,tipBands:[[.92,'rgba(238,234,218,.14)'],[.97,'rgba(238,234,218,.12)']],
  });
  addAirframeWeathering(fuselageMaterial,[
    [fuselage.worldToLocal(new THREE.Vector3(.43,-1.07,-2.56)).toArray(),[.31,.21,.93],.23],
    [fuselage.worldToLocal(new THREE.Vector3(.62,-1.33,-1.15)).toArray(),[.26,.12,.65],.12],
  ]);
  for(const strut of group.children.filter(part=>part.userData.wingStrut)){
    const [bodyEnd,wingEnd]=strut.userData.rodEnds;
    const bodyMount=new THREE.Vector3(...bodyPoint(bodyEnd)),wingMount=new THREE.Vector3(...wingPoint(wingEnd));
    addStrutFitting(group,bodyMount,wingMount,.050);
    addStrutFitting(group,wingMount,bodyMount,.050);
    const side=Math.sign(bodyMount.x);
    addPanelFasteners(fuselage,'Strut fuselage attachment screws',[-.075,.075].map(z=>
      fuselage.worldToLocal(bodyMount.clone().add(new THREE.Vector3(0,0,z))).toArray()),[side,0,0],.017);
    addPanelFasteners(wing,'Strut wing attachment screws',[-.085,.085].map(z=>
      wing.worldToLocal(wingMount.clone().add(new THREE.Vector3(0,0,z))).toArray()),[0,-1,0],.017);
  }
  addDoorOutlines();
  return addCessnaLandingLights(addAircraftLights(addRudderDetails(aircraft)));
}

const terrainGrid = { x: -7000 * VALLEY_WIDTH_SCALE, z: -9500, width: 14000 * VALLEY_WIDTH_SCALE, length: 34000, cols: 112 * VALLEY_WIDTH_SCALE, rows: 280 };
const terrainStepX = terrainGrid.width / terrainGrid.cols;
const terrainStepZ = terrainGrid.length / terrainGrid.rows;
const terrainColumn = x => (x - terrainGrid.x) / terrainStepX;
const southdellDetail = { left: terrainColumn(125), right: terrainColumn(4750), north: 178, south: 239, factor: 4 };

function gridTerrainHeight(col, row) {
  return terrainHeight(terrainGrid.x + col * terrainStepX, terrainGrid.z + row * terrainStepZ);
}

function interpolateTerrainCell(col, row, divisions, sample) {
  const unit = 1 / divisions;
  const left = Math.min(Math.floor(col * divisions) * unit, terrainGrid.cols - unit);
  const north = Math.min(Math.floor(row * divisions) * unit, terrainGrid.rows - unit);
  const x = (col - left) * divisions, z = (row - north) * divisions;
  const ne = sample(left + unit, north), sw = sample(left, north + unit);
  if (x + z <= 1) return (1 - x - z) * sample(left, north) + x * ne + z * sw;
  return (x + z - 1) * sample(left + unit, north + unit) + (1 - x) * sw + (1 - z) * ne;
}

function detailedTerrainHeight(col, row) {
  const { left, right, north, south } = southdellDetail;
  // Use the coarse edge heights where the finer mesh meets the valley mesh.
  if (col <= left || col >= right || row <= north || row >= south) {
    return interpolateTerrainCell(col, row, 1, gridTerrainHeight);
  }
  return gridTerrainHeight(col, row);
}

function groundMeshHeight(x, z) {
  const col = (x - terrainGrid.x) / terrainStepX, row = (z - terrainGrid.z) / terrainStepZ;
  const { left, right, north, south, factor } = southdellDetail;
  if (col >= left && col < right && row >= north && row < south) {
    return interpolateTerrainCell(col, row, factor, detailedTerrainHeight);
  }
  return interpolateTerrainCell(col, row, 1, gridTerrainHeight);
}

function makeValleyTerrainGeometry() {
  const { x, z, width, length, cols, rows } = terrainGrid;
  const geometry = new THREE.PlaneGeometry(width, length, cols, rows);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(x + width / 2, 0, z + length / 2);
  const original = geometry.getAttribute('position');
  for (let i = 0; i < original.count; i++) {
    original.setY(i, terrainHeight(original.getX(i), original.getZ(i)));
  }

  const { left, right, north, south, factor } = southdellDetail;
  const positions = Array.from(original.array);
  const detailCols = (right - left) * factor;
  const detailRows = (south - north) * factor;
  for (let row = 0; row <= detailRows; row++) {
    for (let col = 0; col <= detailCols; col++) {
      const c = left + col / factor, r = north + row / factor;
      positions.push(x + c * terrainStepX, detailedTerrainHeight(c, r), z + r * terrainStepZ);
    }
  }

  const indices = [];
  const coarse = geometry.getIndex().array;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (col < left || col >= right || row < north || row >= south) {
        const start = (row * cols + col) * 6;
        indices.push(...coarse.subarray(start, start + 6));
        continue;
      }
      const stride = detailCols + 1;
      const start = original.count + (row - north) * factor * stride + (col - left) * factor;
      for (let j = 0; j < factor; j++) {
        for (let i = 0; i < factor; i++) {
          const a = start + j * stride + i;
          indices.push(a, a + stride, a + 1, a + stride, a + stride + 1, a + 1);
        }
      }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.deleteAttribute('normal');
  geometry.deleteAttribute('uv');
  geometry.setIndex(indices);
  return geometry.toNonIndexed();
}

function addSouthdellWaterGeometry(positions, indices) {
  const center = positions.length / 3;
  positions.push(...southdellLakeCenter);
  for (const [x, z] of southdellLakeShore) positions.push(x, southdellLakeLevel, z);
  for (let i = 0; i < southdellLakeShore.length; i++) {
    indices.push(center, center + 1 + (i + 1) % southdellLakeShore.length, center + 1 + i);
  }

  for (const stream of southdellStreams) {
    const start = positions.length / 3;
    for (let i = 0; i < stream.length; i++) {
      const [x, z, level, width] = stream[i];
      const prev = stream[Math.max(0, i - 1)], next = stream[Math.min(stream.length - 1, i + 1)];
      const dx = next[0] - prev[0], dz = next[1] - prev[1];
      const scale = width / Math.hypot(dx, dz);
      const offsetX = dz * scale, offsetZ = dx * scale;
      for (const side of [-1, 1]) {
        const px = x + side * offsetX, pz = z - side * offsetZ;
        const y = southdellWaterSurface(px, pz, level) - .12;
        positions.push(px, y, pz);
      }
      if (i > 0) {
        const a = start + (i - 1) * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
  }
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
  const geo=makeValleyTerrainGeometry();
  geo.computeVertexNormals();
  const positions=geo.attributes.position,colors=new Float32Array(positions.count*3),color=new THREE.Color();
  const southernTerrainRandom=randomGenerator(9731);
  const outerTerrainRandom=randomGenerator(24836);
  const terrainColorBoundaryZ=terrainGrid.z+140*terrainStepZ;
  for(let i=0;i<positions.count;i+=3){
    const y=(positions.getY(i)+positions.getY(i+1)+positions.getY(i+2))/3,x=positions.getX(i),z=positions.getZ(i);
    if(y+Math.sin(x*.004+z*.003)*85>1580)color.set(0xe9e9db);
    else if(y>1050)color.set(0x829589).lerp(new THREE.Color(0xb9bcb1),Math.min(1,(y-1050)/500));
    else if(y>420)color.set(0x4f7964).lerp(new THREE.Color(0x798b6c),(y-420)/800);
    else color.set(0x83a66d).lerp(new THREE.Color(0xb4bd7f),Math.sin(x*.0009+z*.001)*.25+.25);
    const rowZ=Math.min(z,positions.getZ(i+1),positions.getZ(i+2));
    const tintRandom=x< -7000||x>=7000?outerTerrainRandom:rowZ<terrainColorBoundaryZ?random:southernTerrainRandom;
    color.multiplyScalar(.91+tintRandom()*.16);for(let j=0;j<3;j++)color.toArray(colors,(i+j)*3);
  }
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));const terrain=mesh(scene,geo,standard(0xffffff,{vertexColors:true,flatShading:true}));terrain.receiveShadow=true;
  // A sinuous, reflective river is cut into the valley floor.
  const waterPositions=[],waterIndices=[];
  for(let i=0;i<=445;i++){const z=23875-i*75,x=riverX(z),width=riverWidth(z)*.92;waterPositions.push(x-width,RIVER_LEVEL,z,x+width,RIVER_LEVEL,z);if(i<445){const a=i*2;waterIndices.push(a,a+1,a+2,a+1,a+3,a+2);}}
  const riverVertices=waterPositions.length/3;
  addSouthdellWaterGeometry(waterPositions,waterIndices);
  const waterGeo=new THREE.BufferGeometry();
  const waterPosition=new THREE.Float32BufferAttribute(waterPositions,3);
  const lakeMask=new Float32Array(waterPosition.count);
  const streamStart=riverVertices+southdellLakeShore.length+1;
  lakeMask.fill(1,riverVertices,streamStart);
  for(let i=streamStart;i<waterPosition.count;i++){
    lakeMask[i]=southdellReflectionBlend(waterPosition.getX(i),waterPosition.getZ(i));
  }
  waterGeo.setAttribute('valleyLakeVertex',new THREE.BufferAttribute(lakeMask,1));
  const waterNormals=new THREE.Float32BufferAttribute(new Float32Array(waterPosition.count*3),3);
  const waterColors=new THREE.Float32BufferAttribute(new Float32Array(waterPosition.count*4),4);
  for(let i=0;i<waterPosition.count;i++){
    // Match the reflection angle and avoid double-blended color at the lake mouths.
    waterNormals.setXYZ(i,0,1,0);
    waterColors.setXYZW(i,1,1,1,i<riverVertices?.88:1);
  }
  waterGeo.setAttribute('position',waterPosition);
  waterGeo.setAttribute('normal',waterNormals);
  waterGeo.setAttribute('color',waterColors);
  waterGeo.setIndex(waterIndices);
  const water=mesh(scene,waterGeo,new THREE.MeshPhongMaterial({color:0x3bafb2,specular:0xffe0ab,shininess:110,transparent:true,vertexColors:true,side:THREE.DoubleSide}));
  water.name='Valley river and Southdell waters';
  const rippleGeometry=new THREE.BufferGeometry(),ripples=[];
  for(let i=0;i<450;i++){const z=random()*14000-8000,x=riverX(z)+(random()-.5)*155,len=5+random()*35;ripples.push(x,18.4,z,x+len,18.4,z+3);}
  for(let i=0;i<450;i++){
    const z=6000+southernTerrainRandom()*16600,x=riverX(z)+(southernTerrainRandom()-.5)*155,len=5+southernTerrainRandom()*35;
    ripples.push(x,18.4,z,x+len,18.4,z+3);
  }
  const lakeSurface=addSouthdellLakeSurface(scene,water.material.color);
  rippleGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ripples, 3));
  const defaultRiverRippleTint = 0xe7ead4;
  const defaultRiverRippleOpacity = .18;
  const riverRippleMaterial = new THREE.LineBasicMaterial({ color: defaultRiverRippleTint, transparent: true, opacity: defaultRiverRippleOpacity });
  const riverRippleLines = new THREE.LineSegments(rippleGeometry, riverRippleMaterial);
  riverRippleLines.name = 'Valley river ripples';
  scene.add(riverRippleLines);
  function setValleyPlusRiverRipples(enabled) {
    riverRippleMaterial.color.setHex(enabled ? 0x8fd2ff : defaultRiverRippleTint);
    riverRippleMaterial.opacity = enabled ? .42 : defaultRiverRippleOpacity;
  }
  // Fields and landing strip. Airport buildings and the town sit on the same flat apron.
  const taxiLineWidth=.55,parkingLineWidth=.45;
  const asphalt=standard(0x525458),paint=standard(0xe8e3ce,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),grass=standard(0x9fae70),road=standard(0x77797b),roof=standard(0x9f6751),stone=standard(0xd9c4a0),glass=standard(0x446c70,{roughness:.3});
  function shadeAsphalt(shader){
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      // Keep asphalt mostly gray under colored lighting and retain the baked runway markings.
      const vec3 pavementLuma=vec3(.2126,.7152,.0722);
      float asphaltMask=1.0-smoothstep(.22,.65,dot(diffuseColor.rgb,pavementLuma));
      outgoingLight=mix(outgoingLight,vec3(dot(outgoingLight,pavementLuma)),.65*asphaltMask);
      #include <opaque_fragment>
    `);
  }
  asphalt.onBeforeCompile=road.onBeforeCompile=shadeAsphalt;
  const designatorInset=72,runwayFocusDepth={value:0},runwayDarkening={value:0};
  function setRunwayDarkening(amount){runwayDarkening.value=amount;}
  const designatorPosition=new THREE.Vector3(AIRPORT.x,AIRPORT.elevation+.24,AIRPORT.z+AIRPORT.length/2-designatorInset);
  const focusInCamera=new THREE.Vector3();
  function updateRunwayFocus(camera,active){
    if(!active){runwayFocusDepth.value=0;return;}
    camera.updateMatrixWorld();
    runwayFocusDepth.value=Math.max(0,-focusInCamera.copy(designatorPosition).applyMatrix4(camera.matrixWorldInverse).z);
  }
  function paintPavement(context,widthMeters,lengthMeters,seed,tiled=false){
    const {width,height}=context.canvas;
    const noise=randomGenerator(seed);
    const patches=document.createElement('canvas');
    patches.width=Math.ceil(widthMeters/3);
    patches.height=Math.ceil(lengthMeters/5);
    const patchContext=patches.getContext('2d');
    const patchPixels=patchContext.createImageData(patches.width,patches.height);
    for(let i=0;i<patchPixels.data.length;i+=4){
      const shade=Math.round((noise()-.5)*20);
      patchPixels.data.set([82+shade,84+shade,88+shade,255],i);
    }
    if(tiled){
      const rowBytes=patches.width*4;
      for(let row=0;row<patchPixels.data.length;row+=rowBytes){
        patchPixels.data.copyWithin(row+rowBytes-4,row,row+4);
      }
      patchPixels.data.copyWithin(patchPixels.data.length-rowBytes,0,rowBytes);
    }
    patchContext.putImageData(patchPixels,0,0);
    context.drawImage(patches,0,0,width,height);

    const grain=document.createElement('canvas');
    grain.width=grain.height=128;
    const grainContext=grain.getContext('2d');
    const grainPixels=grainContext.createImageData(grain.width,grain.height);
    for(let i=0;i<grainPixels.data.length;i+=4){
      const variation=noise()-.5;
      const color=variation>0?255:0;
      const opacity=Math.abs(variation)*(variation>0?20:40);
      grainPixels.data.set([color,color,color,opacity],i);
    }
    grainContext.putImageData(grainPixels,0,0);
    // Bake both scales into the same map so moving lights reveal a fixed surface.
    context.save();
    context.scale(2,2);
    context.fillStyle=context.createPattern(grain,'repeat');
    context.fillRect(0,0,width/2,height/2);
    context.restore();
  }
  const tarmacTileSize=cloudrestAsphaltTileSize;
  const tarmacCanvas=document.createElement('canvas');
  tarmacCanvas.width=tarmacCanvas.height=1024;
  paintPavement(tarmacCanvas.getContext('2d'),tarmacTileSize,tarmacTileSize,8741,true);
  const tarmacMap=new THREE.CanvasTexture(tarmacCanvas);
  tarmacMap.name='Apron and taxiway asphalt';
  tarmacMap.colorSpace=THREE.SRGBColorSpace;
  tarmacMap.wrapS=tarmacMap.wrapT=THREE.RepeatWrapping;
  tarmacMap.anisotropy=8;
  const tarmac=standard(0xffffff,{map:tarmacMap});
  tarmac.onBeforeCompile=shadeAsphalt;
  function paintTaxiMarkings(context,markings,x=0,z=0){
    context.fillStyle='#ffda54';
    for(const [markX,markZ,w,d] of markings)context.fillRect(markX-x-w/2,markZ-z-d/2,w,d);
  }
  function pavedTarmac(parent,name,w,h,d,x,y,z,markings){
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(w*7);canvas.height=Math.ceil(d*7);
    const context=canvas.getContext('2d');
    context.scale(canvas.width/w,canvas.height/d);
    context.translate(w/2-x,d/2-z);
    // Use airport coordinates to keep the asphalt grain and painted lines continuous at joins.
    const pattern=context.createPattern(tarmacCanvas,'repeat');
    pattern.setTransform({a:tarmacTileSize/tarmacCanvas.width,d:tarmacTileSize/tarmacCanvas.height});
    context.fillStyle=pattern;
    context.fillRect(x-w/2,z-d/2,w,d);
    paintTaxiMarkings(context,markings);
    const map=new THREE.CanvasTexture(canvas);
    map.name=name+' with painted taxi markings';
    map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
    const surface=tarmac.clone();surface.map=map;surface.onBeforeCompile=shadeAsphalt;
    const pavement=box(parent,w,h,d,[tarmac,tarmac,surface,tarmac,tarmac,tarmac],x,y,z);
    pavement.name=name;
    pavement.receiveShadow=true;
    return pavement;
  }
  function pavedRunway(parent,airport,x,y,z,taxiMarkings,overlap){
    const {width,length}=airport,cross=airport===CLOUDREST_CROSS_RUNWAY,featured=airport===AIRPORT||airport===MAX8_CLOUDREST_RUNWAY||cross;
    const canvas=document.createElement('canvas');
    canvas.width=featured?512:256;canvas.height=featured?8192:4096;
    const context=canvas.getContext('2d');
    if(!featured)paintPavement(context,width,length,8731);
    context.translate(canvas.width/2,canvas.height/2);
    context.scale(canvas.width/width,canvas.height/length);
    if(featured){
      // Map the same asphalt in world coordinates before painting local runway markings.
      const cos=Math.cos(airport.heading??0),sin=Math.sin(airport.heading??0);
      const scale=tarmacTileSize/tarmacCanvas.width;
      const pattern=context.createPattern(tarmacCanvas,'repeat');
      pattern.setTransform({a:cos*scale,b:-sin*scale,c:sin*scale,d:cos*scale,
        e:-cos*x-sin*z,f:sin*x-cos*z});
      context.fillStyle=pattern;
      context.fillRect(-width/2,-length/2,width,length);
    }
    context.fillStyle='#f3f1e7';
    const rectangle=(centerX,centerZ,w,d)=>context.fillRect(centerX-w/2,centerZ-d/2,w,d);
    // The narrower Cloudrest runways use fewer stripes at the original size and spacing.
    const thresholdStripesPerSide=cross?2:featured?3:4;
    const thresholdStripeWidth=featured?2.8:2.5;
    const thresholdStripeSpacing=thresholdStripeWidth*2;
    const thresholdLength=45.7;
    for(const end of [-1,1]){
      const station=inset=>end*(length/2-inset);
      for(const side of [-1,1]){
        for(let stripe=0;stripe<thresholdStripesPerSide;stripe++){
          const lateral=width/4+(stripe-(thresholdStripesPerSide-1)/2)*thresholdStripeSpacing;
          rectangle(side*lateral,station(6+thresholdLength/2),thresholdStripeWidth,thresholdLength);
        }
        rectangle(side*width*.31,station(PAPI_THRESHOLD_INSET),5.5,30.5);
      }
      context.save();
      context.translate(0,station(designatorInset));
      if(end<0)context.rotate(Math.PI);
      context.scale(.14,.25);
      context.font='bold 100px Arial';
      context.textAlign='center';context.textBaseline='middle';
      context.fillText((airport.designators??['18','36'])[end<0?0:1],0,0);
      context.restore();
    }

    const centerlineLength=length-2*95,stripeLength=36.5;
    const stripeCount=Math.round((centerlineLength+24.4)/(stripeLength+24.4));
    const spacing=(centerlineLength-stripeLength)/(stripeCount-1);
    for(let stripe=0;stripe<stripeCount;stripe++){
      rectangle(0,-centerlineLength/2+stripeLength/2+stripe*spacing,.75,stripeLength);
    }
    paintTaxiMarkings(context,taxiMarkings,x,z);

    const texture=new THREE.CanvasTexture(canvas);
    texture.name=airport.name+' runway paint';texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=featured?16:8;
    const surface=asphalt.clone();surface.color.setHex(0xffffff);surface.map=texture;
    surface.customProgramCacheKey=()=>overlap?'cloudrest-cross-runway':featured?'cloudrest-runway-focus':'ridgeview-runway';
    const overlapBounds=overlap&&new THREE.Vector4(overlap.x-overlap.width/2,overlap.z-overlap.length/2,
      overlap.x+overlap.width/2,overlap.z+overlap.length/2);
    surface.onBeforeCompile=shader=>{
      shadeAsphalt(shader);
      if(overlapBounds){
        // Runway 18/36 supplies the pavement and markings inside the crossing.
        shader.uniforms.runwayOverlapBounds={value:overlapBounds};
        shader.vertexShader='varying vec2 runwayWorldXZ;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n runwayWorldXZ=(modelMatrix*vec4(transformed,1.0)).xz;');
        shader.fragmentShader='varying vec2 runwayWorldXZ;\n uniform vec4 runwayOverlapBounds;\n'+
          shader.fragmentShader.replace('#include <clipping_planes_fragment>',
            '#include <clipping_planes_fragment>\n if(all(greaterThanEqual(runwayWorldXZ,runwayOverlapBounds.xy)) && all(lessThanEqual(runwayWorldXZ,runwayOverlapBounds.zw))) discard;');
      }
      shader.uniforms.runwayDarkening=runwayDarkening;
      shader.fragmentShader='uniform float runwayDarkening;\n'+shader.fragmentShader
        .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
        .replace('#include <opaque_fragment>',`
          outgoingLight*=1.0-runwayDarkening*asphaltMask;
          // Give the paint and the asphalt between markings the same cast-shadow contrast.
          outgoingLight*=mix(.48,1.,getShadowMask());
          #include <opaque_fragment>
        `);
      if(featured){
        shader.uniforms.runwayFocusDepth=runwayFocusDepth;
        shader.fragmentShader='uniform float runwayFocusDepth;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
          #ifdef USE_MAP
            // Hold the whole designator in focus and soften paint outside that depth range.
            float distanceFromFocus=abs(vViewPosition.z-runwayFocusDepth);
            float bias=runwayFocusDepth>0.0?mix(-.35,1.55,smoothstep(11.0,39.0,distanceFromFocus)):0.0;
            diffuseColor*=texture2D(map,vMapUv,bias);
          #endif
        `);
      }
    };
    const materials=[asphalt,asphalt,surface,asphalt,asphalt,asphalt];
    const geometry=new THREE.BoxGeometry(width,RUNWAY_DECK.paved.thickness,length,1,1,airport===MAX8_CLOUDREST_RUNWAY?2:1);
    if(airport===MAX8_CLOUDREST_RUNWAY){
      const positions=geometry.attributes.position;
      for(let i=0;i<positions.count;i++)positions.setY(i,positions.getY(i)+cloudrestRunwayRise(z+positions.getZ(i)));
      geometry.computeVertexNormals();
    }
    const runway=mesh(parent,geometry,materials,x,y,z);
    runway.rotation.y=-(airport.heading??0);
    runway.name=airport.name+' paved runway';runway.receiveShadow=true;
    return runway;
  }
  const cloudrestZ=CLOUDREST_FIELD_Z,apron=AIRPORT_APRONS[0];
  const apronEast=apron.x+apron.w/2;
  const apronTaxiMarking=(start,z)=>[(start+apronEast)/2,z,apronEast-start,taxiLineWidth];
  const cloudrestTaxiMarkings=[apronTaxiMarking(-449,apron.taxiZ),apronTaxiMarking(-427,1324),[-418,apron.z,taxiLineWidth,195]];
  for(const offset of [205,265,375]){
    const z=cloudrestZ+offset;
    cloudrestTaxiMarkings.push([-433,z,34,parkingLineWidth],[-447,z,parkingLineWidth,16]);
  }
  const runwayY=AIRPORT.elevation+RUNWAY_DECK.paved.mid;
  const cloudrestRunway=pavedRunway(scene,AIRPORT,AIRPORT.x,runwayY,AIRPORT.z,[]);
  const cross=CLOUDREST_CROSS_RUNWAY;
  const crossRunway=pavedRunway(scene,cross,cross.x,runwayY,cross.z,[],AIRPORT);
  for(const runway of [AIRPORT,cross]){
    const shoulder=box(scene,runway.width+27,.04,runway.length+40,grass,runway.x,20.02,runway.z);
    shoulder.rotation.y=-(runway.heading??0);
    shoulder.receiveShadow=true;
  }
  const cloudrestApron=pavedTarmac(scene,'Cloudrest apron',apron.w,.12,apron.d,apron.x,20.12,apron.z,cloudrestTaxiMarkings);
  const concreteCanvas=document.createElement('canvas');
  concreteCanvas.width=concreteCanvas.height=256;
  const concreteContext=concreteCanvas.getContext('2d');
  concreteContext.drawImage(tarmacCanvas,0,0,256,256);
  concreteContext.fillStyle='#c5c1b5e6';concreteContext.fillRect(0,0,256,256);
  concreteContext.fillStyle='#847f743f';concreteContext.fillRect(0,0,256,2);concreteContext.fillRect(0,0,2,256);
  const concreteMap=new THREE.CanvasTexture(concreteCanvas);
  concreteMap.colorSpace=THREE.SRGBColorSpace;concreteMap.wrapS=concreteMap.wrapT=THREE.RepeatWrapping;
  concreteMap.anisotropy=8;
  const taxiConcrete=standard(0xffffff,{map:concreteMap});
  const taxiPaint=standard(0xffda54);
  const taxiways=new THREE.Group();taxiways.name='Cloudrest concrete taxiways and turnarounds';scene.add(taxiways);
  function layTaxiPavement(geometry,x,z,angle,material,y){
    geometry.rotateX(-Math.PI/2).rotateY(angle).translate(x,y,z);
    const {position,uv}=geometry.attributes;
    for(let i=0;i<uv.count;i++)uv.setXY(i,position.getX(i)/8,position.getZ(i)/8);
    const segment=new THREE.Mesh(geometry,material);segment.receiveShadow=true;taxiways.add(segment);
  }
  for(const {width,points,marking=true} of CLOUDREST_TAXIWAYS){
    const taxiY=AIRPORT.elevation+.181;
    const [startX,startZ]=points[0], [nextX,nextZ]=points[1];
    const startsOnApron=Math.abs(startX-apron.x)<apron.w/2&&Math.abs(startZ-apron.z)<apron.d/2&&nextX>apronEast;
    const renderedPoints=startsOnApron
      ? [[apronEast,startZ+(nextZ-startZ)*(apronEast-startX)/(nextX-startX)],...points.slice(1)]
      : points;
    // Butt the concrete against the asphalt so neither surface covers the other.
    for(const [x,z] of renderedPoints.slice(startsOnApron?1:0)){
      layTaxiPavement(new THREE.CircleGeometry(width/2,32),x,z,0,taxiConcrete,taxiY);
    }
    for(let i=1;i<renderedPoints.length;i++){
      const [ax,az]=renderedPoints[i-1],[bx,bz]=renderedPoints[i],dx=bx-ax,dz=bz-az;
      const length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz),x=(ax+bx)/2,z=(az+bz)/2;
      layTaxiPavement(new THREE.PlaneGeometry(width,length),x,z,angle,taxiConcrete,taxiY);
      if(marking)layTaxiPavement(new THREE.PlaneGeometry(taxiLineWidth,length),x,z,angle,taxiPaint,taxiY+.008);
    }
  }
  // Hangars, terminal, and watchtower.
  const hangars=[],metal=standard(0x8b9c98,{metalness:.35,roughness:.6}),trim=standard(0xd9dccb),roofMetal=standard(0x49635f,{metalness:.45}),safetyYellow=standard(0xe8b34f),lamp=standard(0xffe6ab,{emissive:0xffc66d,emissiveIntensity:.8});
  function hangarWallMaterial(source){
    const map=new THREE.TextureLoader().load(source);
    map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=4;
    const finish=standard(0xffffff,{map});
    finish.color.multiplyScalar(.90);
    return finish;
  }
  const sideWallMaterial=hangarWallMaterial(HANGAR_SIDE_WALL_TEXTURE);
  const backWallMaterial=hangarWallMaterial(HANGAR_BACK_WALL_TEXTURE);
  const hangarFloor=.2,sideWallZ=25.29,roofPitch=Math.atan2(7,26);
  // Height of the lower face of the sloping roof at a given distance from the ridge.
  const ceilingAt=z=>21.5+(13-Math.abs(z))*Math.tan(roofPitch)-.3/Math.cos(roofPitch);
  const sideWallHeight=ceilingAt(sideWallZ)-hangarFloor;
  const rearWallX=-23.49,sideWallFrontX=24;
  const sideWallWidth=sideWallFrontX-rearWallX;
  const sideWallPhoto=new THREE.PlaneGeometry(sideWallWidth,sideWallHeight).translate(0,sideWallHeight/2,0);
  // The painted brace ends sit just inside the image edges. Place them at the wall intersections.
  const sideWallUV=sideWallPhoto.attributes.uv;
  const sideBraceEndU=7/1065,sideBraceEndV=1-252/264;
  for(let i=0;i<sideWallUV.count;i++){
    sideWallUV.setXY(i,sideBraceEndU+sideWallUV.getX(i)*(1-2*sideBraceEndU),
      sideBraceEndV+sideWallUV.getY(i)*(1-sideBraceEndV));
  }
  const backWallWidth=2*sideWallZ,backWallImageWidth=1024,backWallImageHeight=320;
  const rearBraceEndInset=25,rearBraceEndV=1-312/backWallImageHeight;
  const rearBraceJointV=1-15/backWallImageHeight;
  const rearCrossBeamY=ceilingAt(sideWallZ)-.09;
  const backWallHeight=rearCrossBeamY-hangarFloor;
  const backWallPhoto=new THREE.PlaneGeometry(backWallWidth,backWallHeight).translate(0,backWallHeight/2,0);
  const backWallUV=backWallPhoto.attributes.uv,backWallPositions=backWallPhoto.attributes.position;
  const rearImageWidth=backWallWidth*backWallImageWidth/(backWallImageWidth-2*rearBraceEndInset);
  for(let i=0;i<backWallUV.count;i++){
    backWallUV.setXY(i,.5+backWallPositions.getX(i)/rearImageWidth,
      rearBraceEndV+backWallUV.getY(i)*(rearBraceJointV-rearBraceEndV));
  }
  const rearPeakHeight=ceilingAt(0)-18;
  const rearPeakShape=new THREE.Shape();
  rearPeakShape.moveTo(-25.5,0);rearPeakShape.lineTo(25.5,0);rearPeakShape.lineTo(0,rearPeakHeight);rearPeakShape.closePath();
  const rearPeakWall=new THREE.ExtrudeGeometry(rearPeakShape,{depth:1,bevelEnabled:false}).translate(0,18,0);
  const rearPeakPhoto=new THREE.ShapeGeometry(rearPeakShape).scale(1,(ceilingAt(0)-rearCrossBeamY)/rearPeakHeight,1);
  const peakPositions=rearPeakPhoto.attributes.position,peakUV=rearPeakPhoto.attributes.uv;
  // Fit the 1024 × 329 image to the wall width and let the roofline crop it.
  const rearPeakImageHeight=rearImageWidth*backWallImageHeight/backWallImageWidth;
  for(let i=0;i<peakPositions.count;i++){
    peakUV.setXY(i,.5+peakPositions.getX(i)/rearImageWidth,rearBraceJointV-peakPositions.getY(i)/rearPeakImageHeight);
  }
  rearPeakPhoto.translate(0,backWallHeight,0);
  // Reuse the side-wall header texture for the sloped and horizontal rear beams.
  const headerTextureFraction=12/264,headerHeight=sideWallHeight*headerTextureFraction;
  const rearHeaderPhoto=new THREE.PlaneGeometry(2*sideWallZ,headerHeight,2);
  const headerUV=rearHeaderPhoto.attributes.uv;
  for(let i=0;i<headerUV.count;i++)headerUV.setY(i,1-(1-headerUV.getY(i))*headerTextureFraction);
  const rearCrossBeamPhoto=rearHeaderPhoto.clone().translate(0,sideWallHeight-headerHeight/2,0);
  const headerPositions=rearHeaderPhoto.attributes.position;
  for(let i=0;i<headerPositions.count;i++){
    const x=headerPositions.getX(i);
    headerPositions.setY(i,headerPositions.getY(i)+ceilingAt(x)-hangarFloor-headerHeight/2);
  }
  const skylightCenters=[-16,0,16],skylightWidth=7.4,skylightDepth=8.5;
  // Bake the doorway and skylights into a soft local reflection for the concrete.
  const reflectionCanvas=document.createElement('canvas');
  reflectionCanvas.width=256;reflectionCanvas.height=128;
  const reflection=reflectionCanvas.getContext('2d');
  reflection.fillStyle='#343b39';reflection.fillRect(0,0,256,128);
  function reflectionHighlight(x,y,z,width,height,color){
    const u=128+Math.atan2(z,x)*128/Math.PI;
    const v=64-Math.atan2(y,Math.hypot(x,z))*128/Math.PI;
    reflection.save();reflection.translate(u,v);reflection.scale(width,height);
    const glow=reflection.createRadialGradient(0,0,.15,0,0,1);
    glow.addColorStop(0,color);glow.addColorStop(1,'#ffffff00');
    reflection.fillStyle=glow;reflection.fillRect(-1,-1,2,2);reflection.restore();
  }
  reflectionHighlight(24,7.5,0,24,16,'#f2f0db');
  for(const x of skylightCenters)for(const z of [-13,13]){
    reflectionHighlight(x,ceilingAt(z)-hangarFloor,z,12,9,'#dcecf4');
  }
  const floorEnvironment=new THREE.CanvasTexture(reflectionCanvas);
  floorEnvironment.mapping=THREE.EquirectangularReflectionMapping;
  floorEnvironment.colorSpace=THREE.SRGBColorSpace;
  const polishedConcrete=new THREE.MeshPhysicalMaterial({color:stone.color.clone().multiplyScalar(.89),roughness:.52,
    clearcoat:.3,clearcoatRoughness:.34,envMap:floorEnvironment,envMapIntensity:.61});
  const interiorFloor=new THREE.PlaneGeometry(sideWallWidth,2*sideWallZ).rotateX(-Math.PI/2);
  function roofRectangle(path,x,z,width,depth){
    path.moveTo(x-width/2,z-depth/2);path.lineTo(x+width/2,z-depth/2);
    path.lineTo(x+width/2,z+depth/2);path.lineTo(x-width/2,z+depth/2);path.closePath();
    return path;
  }
  // Stop each roof slope short of the centerline and cover the joint with a raised ridge cap.
  const roofShape=roofRectangle(new THREE.Shape(),0,-.125,51,26.85);
  for(const x of skylightCenters)roofShape.holes.push(roofRectangle(new THREE.Path(),x,0,skylightWidth,skylightDepth));
  const roofSection=new THREE.ExtrudeGeometry(roofShape,{depth:.6,bevelEnabled:false}).rotateX(-Math.PI/2).translate(0,-.3,0);
  const skylightPane=new THREE.PlaneGeometry(skylightWidth,skylightDepth).rotateX(-Math.PI/2);
  const skylightGlass=standard(0xa2c4ce,{transparent:true,opacity:.20,depthWrite:false,side:THREE.DoubleSide,roughness:.22});
  const wallJoint=standard(0x3c4441),headerBeamHeight=.34,headerBeamDepth=.30;
  const rearBraceMetal=standard(0x79766b,{metalness:.16,roughness:.74});
  const skylightMullion=new THREE.BoxGeometry(.2,.64,skylightDepth);
  function hangarSkin(name,width,height,paint){
    const canvas=document.createElement('canvas');
    canvas.width=width*24;canvas.height=height*24;
    const context=canvas.getContext('2d');
    context.fillStyle='#'+metal.color.getHexString();
    context.fillRect(0,0,canvas.width,canvas.height);
    context.translate(canvas.width/2,canvas.height);
    context.scale(24,-24);
    const trimColor='#'+trim.color.getHexString(),windowColor='#'+glass.color.getHexString();
    paint(context,trimColor,windowColor);
    const map=new THREE.CanvasTexture(canvas);
    map.name=name;map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=8;
    const material=metal.clone();material.color.setHex(0xffffff);material.map=map;
    return material;
  }
  const sideSkin=hangarSkin('Hangar side paint and clerestories',48,18,(context,trimColor,windowColor)=>{
    context.fillStyle=trimColor;
    for(let x=-22;x<=22;x+=4)context.fillRect(x-.09,.5,.18,17);
    for(let x=-16;x<=16;x+=8){
      context.fillStyle=windowColor;context.fillRect(x-2.9,13,5.8,3);
      context.fillStyle=trimColor;context.fillRect(x-.08,12.9,.16,3.2);
    }
  });
  const doorSkin=hangarSkin('Hangar door paint and windows',12,15,(context,trimColor,windowColor)=>{
    context.fillStyle=trimColor;
    for(let z=-5;z<=5;z+=2)context.fillRect(z-.09,.5,.18,14);
    context.fillStyle=windowColor;context.fillRect(-4,10.6,8,2.2);
  });
  function addHangarWallPhoto(hangar,name,material,geometry,x,z,rotation){
    const photo=mesh(hangar,geometry,material,x,hangarFloor,z);
    photo.name=name;
    photo.rotation.y=rotation;
  }
  const closedCourseWall=new THREE.Group(),openCourseWall=new THREE.Group();
  const courseHangarObstacle={x:courseHangar.x,z:courseHangar.z,w:52,d:56,top:47.5};
  const courseHangarWalls=[
    {...courseHangarObstacle,bottom:36.2},
    {...courseHangarObstacle,top:20.4},
    ...[-1,1].map(side=>({x:courseHangar.x,z:courseHangar.z+side*26,w:52,d:2,top:36.2})),
    ...[-24,24].flatMap(x=>[-1,1].map(side=>({x:courseHangar.x+x,z:courseHangar.z+side*19,w:3,d:14,top:36.2}))),
  ];
  let courseDoorOpen=false;
  function setObstacleCourse(active){
    if(courseDoorOpen===active)return;
    const index=obstacles.indexOf(active?courseHangarObstacle:courseHangarWalls[0]);
    obstacles.splice(index,active?1:courseHangarWalls.length,...(active?courseHangarWalls:[courseHangarObstacle]));
    courseDoorOpen=active;closedCourseWall.visible=!active;openCourseWall.visible=active;
  }
  for(const [index,z] of [courseHangar.z,CLOUDREST_HANGAR_02.z].entries()){
    const hangar=new THREE.Group();hangar.name='Hangar '+(index+1);hangar.position.set(CLOUDREST_HANGAR_02.x,20.2,z);scene.add(hangar);hangars.push(hangar);
    box(hangar,CLOUDREST_HANGAR_02.width,.4,CLOUDREST_HANGAR_02.depth,stone,0,0,0).name='Hangar floor';
    const rearWall=index===0?closedCourseWall:hangar;
    if(index===0){
      openCourseWall.name='Hangar 01 open rear doors';
      openCourseWall.visible=false;hangar.add(closedCourseWall,openCourseWall);
      for(const side of [-1,1]){
        box(openCourseWall,1,18,14,metal,-24,9,side*19);
        box(openCourseWall,1.25,16,.6,trim,-24,8,side*courseHangar.doorHalfWidth);
      }
      box(openCourseWall,1.8,2,52,trim,-24,17,0);
    }
    box(rearWall,1,18,52,metal,-24,9,0);
    mesh(hangar,rearPeakWall,metal,-24.5,0,0).rotation.y=Math.PI/2;
    addHangarWallPhoto(rearWall,'Hangar back wall photo',backWallMaterial,backWallPhoto,rearWallX,0,Math.PI/2);
    addHangarWallPhoto(hangar,'Hangar rear peak photo',backWallMaterial,rearPeakPhoto,rearWallX,0,Math.PI/2);
    addHangarWallPhoto(hangar,'Hangar rear header photo',sideWallMaterial,rearHeaderPhoto,-23.48,0,Math.PI/2);
    addHangarWallPhoto(hangar,'Hangar rear crossbeam photo',sideWallMaterial,rearCrossBeamPhoto,-23.47,0,Math.PI/2);
    box(hangar,headerBeamDepth,headerBeamHeight,2*sideWallZ,wallJoint,-23.39,rearCrossBeamY,0).name='Hangar rear crossbeam';
    // Tie each V and its center upright into the same horizontal panel seam.
    const rearBayCount=8;
    const rearBraceTop=ceilingAt(sideWallZ)-headerHeight;
    const braceSeamV=1-56/backWallImageHeight;
    const rearBraceBottom=hangarFloor+backWallHeight*(braceSeamV-rearBraceEndV)/(rearBraceJointV-rearBraceEndV);
    const rearBraceRise=rearBraceTop-rearBraceBottom;
    const rearBraceCenterY=(rearBraceTop+rearBraceBottom)/2,braceX=rearWallX+.045;
    for(let bay=0;bay<rearBayCount;bay++){
      const left=Math.max(-sideWallZ,(bay/rearBayCount-.5)*rearImageWidth);
      const right=Math.min(sideWallZ,((bay+1)/rearBayCount-.5)*rearImageWidth);
      const middle=(left+right)/2,halfSpan=(right-left)/2;
      const length=Math.hypot(rearBraceRise,halfSpan);
      for(const end of [left,right]){
        const brace=box(rearWall,.065,length,.095,rearBraceMetal,braceX,rearBraceCenterY,(middle+end)/2);
        brace.name='Hangar rear bay brace';
        brace.rotation.x=Math.atan2(end-middle,rearBraceRise);
      }
      box(rearWall,.065,rearBraceRise,.065,rearBraceMetal,braceX,rearBraceCenterY,middle)
        .name='Hangar rear bay upright';
      box(rearWall,.045,.13,.17,wallJoint,braceX+.031,rearBraceBottom,middle)
        .name='Hangar rear bay joint';
    }
    for(const side of [-1,1]){
      const wall=box(hangar,48,18,1,[metal,metal,metal,metal,side===1?sideSkin:metal,side===-1?sideSkin:metal],0,9,side*26);
      wall.name='Hangar exterior side with painted seams';
      addHangarWallPhoto(hangar,'Hangar side wall photo',sideWallMaterial,sideWallPhoto,rearWallX+sideWallWidth/2,side*sideWallZ,side===1?Math.PI:0);
      box(hangar,47.7,headerBeamHeight,headerBeamDepth,wallJoint,.25,ceilingAt(sideWallZ)-.09,side*sideWallZ).name='Hangar side header beam';
      box(hangar,47.7,.22,.26,wallJoint,.25,hangarFloor+.08,side*(sideWallZ-.02));
      box(hangar,.28,sideWallHeight,.28,wallJoint,-23.39,hangarFloor+sideWallHeight/2,side*(sideWallZ-.10));
      const rearHeader=box(hangar,headerBeamDepth,headerBeamHeight,sideWallZ/Math.cos(roofPitch),wallJoint,-23.39,ceilingAt(sideWallZ/2)-.09,side*sideWallZ/2);
      rearHeader.name='Hangar rear header beam';
      rearHeader.rotation.x=side*roofPitch;
      // The sill is solid trim; seams and clerestory details are painted onto the wall.
      box(hangar,49,1.3,1.4,trim,0,1,side*26);
      const roofSlope=new THREE.Group();
      roofSlope.position.set(0,21.5,side*13);roofSlope.rotation.x=side*roofPitch;hangar.add(roofSlope);
      const roofPanel=mesh(roofSlope,roofSection,roofMetal);
      roofPanel.name='Hangar roof with skylight openings';
      if(side<0)roofPanel.rotation.y=Math.PI;
      for(const x of skylightCenters){
        mesh(roofSlope,skylightPane,skylightGlass,x,.28,0).name='Hangar skylight';
        mesh(roofSlope,skylightMullion,roofMetal,x,0,0);
      }
      box(hangar,51.3,.54,.74,trim,0,18.04,side*26.25).name='Hangar eave flashing';
      // Sliding door leaves frame a recessed, open central bay.
      box(hangar,1.2,18,2,trim,24,9,side*25);
      const door=box(hangar,.65,15,12,[doorSkin,metal,metal,metal,metal,metal],24.4,7.5,side*18);
      door.name='Hangar sliding door with painted seams';
      box(hangar,.4,1,2,lamp,25.1,17,side*17);
      box(hangar,.22,.1,17,paint,42,.15,side*11);
      const bollard=mesh(hangar,new THREE.CylinderGeometry(.4,.4,2.3,8),safetyYellow,28,1.15,side*25);bollard.castShadow=true;
    }
    box(hangar,1.8,2,52,trim,24,17,0);
    box(hangar,51.3,.55,1.1,trim,0,25.35,0).name='Hangar ridge cap';
    // Solid gable and ridge trim close the joints above the bay and along the roof.
    mesh(hangar,rearPeakWall,metal,23.5,0,0).rotation.y=Math.PI/2;
    box(hangar,49,.31,.9,wallJoint,0,ceilingAt(0)-.16,0);
    box(hangar,.26,.22,50.7,wallJoint,-23.38,hangarFloor+.08,0);
    box(hangar,5,2,5,metal,-10,25.5,0);box(hangar,6,.4,6,trim,-10,26.7,0);
    const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=96;
    const sign=signCanvas.getContext('2d');sign.fillStyle='#234a47';sign.fillRect(0,0,512,96);sign.strokeStyle='#e8dfbd';sign.lineWidth=6;sign.strokeRect(5,5,502,86);sign.fillStyle='#fff1cd';sign.font='bold 30px Arial';sign.textAlign='center';sign.fillText('CLOUDREST  /  HANGAR 0'+(index+1),256,59);
    const plaque=mesh(hangar,new THREE.PlaneGeometry(20,3.75),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(signCanvas)}),25,20,0);plaque.rotation.y=Math.PI/2;plaque.name='Hangar sign';
    box(hangar,26,.08,.25,paint,41,.15,0);
    hangar.traverse(o=>{
      if(o.isMesh&&o.material!==skylightGlass){o.castShadow=true;o.receiveShadow=true;}
    });
    const finish=mesh(hangar,interiorFloor,polishedConcrete,rearWallX+sideWallWidth/2,hangarFloor+.004,0);
    finish.name='Polished hangar concrete';finish.receiveShadow=true;
    obstacles.push(index===0?courseHangarObstacle:{x:-475,z,w:52,d:56,top:47.5});
  }
  const terminalZ=cloudrestZ+50;
  const terminal=box(scene,36,11,25,stone,-430,25.5,terminalZ);
  terminal.name='Cloudrest terminal';terminal.castShadow=true;
  const terminalRoof=box(scene,38,1,28,roof,-430,31.5,terminalZ);
  const controlTowerBase=box(scene,9,25,9,stone,-458,32.5,terminalZ);
  controlTowerBase.name='Cloudrest control tower shaft';controlTowerBase.castShadow=true;
  const controlCabPosition=new THREE.Vector3(-458,48.5,terminalZ);
  const controlTowerRoof=box(scene,15,1,15,roof,-458,52.5,terminalZ);
  controlTowerRoof.name='Cloudrest control tower roof';controlTowerRoof.castShadow=true;
  obstacles.push({x:-430,z:terminalZ,w:42,d:28,top:32},{x:-458,z:terminalZ,w:16,d:16,top:54});
  const parked=makeAircraft().group;parked.position.set(-414,AIRPORT.elevation+GROUND_CLEARANCE,cloudrestZ+300);parked.rotation.y=Math.PI/2;scene.add(parked);
  // Ridgeview, a second landable airfield north-east along the river.
  const remote=new THREE.Group(),a=SECOND_AIRPORT;remote.name=a.name;remote.position.set(a.x,a.elevation,a.z);scene.add(remote);
  box(remote,a.width+24,.04,a.length+40,grass,0,.02,0).receiveShadow=true;
  const ridgeviewTaxiMarkings=[[50,80,100,taxiLineWidth],[100,100,taxiLineWidth,180]];
  pavedRunway(remote,a,0,RUNWAY_DECK.paved.mid,0,ridgeviewTaxiMarkings);
  const ridgeviewApron=AIRPORT_APRONS.find(apron=>apron.airport===a);
  const apronLocalX=ridgeviewApron.x-a.x,apronLocalZ=ridgeviewApron.z-a.z;
  const runwayEdge=a.width/2,apronEdge=apronLocalX-ridgeviewApron.w/2;
  pavedTarmac(remote,'Ridgeview apron',ridgeviewApron.w,.12,ridgeviewApron.d,apronLocalX,.12,apronLocalZ,ridgeviewTaxiMarkings);
  pavedTarmac(remote,'Ridgeview taxiway',apronEdge-runwayEdge,.22,ridgeviewApron.taxiD,
    (runwayEdge+apronEdge)/2,.13,ridgeviewApron.taxiZ-a.z,ridgeviewTaxiMarkings);
  const remoteHangar=hangars[0].clone(true);remoteHangar.name='Ridgeview Hangar';remoteHangar.position.set(a.x+175,a.elevation+.2,a.z+100);remoteHangar.rotation.y=Math.PI;scene.add(remoteHangar);
  const remoteFinish=remoteHangar.getObjectByName('Polished hangar concrete');
  remoteFinish.material=polishedConcrete.clone();
  remoteFinish.material.envMapRotation.y=remoteHangar.rotation.y;
  // Give the cloned hangar its own airport sign.
  remoteHangar.traverse(o=>{if(o.name==='Hangar sign'){const c=document.createElement('canvas');c.width=512;c.height=96;const ctx=c.getContext('2d');ctx.fillStyle='#234a47';ctx.fillRect(0,0,512,96);ctx.fillStyle='#fff1cd';ctx.font='bold 32px Arial';ctx.textAlign='center';ctx.fillText('RIDGEVIEW / HANGAR',256,59);o.material=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c)});}});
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
  function addCloudrestStreet(x,y,z,w,d){
    const street=box(scene,w,.05,d,tarmac,x,y,z);
    street.name='Cloudrest town street';
    street.receiveShadow=true;
    mapCloudrestAsphalt(street.geometry,x,z);
  }
  for(const x of cloudrestStreets.northSouth)addCloudrestStreet(x,20.08,FIR_HOLLOW_AVENUE.z,FIR_HOLLOW_AVENUE.width,FIR_HOLLOW_AVENUE.length);
  for(const offset of cloudrestStreets.eastWest)addCloudrestStreet(-810,20.09,cloudrestZ+offset,520,cloudrestCrossStreetWidth);
  const houseLights=createHouseLights(scene,randomGenerator(86753));
  const houseMaterials=[0xe1c89d,0xc9c6aa,0xe3d4b6,0xd4ba8c,0xc3c6ae].map(color=>standard(color));
  const houseSeeds=[];
  for(let row=0;row<5;row++)for(let col=0;col<8;col++){
    const x=-1025+col*58+(random()-.5)*13,z=cloudrestZ-250+row*180+random()*50,w=15+random()*9,d=18+random()*10,h=8+random()*7;
    const wallColor=houseMaterials[Math.floor(random()*houseMaterials.length)].color;
    houseSeeds.push({x,z,w,d,h,wallColor});
  }
  const cloudrestHouses=layoutCloudrestHouses(houseSeeds);
  for(const house of cloudrestHouses){
    const {x,z,w,d,h}=house;
    houseLights.addHouse(house);
    obstacles.push({x,z,w,d,top:AIRPORT.elevation+h*1.6});
  }
  const cloudrestHouseMaterials=makeCloudrestHouseMaterials();
  const cloudrestHouseRoofs=createCloudrestHouseRoofs(cloudrestHouses,cloudrestHouseMaterials);
  scene.add(cloudrestHouseRoofs);
  const churchZ=cloudrestZ+cloudrestStreets.eastWest.at(-1)+cloudrestCrossStreetWidth/2+43;
  const church=new THREE.Group();church.name='Cloudrest church';church.position.set(-815,20,churchZ);church.rotation.y=Math.PI;scene.add(church);
  obstacles.push({x:church.position.x,z:churchZ+10,w:32,d:70,top:76});
  box(church,30,15,45,stone,0,7.5,0).castShadow=true;
  box(church,10,36,10,stone,0,18,-27).castShadow=true;
  mesh(church,new THREE.ConeGeometry(8,20,4),standard(0x4d746e),0,46,-27).rotation.y=Math.PI/4;
  function churchArch(halfWidth,sill,spring,tip){
    const shape=new THREE.Shape();
    const rise=tip-spring;
    shape.moveTo(-halfWidth,sill);
    shape.lineTo(halfWidth,sill);
    shape.lineTo(halfWidth,spring);
    shape.bezierCurveTo(halfWidth,spring+rise*.42,halfWidth*.61,tip-rise*.22,0,tip);
    shape.bezierCurveTo(-halfWidth*.61,tip-rise*.22,-halfWidth,spring+rise*.42,-halfWidth,spring);
    shape.closePath();
    return new THREE.ShapeGeometry(shape,12);
  }
  const windowFrame=churchArch(1.2,0,2.6,4.3),windowPane=churchArch(.99,.21,2.6,4.09);
  const windowStone=standard(0xab9878);
  const churchWindowLights=new THREE.Group();
  churchWindowLights.name='Cloudrest lit church windows';
  churchWindowLights.position.copy(church.position);
  churchWindowLights.rotation.copy(church.rotation);
  houseLights.group.add(churchWindowLights);
  const litWindow=new THREE.MeshBasicMaterial({color:0xffcf82,toneMapped:false});
  const windowOffsets=[-15,-9,-3,3,9,15];
  for(const side of [-1,1])for(const [index,offset] of windowOffsets.entries()){
    const window=new THREE.Group();window.name='Arched church window';
    window.position.set(side*15,5.35,offset);window.rotation.y=side*Math.PI/2;church.add(window);
    mesh(window,windowFrame,windowStone,0,0,.04);
    mesh(window,windowPane,glass,0,0,.08);
    if(index<2){
      const glow=mesh(churchWindowLights,windowPane,litWindow,side*15.10,window.position.y,offset);
      glow.rotation.y=window.rotation.y;
    }
  }
  const cloudrestLayout=createCloudrestValleyPlus(cloudrestHouses,church,controlCabPosition,terminal,groundMeshHeight,
    randomGenerator(52831),grass,glass,tarmac,hangars.slice(0,2).map(hangar=>hangar.position),controlTowerBase,terminalRoof,cloudrestHouseMaterials);
  scene.add(cloudrestLayout);
  const cloudrestBuildingLights=[
    cloudrestLayout.getObjectByName('Cloudrest water tower obstruction light'),
    cloudrestLayout.getObjectByName('Cloudline Market lights'),
  ];
  obstacles.push(...cloudrestHouses.flatMap(house=>house.garage?[house.garage]:[]),...cloudrestLayout.userData.municipalObstacles);
  let cloudrestGroundShadows,cloudrestPickup;
  function setCloudrestValleyPlus(enabled,sunOffset,mode){
    const lowLight=isLowLightScenery(mode);
    for(const lights of cloudrestBuildingLights)lights.visible=lowLight;
    if(enabled&&!cloudrestGroundShadows){
      terminalRoof.castShadow=true;
      cloudrestGroundShadows=bakeCloudrestShadows(
        [terminal,terminalRoof,controlTowerBase,controlTowerRoof,church,...hangars.slice(0,2),cloudrestHouseRoofs,cloudrestLayout],sunOffset);
      const receivers=new Set([terrain.material,grass,tarmac,polishedConcrete,
        taxiConcrete,taxiPaint,...[cloudrestRunway,crossRunway,cloudrestApron].map(surface=>surface.material[2])]);
      const churchDetails=cloudrestLayout.getObjectByName('Cloudrest church exterior details');
      churchDetails.traverse(part=>{if(part.isMesh)receivers.add(part.material);});
      receivers.add(cloudrestLayout.getObjectByName('Cloudrest park entry path').material);
      receivers.add(cloudrestLayout.getObjectByName('Cloudrest concrete driveways').material);
      receivers.add(cloudrestLayout.getObjectByName('Cloudrest terminal entry landing').material);
      for(const material of receivers)receiveCloudrestShadows(material,cloudrestGroundShadows);
    }
    if(enabled&&!cloudrestPickup){
      // Add the moving pickup after the static building silhouettes have been baked.
      cloudrestPickup=createCloudrestPickup(cloudrestLayout.getObjectByName('Cloudrest parking lot pavement'));
      cloudrestLayout.add(cloudrestPickup.truck);
    }
    if(cloudrestGroundShadows){
      cloudrestGroundShadows.enabled.value=Number(enabled);
      for(const caster of cloudrestGroundShadows.casters)caster.castShadow=!enabled;
      terminalRoof.castShadow=false;
    }
    if(cloudrestPickup)cloudrestPickup.truck.visible=enabled;
    return cloudrestLayout;
  }
  function updateCloudrestPickup(dt){
    if(cloudrestPickup?.truck.visible)cloudrestPickup.update(dt);
  }
  const south=new THREE.Group(),strip=SOUTH_STRIP,village=SOUTH_SETTLEMENT;
  south.name='Southdell settlement and dirt strip';south.position.y=strip.elevation;scene.add(south);
  const dirt=standard(0x9f7550),markerPaint=standard(0xe4d8b9),barnRoof=standard(0x6b6051);
  const stripSurface=makeDirtRunwaySurface(randomGenerator(23191));
  const dirtRunway=box(south,strip.width,RUNWAY_DECK.dirt.thickness,strip.length,[dirt,dirt,stripSurface,dirt,dirt,dirt],strip.x,RUNWAY_DECK.dirt.mid,strip.z);
  dirtRunway.name='Southdell dirt runway';dirtRunway.receiveShadow=true;
  const turnout=AIRPORT_APRONS.find(apron=>apron.airport===strip);
  addDirtRunwayMarkers(south,strip,turnout);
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
  const shedX=turnout.x-32,shedZ=turnout.z,shedWidth=29,shedDepth=24;
  box(south,shedWidth,9,shedDepth,metal,shedX,4.5,shedZ).castShadow=true;
  box(south,32,1.3,27,barnRoof,shedX,9.65,shedZ).castShadow=true;
  const shedFront=new THREE.Group();shedFront.name='Southdell shed frontage';
  shedFront.position.set(shedX+shedWidth/2,0,shedZ);shedFront.rotation.y=Math.PI/2;south.add(shedFront);
  const shedDoor=standard(0x465955,{roughness:.86}),shedRibs=standard(0x687b70,{roughness:.83});
  box(shedFront,11.9,5.95,.20,trim,0,3.07,.10).receiveShadow=true;
  const doorPanel=box(shedFront,11.35,5.59,.18,shedDoor,0,2.97,.235);
  doorPanel.name='Southdell shed sliding door';doorPanel.receiveShadow=true;
  box(shedFront,.11,5.59,.10,shedRibs,0,2.97,.355);
  for(const side of [-1,1]){
    for(const offset of [1.38,2.76,4.14])box(shedFront,.09,5.35,.075,shedRibs,side*offset,2.97,.34);
    box(shedFront,.15,.56,.15,trim,side*.40,2.59,.41);
    const windowWall=new THREE.Group();
    windowWall.name=side<0?'Southdell shed north wall window':'Southdell shed south wall window';
    windowWall.position.set(shedX,0,shedZ+side*shedDepth/2);
    windowWall.rotation.y=side<0?Math.PI:0;
    south.add(windowWall);
    box(windowWall,4.25,1.65,.17,trim,0,7.58,.095);
    const highWindow=box(windowWall,3.86,1.27,.13,glass,0,7.58,.208);
    highWindow.name='Southdell shed high window';highWindow.receiveShadow=true;
    box(windowWall,.12,1.32,.10,trim,0,7.58,.29);
  }
  obstacles.push({x:shedX,z:shedZ,w:32,d:27,top:strip.elevation+10.3});
  const sockX=strip.x-41,sockZ=strip.z-125;
  box(south,.35,7,.35,trim,sockX,3.5,sockZ);
  const southSock=mesh(south,new THREE.CylinderGeometry(.46,.92,3.6,12,1,true),safetyYellow,sockX-1.8,6.8,sockZ);
  southSock.rotation.z=Math.PI/2;
  obstacles.push({x:sockX,z:sockZ,w:.45,d:.45,top:strip.elevation+7});
  const southBridgeZ=southdellBridgeZ;
  const southBridgeX=riverX(southBridgeZ),southBridgeLength=2*riverWidth(southBridgeZ)+72;
  const westBank=southBridgeX-southBridgeLength/2,eastBank=southBridgeX+southBridgeLength/2;
  const crossing=new THREE.Group();crossing.name='Southdell timber bridge';scene.add(crossing);
  const timber=standard(0x80634b),deckTimber=standard(0xa48665);
  const deckTop=Math.max(groundMeshHeight(westBank,southBridgeZ),groundMeshHeight(eastBank,southBridgeZ))+2.6;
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
    bridgePart(x,southBridgeZ,6,10,groundMeshHeight(x,southBridgeZ)-.6,deckBottom,stone,'bridge pillar');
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
        const ground=groundMeshHeight(x,z)+.30,raised=from[2]??to[2];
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
    [village.x,village.z-163],[village.x,18410],[village.x-240,18295],[-1350,18010],
    [-1370,16450],[-1260,15060],[-1120,13700],[-910,southBridgeZ+280],
    [-620,southBridgeZ+60],[westBank-55,southBridgeZ],[westBank,southBridgeZ,deckTop]
  ];
  const eastApproach=[[eastBank,southBridgeZ,deckTop],[eastBank+55,southBridgeZ],[eastBank+225,southBridgeZ+40]];
  const bridgeApproaches=[westApproach,eastApproach];
  for(const approach of bridgeApproaches)for(let i=1;i<approach.length;i++)bridgeRoad(approach[i-1],approach[i]);
  function nearBridgeRoad(x,z){
    for(const approach of bridgeApproaches){
      for(let i=1;i<approach.length;i++){
        const [ax,az]=approach[i-1],[bx,bz]=approach[i];
        if(z<Math.min(az,bz)-18||z>Math.max(az,bz)+18)continue;
        const dx=bx-ax,dz=bz-az;
        const t=THREE.MathUtils.clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1);
        if(Math.hypot(x-ax-t*dx,z-az-t*dz)<18)return true;
      }
    }
    return false;
  }
  const waterLanding=addLakeDock(scene,groundMeshHeight);
  obstacles.push({x:waterLanding.x,z:waterLanding.z,w:waterLanding.w,d:waterLanding.d,top:waterLanding.top});
  // Pine forests are instanced, keeping thousands of trees inexpensive to draw.
  const treeCount=4800,hillTreeCount=96,treeCapacity=treeCount+hillTreeCount;
  const valleyTrunkHeight=10,valleyTrunkScale=1.2;
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.65,1,6,5),standard(0x705d3e),treeCapacity);
  const pines=new THREE.InstancedMesh(new THREE.ConeGeometry(5,19,7),standard(0x346553),treeCapacity);
  const tops=new THREE.InstancedMesh(new THREE.ConeGeometry(3.8,14,6),standard(0x52826a),treeCapacity),dummy=new THREE.Object3D();
  let count=0;
  function plantTree(x,y,z,nextRandom,clustered=false){
    const s=.7+nextRandom()*1.35;
    const rotation=nextRandom()*Math.PI;
    if(clustered){
      const heightVariation=nextRandom(), spread=nextRandom(), colorVariation=nextRandom();
      const height=s*(.82+heightVariation*.30),width=s*(.64+spread*.62);
      dummy.rotation.y=rotation*2;
      const trunkScale=valleyTrunkScale*height;
      dummy.position.set(x,y+valleyTrunkHeight*trunkScale/2,z);
      dummy.scale.set(.78*width,trunkScale,.78*width);
      dummy.updateMatrix();trunks.setMatrixAt(count,dummy.matrix);
      dummy.position.y=y;
      dummy.scale.set(width,height,width*(.78+colorVariation*.34));
      dummy.updateMatrix();pines.setMatrixAt(count,dummy.matrix);
      const brightness=.62+colorVariation*.38;
      const tint=new THREE.Color().setRGB(brightness*(.80+heightVariation*.28),brightness,brightness*(.69+spread*.34));
      pines.setColorAt(count,tint);
      count++;
      return;
    }
    dummy.position.set(x,y+3*s,z);dummy.scale.setScalar(s);dummy.rotation.y=rotation;dummy.updateMatrix();trunks.setMatrixAt(count,dummy.matrix);
    dummy.position.y=y+12*s;dummy.updateMatrix();pines.setMatrixAt(count,dummy.matrix);
    dummy.position.y=y+22*s;dummy.updateMatrix();tops.setMatrixAt(count,dummy.matrix);
    const tint=new THREE.Color().setHSL(.39+nextRandom()*.035,.18+nextRandom()*.12,.27+nextRandom()*.17);
    pines.setColorAt(count,tint);tops.setColorAt(count,tint.clone().multiplyScalar(1.15));count++;
  }
  function plantTrees(target,minZ,maxZ,nextRandom,clustered=false){
    let attempts=0;
    while(count<target&&attempts++<30000){
      const x=(nextRandom()-.5)*10500*VALLEY_WIDTH_SCALE,z=minZ+nextRandom()*(maxZ-minZ),y=terrainHeight(x,z),riverDistance=Math.abs(x-riverX(z));
      if(RUNWAYS.some(a=>withinRunway(a,x,z,-140))||cloudrestTaxiwayAt(x,z,20)||y>1450||riverDistance<riverWidth(z)+45||x> -1160&&x< -210&&z>cloudrestZ-580&&z<cloudrestZ+770)continue;
      if(Math.abs(x-village.x)<225&&Math.abs(z-village.z)<265)continue;
      if(nearBridgeRoad(x,z)||nearSouthdellWaterBank(x,z)||Math.hypot(x-lakeDock.cabinX,z-lakeDock.cabinZ)<40)continue;
      if(clustered&&nextRandom()>.025+.94*groveCover(x,z,y)**1.25)continue;
      plantTree(x,groundMeshHeight(x,z),z,nextRandom,clustered);
    }
  }
  plantTrees(2400,-7500,6000,random);
  plantTrees(treeCount,6000,22300,southernTerrainRandom);
  function plantSouthdellHill(clustered=false) {
    const hillRandom=randomGenerator(18427);
    for(let i=0;i<hillTreeCount;i++){
      const angle=hillRandom()*Math.PI*2,radius=Math.sqrt(hillRandom())*.86;
      const x=SOUTHDELL_HILL.x+Math.cos(angle)*radius*SOUTHDELL_HILL.radiusX;
      const z=SOUTHDELL_HILL.z+Math.sin(angle)*radius*SOUTHDELL_HILL.radiusZ;
      plantTree(x,groundMeshHeight(x,z),z,hillRandom,clustered);
    }
  }
  plantSouthdellHill();
  const forestMeshes=[trunks,pines,tops];
  for(const mesh of forestMeshes){
    mesh.name='Forest trees';mesh.count=count;mesh.castShadow=false;mesh.receiveShadow=false;scene.add(mesh);
  }
  function snapshotForest(){
    return {count, meshes:forestMeshes.map(mesh=>({
      matrices:mesh.instanceMatrix.array.slice(), colors:mesh.instanceColor?.array.slice()
    }))};
  }
  const originalTrunk=trunks.geometry, originalCrown=pines.geometry;
  let originalForest, valleyGroves, valleyTrunk, valleyCrown, grovesActive=false;
  let max8RunwayActive=false,runwayTrees=[];
  const inNorthRunwayClearance=(x,z)=>z<AIRPORT.z-AIRPORT.length/2&&withinRunway(MAX8_CLOUDREST_RUNWAY,x,z,-12);
  function restoreRunwayTrees(){
    for(const {mesh,offset,matrix} of runwayTrees){
      mesh.instanceMatrix.array.set(matrix,offset);
      mesh.instanceMatrix.needsUpdate=true;
    }
    runwayTrees=[];
  }
  function clearRunwayTrees(){
    if(!max8RunwayActive)return;
    const coordinates=trunks.instanceMatrix.array;
    for(let i=0;i<count;i++){
      const offset=i*16;
      if(!inNorthRunwayClearance(coordinates[offset+12],coordinates[offset+14]))continue;
      for(const mesh of forestMeshes){
        const transforms=mesh.instanceMatrix.array;
        runwayTrees.push({mesh,offset,matrix:transforms.slice(offset,offset+16)});
        transforms[offset+13]=-1000;
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
  }
  const closeTreeCapacity=48;
  const closeTreeTransform=new THREE.Matrix4(), closeTreeColor=new THREE.Color();
  let closeCanopies,detailPosition,detailIndices=[];
  function setValleyGroves(enabled){
    if(enabled===grovesActive)return;
    restoreRunwayTrees();
    if(enabled&&!valleyGroves){
      originalForest=snapshotForest();
      count=0;
      plantTrees(2400,-7500,6000,randomGenerator(712567),true);
      plantTrees(treeCount,6000,22300,randomGenerator(258077),true);
      plantSouthdellHill(true);
      valleyGroves=snapshotForest();
      valleyTrunk=new THREE.CylinderGeometry(.54,.85,valleyTrunkHeight,4);
      valleyCrown=makeValleyConiferCrown();
      closeCanopies=new THREE.InstancedMesh(makeDetailedConiferCrown(),pines.material,closeTreeCapacity);
      closeCanopies.name='Valley Plus close conifer crowns';
      closeCanopies.frustumCulled=false;
      closeCanopies.count=0;
      closeCanopies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(closeCanopies);
    }
    const preset=enabled?valleyGroves:originalForest;
    trunks.geometry=enabled?valleyTrunk:originalTrunk;
    pines.geometry=enabled?valleyCrown:originalCrown;
    pines.material.vertexColors=enabled;
    pines.material.needsUpdate=true;
    tops.visible=!enabled;
    count=preset.count;
    for(let i=0;i<forestMeshes.length;i++){
      const mesh=forestMeshes[i], saved=preset.meshes[i];
      mesh.count=count;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.array.set(saved.matrices);
      mesh.instanceMatrix.needsUpdate=true;
      if(saved.colors){
        mesh.instanceColor.array.set(saved.colors);
        mesh.instanceColor.needsUpdate=true;
      }
      mesh.boundingSphere=null;
    }
    closeCanopies.visible=enabled;
    closeCanopies.count=0;
    detailPosition=null;
    detailIndices=[];
    grovesActive=enabled;
    clearRunwayTrees();
  }
  function updateValleyConifers({x,y,z}){
    if(!grovesActive)return;
    if(detailPosition&&Math.hypot(x-detailPosition.x,z-detailPosition.z)<65&&Math.abs(y-detailPosition.y)<45)return;
    detailPosition={x,y,z};
    const crownSource=valleyGroves.meshes[1];
    const crownMatrices=crownSource.matrices;
    const candidates=[];
    for(let index=0;index<valleyGroves.count;index++){
      const offset=index*16;
      if(max8RunwayActive&&inNorthRunwayClearance(crownMatrices[offset+12],crownMatrices[offset+14]))continue;
      const dx=crownMatrices[offset+12]-x,dy=crownMatrices[offset+13]-y,dz=crownMatrices[offset+14]-z;
      const distance=dx*dx+dy*dy+dz*dz;
      if(Math.abs(dy)<195&&distance<420**2)candidates.push({index,distance});
    }
    const next=candidates.sort((a,b)=>a.distance-b.distance).slice(0,closeTreeCapacity).map(tree=>tree.index);
    if(next.length===closeCanopies.count&&next.length===detailIndices.length&&next.every((index,i)=>index===detailIndices[i]))return;
    for(const index of detailIndices){
      const offset=index*16;
      if(max8RunwayActive&&inNorthRunwayClearance(crownMatrices[offset+12],crownMatrices[offset+14]))continue;
      pines.instanceMatrix.array.set(crownMatrices.subarray(offset,offset+16),offset);
    }
    for(const [slot,index] of next.entries()){
      const offset=index*16;
      closeTreeTransform.fromArray(crownMatrices,offset);
      closeCanopies.setMatrixAt(slot,closeTreeTransform);
      closeTreeColor.fromArray(crownSource.colors,index*3);
      closeCanopies.setColorAt(slot,closeTreeColor);
      // Both crown meshes overlap the same trunk, anchored at ground level.
      pines.instanceMatrix.array.fill(0,offset,offset+12);
    }
    closeCanopies.count=next.length;
    closeCanopies.instanceMatrix.needsUpdate=true;
    if(closeCanopies.instanceColor)closeCanopies.instanceColor.needsUpdate=true;
    // A scenery switch may have replaced the entire crown buffer before this detail pass.
    pines.instanceMatrix.needsUpdate=true;
    detailIndices=next;
  }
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
  const courseHoops=obstacleGates.map((gate,index)=>{
    const hoop=new THREE.Group();
    hoop.name=`Course hoop ${index+1} · ${gate.label}`;
    hoop.position.set(gate.x,gate.y,gate.z);
    const ring=mesh(hoop,new THREE.TorusGeometry(gate.radius+.4,.4,8,48),new THREE.MeshBasicMaterial({color:0xffc969}));
    ring.rotation.y=-gate.heading;
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=72;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#142e35';ctx.fillRect(0,0,384,72);
    ctx.fillStyle='#fff1cf';ctx.font='bold 24px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(`${index+1} · ${gate.label}`,192,36);
    const label=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),transparent:true}));
    const labelWidth=Math.max(24,gate.radius*3.5);
    label.position.y=gate.radius+labelWidth/8;label.scale.set(labelWidth,labelWidth*72/384,1);
    hoop.add(label);hoop.visible=false;scene.add(hoop);
    return hoop;
  });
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
  const markingMaterials=new Set([paint,markerPaint]);
  scene.traverse(part=>{
    if(part.isMesh&&markingMaterials.has(part.material))part.receiveShadow=true;
  });
  const hangarFootprints=hangars.map(hangar=>{
    const floor=hangar.getObjectByName('Hangar floor');
    floor.updateWorldMatrix(true,false);
    return new THREE.Box3().setFromObject(floor);
  });
  const homePickup=makeHomePickup();
  // Pivot around the front axle so the rear sits two tire widths closer to the bay.
  const {frontAxleZ,rearAxleZ,tireWidth}=HOME_PICKUP_WHEELS;
  const parkingAngle=Math.asin(2*tireWidth/(rearAxleZ-frontAxleZ));
  homePickup.rotation.y=-Math.PI/2-parkingAngle;
  homePickup.position.set(-4-frontAxleZ,hangarFloor,18.5);
  homePickup.translateZ(-frontAxleZ);
  const pickupFill=new THREE.PointLight(0xffdfb5,215,14,2);
  pickupFill.name='Warm hangar light spill on the pickup';
  pickupFill.position.set(-2.6,6.5,-1);
  homePickup.add(pickupFill);
  homePickup.visible=false;
  hangars[1].add(homePickup);
  const homeMarker=airportMarkers[0],standardLighting=createAirportLighting(scene,[...AIRPORTS,cross],hangarFootprints),hangarLighting=createHangarLighting(scene,hangars);
  let extendedRunway,extendedLighting,airportLightMode='original';
  const activeAirportLighting=()=>extendedRunway?.visible?extendedLighting:standardLighting;
  const airportLighting={
    get root(){return activeAirportLighting().root;},
    get active(){return activeAirportLighting().active;},
    get ends(){return activeAirportLighting().ends;},
    get papis(){return activeAirportLighting().papis;},
    get beacons(){return activeAirportLighting().beacons;},
    get batches(){return activeAirportLighting().batches;},
    get enabled(){return activeAirportLighting().enabled;},
    setMode(mode){airportLightMode=mode;standardLighting.setMode(mode);extendedLighting?.setMode(mode);},
    update(...args){activeAirportLighting().update(...args);}
  };
  function setMax8Runway(enabled){
    if(enabled!==max8RunwayActive){
      max8RunwayActive=enabled;
      if(enabled)clearRunwayTrees();
      else restoreRunwayTrees();
      detailPosition=null;
      if(closeCanopies)closeCanopies.count=0;
    }
    if(enabled&&!extendedRunway){
      const airport=MAX8_CLOUDREST_RUNWAY;
      extendedRunway=new THREE.Group();extendedRunway.name='Cloudrest MAX 8 runway layout';scene.add(extendedRunway);
      const pavement=pavedRunway(extendedRunway,airport,airport.x,runwayY,airport.z,[]);
      pavement.name='Cloudrest MAX 8 2200 m paved runway';
      const {width,length}=airport,north=airport.z-length/2;
      const foundation=new THREE.BoxGeometry(width+.20,2.2,length/2,1,1,2);
      const positions=foundation.attributes.position,center=north+length/4;
      for(let i=0;i<positions.count;i++)positions.setY(i,positions.getY(i)+cloudrestRunwayRise(center+positions.getZ(i)));
      foundation.computeVertexNormals();
      mesh(extendedRunway,foundation,asphalt,airport.x,AIRPORT.elevation-1.05,center).receiveShadow=true;
      extendedLighting=createAirportLighting(scene,[airport,SECOND_AIRPORT,cross],hangarFootprints);
      extendedLighting.setMode(airportLightMode);
    }
    if(extendedRunway){
      extendedRunway.visible=enabled;
      extendedLighting.root.visible=enabled;
    }
    cloudrestRunway.visible=!enabled;
    standardLighting.root.visible=!enabled;
  }
  obstacles.push({...CLOUDREST_TAXIWAY_LIGHT,w:.5,d:.5,top:45.5},{x:SECOND_AIRPORT.x+148,z:SECOND_AIRPORT.z+60,w:.5,d:.5,top:SECOND_AIRPORT.elevation+25.5});
  return {sky,sun,water,lakeSurface,setValleyPlusRiverRipples,setValleyGroves,updateValleyConifers,setCloudrestValleyPlus,updateCloudrestPickup,bridge,southBridge,waterLanding,floatWaterEffects:createFloatWaterEffects(scene,water,lakeSurface.time),deliveryParking:addDeliveryParking(scene),homePickup,updateRunwayFocus,setRunwayDarkening,setMax8Runway,airportLighting,houseLights,hangarLighting,hangars,parkedAircraft,setParkedLivery,remoteAirport:remote,southSettlement:south,dirtRunway,airportMarkers,gates,courseHoops,setObstacleCourse,homeMarker,obstacles,terrain,trees:count};
}


