import * as THREE from './vendor/three.module.js';
import { makeJetFloatCamouflage } from './jet-camouflage.js';
import { FLOAT_CLEARANCE, FLOAT_HALF_SPAN, FLOAT_HULL_STATIONS, FLOAT_KEEL_DEPTH, FLOAT_WHEEL_EXTENSION, FLOAT_WHEELS, FLOAT_PROFILES, lakeDock, lakeHazards, lakeScout, lakeWind } from './water-landing.js';
import { southdellLakeLevel } from './southdell-water.js';

function part(parent, name, geometry, material, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material);
  object.name = name;
  object.position.set(x, y, z);
  object.castShadow = object.receiveShadow = true;
  parent.add(object);
  return object;
}

function box(parent, name, material, dimensions, x, y, z) {
  return part(parent, name, new THREE.BoxGeometry(...dimensions), material, x, y, z);
}

function brace(parent, material, a, b, radius = .034) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const middle = from.clone().lerp(to, .5);
  const strut = part(parent, 'Float strut', new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), 8), material, middle.x, middle.y, middle.z);
  strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
  return strut;
}

function floatGeometry() {
  const stations = FLOAT_HULL_STATIONS;
  const positions = [], uvs = [], indices = [];
  const ringSize = 9;
  for (const [z, w, top, bottom] of stations) {
    const chine = top + (bottom - top) * .75;
    const crossSection = [
      [-.93 * w, top], [0, top + .035], [.93 * w, top], [w, chine + .07],
      [.78 * w, chine], [0, bottom], [-.78 * w, chine], [-w, chine + .07],
    ];
    for (let i = 0; i < ringSize; i++) {
      const [x, y] = crossSection[i % crossSection.length];
      positions.push(x, y, z);
      uvs.push(z / 8, i / 16);
    }
  }
  for (let station = 0; station < stations.length - 1; station++) {
    for (let i = 0; i < ringSize - 1; i++) {
      const a = station * ringSize + i, b = a + 1;
      indices.push(a, a + ringSize, b, b, a + ringSize, b + ringSize);
    }
  }
  const tail = (stations.length - 1) * ringSize;
  for (let i = 1; i < ringSize - 2; i++) indices.push(0, i, i + 1, tail, tail + i + 1, tail + i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const seam = new THREE.Vector3(), otherSide = new THREE.Vector3();
  for (let start = 0; start <= tail; start += ringSize) {
    const end = start + ringSize - 1;
    seam.fromBufferAttribute(normals,start).add(otherSide.fromBufferAttribute(normals,end)).normalize();
    normals.setXYZ(start,seam.x,seam.y,seam.z);
    normals.setXYZ(end,seam.x,seam.y,seam.z);
  }
  return geometry;
}

function shadeSubmergedParts(material, lakeColor, waterLevel) {
  material.onBeforeCompile = shader => {
    shader.uniforms.floatLakeColor = { value: lakeColor };
    shader.uniforms.floatLakeLevel = waterLevel;
    shader.vertexShader = 'varying float floatPartHeight;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloatPartHeight=(modelMatrix*vec4(transformed,1.0)).y;');
    shader.fragmentShader = 'varying float floatPartHeight;\nuniform vec3 floatLakeColor;\nuniform float floatLakeLevel;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float immersed=smoothstep(0.0,0.045,floatLakeLevel-floatPartHeight);
      vec3 submergedLight=mix(outgoingLight*0.57,floatLakeColor*0.50,0.63);
      outgoingLight=mix(outgoingLight,submergedLight,immersed);
      #include <opaque_fragment>`);
  };
}

