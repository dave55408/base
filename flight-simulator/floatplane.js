import * as THREE from './vendor/three.module.js';
import { FLOAT_CLEARANCE, FLOAT_HALF_SPAN, lakeDock, lakeHazards, lakeScout, lakeWind } from './water-landing.js';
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
  const keel = -2.81;
  // Long rising bows, a hard chine, a planing step, and tapered sterns.
  const stations = [
    [-3.62, .035, -1.91, -2.05], [-3.35, .23, -1.87, -2.20],
    [-2.78, .35, -1.88, -2.45], [-1.95, .39, -1.89, -2.70],
    [-.7, .40, -1.89, keel + .04], [.34, .39, -1.90, keel],
    [.37, .39, -1.90, keel + .20], [1.20, .35, -1.91, -2.61],
    [2.20, .26, -1.92, -2.46], [2.86, .12, -1.96, -2.23], [2.99, .035, -2.00, -2.12],
  ];
  const positions = [], colors = [], indices = [];
  const shades = [0xe7e6d9, 0xf0efe5, 0xe7e6d9, 0xc5c8c5, 0x535957, 0x343a3a, 0x535957, 0xc5c8c5].map(hex=>new THREE.Color(hex));
  for (const [z, w, top, bottom] of stations) {
    const chine = top + (bottom - top) * .75;
    const crossSection = [
      [-.93 * w, top], [0, top + .035], [.93 * w, top], [w, chine + .07],
      [.78 * w, chine], [0, bottom], [-.78 * w, chine], [-w, chine + .07],
    ];
    for (let i = 0; i < crossSection.length; i++) {
      const [x, y] = crossSection[i];
      positions.push(x, y, z);
      colors.push(shades[i].r, shades[i].g, shades[i].b);
    }
  }
  const count = shades.length;
  for (let station = 0; station < stations.length - 1; station++) {
    for (let i = 0; i < count; i++) {
      const a = station * count + i, b = station * count + (i + 1) % count;
      indices.push(a, a + count, b, b, a + count, b + count);
    }
  }
  const tail = (stations.length - 1) * count;
  for (let i = 1; i < count - 1; i++) indices.push(0, i, i + 1, tail, tail + i + 1, tail + i);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function shadeSubmergedParts(material, lakeColor) {
  material.onBeforeCompile = shader => {
    shader.uniforms.floatLakeColor = { value: lakeColor };
    shader.uniforms.floatLakeLevel = { value: southdellLakeLevel };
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

export function setFloatGear(aircraft, enabled, lakeColor = new THREE.Color(0x3bafb2)) {
  if (!aircraft.wheelGear) return;
  if (enabled && !aircraft.floatGear) {
    const group = new THREE.Group();
    group.name = 'Twin floatplane pontoons';
    const hull = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, metalness: .18, roughness: .46, side: THREE.DoubleSide });
    const alloy = new THREE.MeshStandardMaterial({ color: 0xa1a7a5, metalness: .38, roughness: .38 });
    const stripe = new THREE.MeshStandardMaterial({ color: 0x466d71, roughness: .56 });
    for (const surface of [hull, alloy, stripe]) shadeSubmergedParts(surface, lakeColor);
    const geometry = floatGeometry();
    const rudders = [];
    for (const side of [-1, 1]) {
      const x = side * FLOAT_HALF_SPAN;
      part(group, side < 0 ? 'Port pontoon' : 'Starboard pontoon', geometry, hull, x);
      box(group, 'Pontoon side stripe', stripe, [.023, .048, 2.27], x + side * .378, -2.09, -.73);
      for (const z of [-1.34, .84]) {
        brace(group, alloy, [side * .43, -.54, z + .19], [x, -1.88, z], .046);
        box(group, 'Float mounting plate', alloy, [.27, .034, .22], x, -1.86, z);
      }
      brace(group, alloy, [side * .44, -.53, -.86], [x, -1.88, .84]);
      brace(group, alloy, [side * .44, -.55, .65], [x, -1.88, -1.34], .023);
      const rudder = new THREE.Group();
      rudder.position.set(x, -FLOAT_CLEARANCE - .03, 2.94);
      const blade = new THREE.Group();
      rudder.add(blade);
      box(blade, 'Water rudder', alloy, [.055, .68, .41], 0, -.31, .12);
      rudder.userData.blade = blade;
      group.add(rudder);
      rudders.push(rudder);
    }
    for (const z of [-1.34, .84]) brace(group, alloy, [-FLOAT_HALF_SPAN, -1.82, z], [FLOAT_HALF_SPAN, -1.82, z], .053);
    aircraft.group.add(group);
    aircraft.floatGear = { group, rudders };
  }
  for (const part of aircraft.wheelGear) part.visible = !enabled;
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