function paintPontoon(material, {stripe,pinstripe}, camouflage) {
  if (!stripe && !camouflage) return;
  const compile = material.onBeforeCompile;
  material.customProgramCacheKey = () => camouflage ? 'float-water-and-sky-camouflage' : 'float-water-and-painted-trim';
  material.onBeforeCompile = function(shader,renderer) {
    compile.call(this,shader,renderer);
    shader.vertexShader = 'varying vec3 floatSkinPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloatSkinPoint=position;');
    shader.fragmentShader = 'varying vec3 floatSkinPoint;\n' + shader.fragmentShader;
    if (camouflage) {
      shader.uniforms.floatCamouflage = { value: camouflage };
      shader.fragmentShader = 'uniform sampler2D floatCamouflage;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 floatCamoUv=vec2((floatSkinPoint.z+3.62)/6.61,1.0-(floatSkinPoint.y+2.82)/.99);
        diffuseColor.rgb=texture2D(floatCamouflage,floatCamoUv).rgb;
      `);
      return;
    }
    shader.uniforms.floatStripeColor = { value: new THREE.Color(stripe.userData.paintColor ?? stripe.color) };
    shader.uniforms.floatPinstripeColor = { value: pinstripe?.color ?? stripe.color };
    shader.uniforms.floatStripeFinish = { value: new THREE.Vector2(stripe.roughness, stripe.metalness) };
    shader.uniforms.floatStripeOpacity = { value: stripe.userData.paintOpacity ?? 1 };
    shader.uniforms.floatHasPinstripe = { value: pinstripe ? 1 : 0 };
    shader.fragmentShader = 'uniform vec3 floatStripeColor,floatPinstripeColor; uniform vec2 floatStripeFinish; uniform float floatStripeOpacity,floatHasPinstripe;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float height=floatSkinPoint.y;
        float edge=max(fwidth(height)*.5,.001);
        float stripe=smoothstep(-2.13-edge,-2.13+edge,height)*(1.0-smoothstep(-2.03-edge,-2.03+edge,height));
        float pin=floatHasPinstripe*smoothstep(-2.019-edge,-2.019+edge,height)*(1.0-smoothstep(-1.995-edge,-1.995+edge,height));
        diffuseColor.rgb=mix(mix(diffuseColor.rgb,floatStripeColor,stripe*floatStripeOpacity),floatPinstripeColor,pin);
        float trimCoverage=max(stripe,pin);
      `).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,floatStripeFinish.x,trimCoverage);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,floatStripeFinish.y,trimCoverage);');
  };
}

function paintedHubcapGeometry(radius,width) {
  const rim=radius*.64, shoulder=width/2+.004, face=shoulder+radius*.10;
  const geometry=new THREE.LatheGeometry([
    [0,-face],[rim*.78,-face],[rim*.95,-face+radius*.035],[rim,-shoulder],
    [rim,shoulder],[rim*.95,face-radius*.035],[rim*.78,face],[0,face],
  ].map(([r,y])=>new THREE.Vector2(r,y)),20);
  // Use the aircraft paint's physical texture scale across the face of the cap.
  const {position,uv}=geometry.attributes;
  for(let i=0;i<position.count;i++)uv.setXY(i,.05+position.getX(i)/8,.08+position.getZ(i)/5);
  return geometry;
}

function addFloatWheel(group, hardware, rubber, hubcap, side, {name,radius,width,outboard,hingeY,hingeZ,axleOffsetZ,fold}) {
  const pivot = new THREE.Group();
  pivot.name = 'Pontoon '+name+' wheel hinge';
  pivot.position.set(side*(FLOAT_HALF_SPAN+outboard),hingeY,hingeZ);
  group.add(pivot);
  const axle = [0, -FLOAT_KEEL_DEPTH - FLOAT_WHEEL_EXTENSION + radius - hingeY, axleOffsetZ];
  brace(pivot, hardware, [0,0,0], axle, radius*.22);
  const wheel = new THREE.Group();
  wheel.name = 'Pontoon '+name+' wheel';
  wheel.position.set(...axle);
  pivot.add(wheel);
  const tire = part(wheel, 'Pontoon tire', new THREE.CylinderGeometry(radius,radius,width,16), rubber);
  const hubGeometry=hubcap===hardware?new THREE.CylinderGeometry(radius*.55,radius*.55,width+.012,12):paintedHubcapGeometry(radius,width);
  const hub = part(wheel, 'Pontoon wheel hub', hubGeometry, hubcap);
  tire.rotation.z = hub.rotation.z = Math.PI/2;
  return {pivot,wheel,radius,fold};
}

export function updateFloatWheels(aircraft, position, speed=0, dt=0) {
  const tuck = THREE.MathUtils.smoothstep(position,0,1);
  for (const {pivot,wheel,radius,fold} of aircraft.floatGear.wheels) {
    pivot.rotation.x = fold*tuck;
    pivot.visible = position < .98;
    if (pivot.visible) wheel.rotation.x = (wheel.rotation.x-speed*dt/radius) % (2*Math.PI);
  }
}

export function setFloatGear(aircraft, enabled, lakeColor = new THREE.Color(0x3bafb2)) {
  const livery=aircraft.group.userData.livery,jet=livery==='jet',dc3=livery==='dc3';
  const wheels=jet?aircraft.gearLegs.map(leg=>leg.pivot):aircraft.wheelGear;
  if (enabled && !aircraft.floatGear) {
    const group = new THREE.Group();
    group.name = 'Twin floatplane pontoons';
    const profile=FLOAT_PROFILES[livery]??FLOAT_PROFILES.cessna;
    group.scale.set(profile.halfSpan/FLOAT_HALF_SPAN,profile.heightScale,profile.lengthScale);
    const offsetY=profile.offsetY??0;
    group.position.set(0,offsetY,profile.offsetZ);
    const finish = aircraft.floatFinish;
    const hull = finish.skin.clone(), hardware = finish.hardware.clone();
    const detailPaint = finish.redTrim?.clone() ?? hardware;
    const rubber = new THREE.MeshStandardMaterial({color:0x202425,roughness:.86});
    const noseHubcap = aircraft.group.userData.livery === 'silver-red' ? rubber : detailPaint;
    hull.side = THREE.DoubleSide;
    const waterLevel = { value: southdellLakeLevel };
    for (const surface of new Set([hull, hardware, rubber, detailPaint])) shadeSubmergedParts(surface, lakeColor, waterLevel);
    paintPontoon(hull, finish, jet ? makeJetFloatCamouflage() : null);
    const geometry = floatGeometry();
    const rudders = [], floatWheels = [];
    for (const side of [-1, 1]) {
      const x = side * FLOAT_HALF_SPAN;
      const mountX = side * (dc3?1.12:jet?.32:.43);
      const mountY = (dc3?-.59:jet?-.63:-.54)-offsetY/profile.heightScale;
      part(group, side < 0 ? 'Port pontoon' : 'Starboard pontoon', geometry, hull, x);
      for (const wheel of FLOAT_WHEELS) {
        const hubcap = wheel.name === 'nose' ? noseHubcap : detailPaint;
        floatWheels.push(addFloatWheel(group, hardware, rubber, hubcap, side, wheel));
      }
      for(const [z,wingZ] of dc3?[[-1.48,-1.65],[1.02,.22]]:[[-1.34,-1.15],[.84,1.03]]){
        brace(group, hardware, [mountX, mountY, wingZ], [x, -1.88, z], dc3?.056:.046);
        box(group, 'Float mounting plate', hardware, [.27, .034, .22], x, -1.86, z);
      }
      if(dc3){
        brace(group,hardware,[mountX,mountY,-1.16],[x,-1.88,1.02],.049);
        brace(group,hardware,[side*.30,mountY-.01,-1.42],[x,-1.88,-1.48],.046);
        brace(group,hardware,[side*.30,mountY-.05,.23],[x,-1.88,1.02],.046);
      }else{
        brace(group, hardware, [mountX, mountY + .01, -.86], [x, -1.88, .84]);
        brace(group, hardware, [mountX, mountY - .01, .65], [x, -1.88, -1.34], .023);
      }
      const rudder = new THREE.Group();
      rudder.position.set(x, -FLOAT_CLEARANCE - .03, 2.94);
      const blade = new THREE.Group();
      rudder.add(blade);
      box(blade, 'Water rudder', detailPaint, [.055, .68, .41], 0, -.31, .12);
      rudder.userData.blade = blade;
      group.add(rudder);
      rudders.push(rudder);
    }
    for(const z of dc3?[-1.48,1.02]:[-1.34,.84]){
      brace(group,hardware,[-FLOAT_HALF_SPAN,-1.82,z],[FLOAT_HALF_SPAN,-1.82,z],dc3?.060:.053);
    }
    aircraft.group.add(group);
    aircraft.floatGear = { group, rudders, waterLevel, wheels:floatWheels };
  }
  for (const part of wheels) part.visible = !enabled&&(!(jet||livery==='gooney')||aircraft.gearPosition<1);
  if (aircraft.floatGear) aircraft.floatGear.group.visible = enabled;
}

export function addLakeDock(scene, groundHeight) {
  const group = new THREE.Group();
  group.name = 'Southdell lake cabin and dock';
  scene.add(group);
  const dock = lakeDock, level = southdellLakeLevel;
  const wood = new THREE.MeshStandardMaterial({ color: 0x77604a, roughness: .91 });
  const lightWood = new THREE.MeshStandardMaterial({ color: 0xb18c65, roughness: .88 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x554238, roughness: .91 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x465750, roughness: .89 });
  const window = new THREE.MeshStandardMaterial({ color: 0xb7b49b, emissive: 0x614627, emissiveIntensity: .4, roughness: .4 });
  const y = groundHeight(dock.cabinX, dock.cabinZ) + .22;
  box(group, 'Cabin foundation', darkWood, [8.6, 1.8, 7.6], dock.cabinX, y - .75, dock.cabinZ);
  box(group, 'Lakeside cabin', wood, [8, 4.2, 7], dock.cabinX, y + 2.1, dock.cabinZ);
  for (let row = 1; row <= 7; row++) {
    box(group, 'Cabin log seam', darkWood, [.11, .045, 7.06], dock.cabinX + 4, y + row * .52, dock.cabinZ);
    for (const side of [-1, 1]) box(group, 'Cabin log seam', darkWood, [8.06, .045, .11], dock.cabinX, y + row * .52, dock.cabinZ + side * 3.5);
  }
  for (const side of [-1, 1]) {
    const panel = box(group, 'Cabin roof', roof, [9.4, .24, 4.57], dock.cabinX, y + 5.04, dock.cabinZ + side * 1.96);
    panel.rotation.x = side * .42;
  }
  box(group, 'Cabin door', darkWood, [.14, 2.55, 1.25], dock.cabinX + 4.06, y + 1.275, dock.cabinZ - 1.25);
  box(group, 'Cabin window surround', lightWood, [.16, 1.45, 1.86], dock.cabinX + 4.07, y + 2.58, dock.cabinZ + 1.37);
  box(group, 'Cabin window', window, [.05, 1.21, 1.62], dock.cabinX + 4.17, y + 2.58, dock.cabinZ + 1.37);
  box(group, 'Cabin window mullion', darkWood, [.07, 1.21, .08], dock.cabinX + 4.20, y + 2.58, dock.cabinZ + 1.37);
  box(group, 'Cabin chimney', darkWood, [.9, 2.4, .9], dock.cabinX - 2.6, y + 5.30, dock.cabinZ);
  const deckY = level + 1.15;
  for (let x = dock.shoreX; x < dock.endX - 3; x += 1.15) {
    box(group, 'Dock plank', x % 3 < 1.4 ? wood : lightWood, [1.1, .22, 4.7], x, deckY, dock.z);
  }
  for (let z = -dock.length / 2 + .55; z < dock.length / 2; z += 1.1) {
    box(group, 'Dock head plank', z % 3 < .1 ? wood : lightWood, [5.6, .24, 1.05], dock.endX - 3, deckY, dock.z + z);
  }
  for (const x of [dock.shoreX + 7, dock.shoreX + 19, dock.shoreX + 31, dock.endX - 2]) {
    for (const z of [dock.z - 2.3, dock.z + 2.3]) {
      const bottom = groundHeight(x, z) - .3;
      const height = Math.max(1, deckY + .8 - bottom);
      box(group, 'Dock piling', darkWood, [.56, height, .56], x, bottom + height / 2, z);
    }
  }
  for (const z of [dock.z - 12.5, dock.z + 12.5]) {
    const x = dock.endX - 1.1, bottom = groundHeight(x, z) - .3;
    const height = deckY + .9 - bottom;
    box(group, 'Dock head piling', darkWood, [.65, height, .65], x, bottom + height / 2, z);
  }
  const rampStart = dock.shoreX - 26;
  const rampTop = groundHeight(rampStart, dock.z) + .35;
  const ramp = box(group, 'Ramp to shore', lightWood, [Math.hypot(26, deckY-rampTop), .22, 4.35],
    dock.shoreX - 13, (rampTop + deckY) / 2, dock.z);
  ramp.rotation.z = Math.atan2(deckY - rampTop, 26);
  for (let x = dock.cabinX + 4.5; x < rampStart; x += 1.5) {
    const z = THREE.MathUtils.lerp(dock.cabinZ - 1.25, dock.z, (x - dock.cabinX - 4.5) / (rampStart - dock.cabinX - 4.5));
    box(group, 'Cabin path stone', darkWood, [1.25, .19, 2.3], x, groundHeight(x,z) + .12, z);
  }
  const gold = new THREE.MeshBasicMaterial({ color: 0xffdf91 });
  const marker = part(group, 'Gold dock diamond', new THREE.OctahedronGeometry(1.55), gold, dock.x, level + 4.7, dock.z);
  const outline = new THREE.RingGeometry(dock.radius - .52, dock.radius, 4).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2);
  const berth = part(group, 'Gold docking square', outline, gold, dock.x, level + .14, dock.z);
  for (const target of [marker, berth]) target.castShadow = target.receiveShadow = false;
  const sockBase = groundHeight(lakeScout.x, lakeScout.z);
  const poleHeight = 7;
  box(group, 'Cabin windsock pole', darkWood, [.18, poleHeight, .18], lakeScout.x, sockBase + poleHeight / 2, lakeScout.z);
  const orange = new THREE.MeshStandardMaterial({ color: 0xff761c, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: 0xfff4d8, side: THREE.DoubleSide });
  const downwind = new THREE.Vector3(lakeWind.x, -.16, lakeWind.z).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const windsock = new THREE.Group();
  windsock.name = 'Cabin windsock';
  windsock.position.set(lakeScout.x, sockBase + poleHeight - .25, lakeScout.z);
  group.add(windsock);
  for (let i = 0; i < 5; i++) {
    const length = .72;
    const inlet = .49 - i * .072, outlet = inlet - .072;
    const center = downwind.clone().multiplyScalar((i + .5) * length);
    const stripe = part(windsock, 'Windsock stripe', new THREE.CylinderGeometry(outlet, inlet, length, 16, 1, true),
      i % 2 ? white : orange, center.x, center.y, center.z);
    stripe.quaternion.setFromUnitVectors(up, downwind);
  }
  const hazards = new THREE.Group();
  hazards.name = 'Water landing visual hazards';
  group.add(hazards);
  const buoy = new THREE.MeshStandardMaterial({ color: 0xe87026, roughness: .54 });
  const boat = new THREE.MeshStandardMaterial({ color: 0x6c3332, roughness: .76 });
  for (const hazard of lakeHazards) {
    const {x,z,kind} = hazard;
    if (kind === 'buoy') {
      part(hazards, 'Lake approach buoy', new THREE.ConeGeometry(.93, 1.5, 12), buoy, x, level + .45, z);
    } else if (kind === 'floating log') {
      const log = part(hazards, 'Floating log', new THREE.CylinderGeometry(.38, .48, 8.4, 10), darkWood, x, level+.05, z);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = .32;
    } else {
      const hull = part(hazards,'Moored skiff hull',new THREE.SphereGeometry(1,20,12),boat,x,level-.12,z);
      hull.scale.set(1.6,.85,4.3);
      box(hazards,'Skiff gunwale',lightWood,[2.6,.15,6.3],x,level+.38,z);
      for(const offset of [-1.55,1])box(hazards,'Skiff seat',darkWood,[2.5,.16,.42],x,level+.54,z+offset);
    }
  }
  marker.visible = berth.visible = hazards.visible = false;
  return { marker, berth, hazards, x: dock.cabinX, z: dock.cabinZ, w: 9, d: 8, top: y + 7.1 };
}
