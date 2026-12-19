import * as THREE from './vendor/three.module.js';
import {deliveryMissions} from './delivery-missions.js';

export const HOME_PICKUP_WHEELS = {frontAxleZ: -1.66, rearAxleZ: 1.68, tireWidth: 0.26};

function material(color, roughness = 0.72) {
  return new THREE.MeshStandardMaterial({color, roughness});
}

function addMesh(group, geometry, finish, x, y, z) {
  const mesh = new THREE.Mesh(geometry, finish);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function box(group, width, height, depth, finish, x, y, z) {
  return addMesh(group, new THREE.BoxGeometry(width, height, depth), finish, x, y, z);
}

function cabBody(group, width, profile, paint) {
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: true, bevelSize: 0.065, bevelThickness: 0.065, bevelSegments: 2
  });
  addMesh(group, geometry, paint, width / 2, 0, 0).rotation.y = -Math.PI / 2;
}

function postalSideArt(group, x, y, z, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 224;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#244882';
  ctx.fillRect(0, 0, 512, 224);
  ctx.strokeStyle = '#fff4de';
  ctx.lineWidth = 8;
  ctx.strokeRect(23, 23, 466, 178);
  ctx.strokeRect(45, 71, 110, 82);
  ctx.beginPath();
  ctx.moveTo(45, 71);
  ctx.lineTo(100, 115);
  ctx.lineTo(155, 71);
  ctx.stroke();
  ctx.fillStyle = '#fff4de';
  ctx.textAlign = 'center';
  ctx.font = 'bold 45px Arial';
  ctx.fillText('VALLEY POST', 315, 106);
  ctx.font = 'bold 29px Arial';
  ctx.fillText('RIDGEVIEW', 315, 152);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const finish = new THREE.MeshStandardMaterial({map: texture, roughness: 0.8});
  for (const side of [-1, 1]) {
    const sign = addMesh(group, new THREE.PlaneGeometry(width, height), finish, x * side, y, z);
    sign.rotation.y = side * Math.PI / 2;
    sign.castShadow = false;
  }
}

function buildTruck(postal) {
  const truck = new THREE.Group();
  truck.name = postal ? 'Ridgeview post office truck' : 'Southdell delivery truck';
  const paint = material(postal ? 0xeeeae0 : 0xc72921, 0.34);
  const cargo = material(0xa82019, 0.52);
  const cream = material(0xe9dfc9, 0.55);
  const glass = material(0x203e43, 0.23);
  const tire = material(0x222325, 0.95);
  const steel = material(0x777b7a, 0.46);
  const chassis = material(0x282a2c);
  const red = material(0xab242b);
  const blue = material(0x26598f);
  const amber = material(0xed9b42);
  const lamp = material(0xf9f1d4);

  const width = postal ? 2.08 : 2.45;
  const height = postal ? 2.78 : 3.39;
  const depth = postal ? 3.24 : 3.72;
  const boxStart = postal ? -0.65 : -1.35;
  const boxCenter = boxStart + depth / 2;
  const cargoFloor = postal ? 0.66 : 0.96;
  const front = postal ? -3.03 : -3.6;
  const rear = boxStart + depth;
  const rim = postal ? 0.39 : 0.51;

  box(truck, width - 0.32, 0.27, rear - front, chassis, 0, 0.58, (rear + front) / 2);
  box(truck, width, height - cargoFloor, depth, postal ? paint : cargo, 0, (height + cargoFloor) / 2, boxCenter);
  box(truck, width + 0.06, postal ? 0.09 : 0.14, depth + 0.06, postal ? steel : cream, 0, height, boxCenter);
  box(truck, width + 0.04, 0.08, depth + 0.04, postal ? steel : chassis, 0, cargoFloor + 0.04, boxCenter);
  const profile = postal
    ? [[front, 0.57], [front, 1.02], [-2.57, 1.29], [-2.13, 1.42], [-1.57, 2.72], [boxStart, 2.72], [boxStart, 0.57]]
    : [[front, 0.65], [front, 1.49], [-3.46, 1.55], [-3.11, 1.84], [-2.58, 3.02], [boxStart, 3.02], [boxStart, 0.65]];
  cabBody(truck, width - 0.12, profile, paint);

  const windshieldBottom = profile[3];
  const windshieldTop = profile[4];
  const rise = windshieldTop[1] - windshieldBottom[1];
  const rake = windshieldTop[0] - windshieldBottom[0];
  const glassZ = (windshieldTop[0] + windshieldBottom[0]) / 2 - 0.085;
  box(truck, width - 0.28, Math.hypot(rise, rake) - 0.28, 0.042, glass,
    0, (windshieldTop[1] + windshieldBottom[1]) / 2, glassZ).rotation.x = Math.atan2(rake, rise);

  const grille = box(truck, width * 0.56, postal ? 0.26 : 0.49, 0.07, chassis, 0, postal ? 0.87 : 1.17, front - 0.09);
  for (let i = -3; i <= 3; i++) {
    box(truck, postal ? 0.032 : 0.05, postal ? 0.19 : 0.39, 0.014, steel, i * width * 0.065, grille.position.y, front - 0.132);
  }
  box(truck, width + 0.07, postal ? 0.23 : 0.26, 0.23, chassis, 0, postal ? 0.53 : 0.79, front - 0.09);
  box(truck, width + 0.04, 0.17, 0.2, chassis, 0, 0.58, rear + 0.09);
  box(truck, 0.035, height - cargoFloor - 0.2, 0.037, steel, 0, (height + cargoFloor) / 2, rear + 0.028);
  for (const side of [-1, 1]) {
    const sideX = side * width / 2;
    const doorZ = postal ? -1.22 : -2.14;
    const doorY = postal ? 1.99 : 2.44;
    if (postal) {
      box(truck, 0.034, 0.61, 0.72, glass, sideX, doorY, doorZ);
    } else {
      const windowShape = new THREE.Shape([
        [-2.93, 1.95], [-2.51, 2.84], [-1.64, 2.84], [-1.64, 1.95]
      ].map(([z, y]) => new THREE.Vector2(-side * z, y)));
      const window = addMesh(truck, new THREE.ShapeGeometry(windowShape), glass, side * (width / 2 + 0.012), 0, 0);
      window.rotation.y = side * Math.PI / 2;
    }
    box(truck, 0.045, 0.075, 0.24, chassis, sideX, doorY - 0.49, doorZ + 0.22);
    box(truck, 0.33, 0.06, 0.05, steel, sideX + side * 0.14, doorY - 0.13, doorZ - 0.38);
    box(truck, 0.095, 0.26, 0.16, chassis, sideX + side * 0.31, doorY - 0.13, doorZ - 0.38);
    box(truck, 0.33, postal ? 0.19 : 0.27, 0.065, lamp, side * width * 0.37, postal ? 0.89 : 1.19, front - 0.088);
    if (postal) box(truck, 0.18, 0.09, 0.065, amber, side * width * 0.42, 1.0, front - 0.066);
    box(truck, 0.15, 0.19, 0.05, red, side * width * 0.41, 0.83, rear + 0.04);
    for (const axle of [front + 0.85, rear - (postal ? 0.79 : 1.4)]) {
      addMesh(truck, new THREE.CylinderGeometry(rim, rim, 0.24, 18), tire, side * (width / 2 - 0.03), rim, axle).rotation.z = Math.PI / 2;
      addMesh(truck, new THREE.CylinderGeometry(rim * 0.52, rim * 0.52, 0.045, 12), steel, side * (width / 2 + 0.093), rim, axle).rotation.z = Math.PI / 2;
    }
    if (postal) {
      const stripeZ = (boxStart + rear) / 2;
      box(truck, 0.028, 0.09, depth - 0.03, red, sideX, 1.38, stripeZ);
      box(truck, 0.028, 0.09, depth - 0.03, blue, sideX, 1.25, stripeZ);
    } else {
      box(truck, 0.028, 0.14, depth - 0.03, cream, sideX, 1.95, boxCenter);
      box(truck, 0.028, 0.07, depth - 0.03, cream, sideX, 1.77, boxCenter);
    }
  }
  if (postal) postalSideArt(truck, width / 2 + 0.019, 2.04, boxCenter, 2.15, 0.96);
  return truck;
}

export function makeHomePickup({bodyColor = 0xc52c23, bedColor = 0x671e1a} = {}) {
  const truck = new THREE.Group();
  truck.name = 'Last Flight Home vintage pickup';
  const bodyPaint = material(bodyColor, 0.32);
  const bed = material(bedColor, 0.65);
  const chrome = material(0xbec4c3, 0.28);
  const rubber = material(0x222324, 0.9);
  const glass = material(0x28424a, 0.23); glass.side = THREE.DoubleSide;
  const headlight = material(0xffeed2, 0.24);
  const taillight = material(0xa82c21, 0.26);
  const amber = material(0xe6a349, 0.3);

  // The lower body has open wheel wells and supports a separate cab and cargo bed.
  cabBody(truck, 1.87, [
    [-2.56,.52],[-2.56,1.13],[-2.35,1.25],[-.86,1.29],[2.48,1.20],[2.48,.51],
    [2.09,.51],[2.02,.73],[1.85,.85],[1.49,.85],[1.31,.72],[1.24,.51],
    [-1.22,.51],[-1.30,.72],[-1.48,.85],[-1.84,.85],[-2.01,.73],[-2.08,.51]
  ], bodyPaint);
  cabBody(truck, 1.76, [
    [-.94,1.21],[-.56,1.85],[-.43,1.91],[.31,1.91],[.48,1.82],[.53,1.21]
  ], bodyPaint);

  const windshield = box(truck, 1.49,.57,.035,glass,0,1.56,-.85);
  windshield.rotation.x = Math.atan2(.38,.64);
  box(truck, 1.44,.40,.035,glass,0,1.57,.593).rotation.x = -.08;
  box(truck, 1.59,.045,1.82,bed,0,1.225,1.51);
  for(let rib=-3;rib<=3;rib++)box(truck,.055,.018,1.72,bodyPaint,rib*.21,1.252,1.51);
  box(truck, 1.76, .34, .09, bodyPaint, 0, 1.38, 2.47).name = 'Pickup closed tailgate';
  box(truck, .24, .045, .035, chrome, 0, 1.46, 2.52);
  box(truck, 1.85,.14,.18,chrome,0,.52,2.52);

  box(truck,1.95,.14,.19,chrome,0,.54,-2.62);
  box(truck,1.77,.31,.09,rubber,0,.94,-2.60);
  for(const y of [.835,.94,1.045])box(truck,1.76,.035,.05,chrome,0,y,-2.66);
  for(const side of [-1,1]){
    const x = side*.94;
    const windowShape = new THREE.Shape([
      [-.74,1.34],[-.48,1.76],[-.38,1.81],[.26,1.81],[.37,1.73],[.39,1.34]
    ].map(([z,y])=>new THREE.Vector2(z,y)));
    const sideWindow = addMesh(truck,new THREE.ShapeGeometry(windowShape),glass,side*.96,0,0);
    sideWindow.rotation.y = -Math.PI/2;
    sideWindow.castShadow = false;
    box(truck,.18,.35,1.94,bodyPaint,x,1.37,1.50);
    box(truck,.03,.044,4.78,chrome,side*.965,1.13,-.035);
    box(truck,.04,.042,.16,chrome,x,1.27,.21);
    box(truck,.11,.044,.043,chrome,side*1.02,1.38,-.66);
    box(truck,.065,.12,.15,chrome,side*1.09,1.40,-.66);
    box(truck,.022,.25,.072,taillight,side*.925,1.28,2.50);
    box(truck,.035,.085,.18,amber,side*.94,1.16,-2.34);
    const headlamp = addMesh(truck,new THREE.CylinderGeometry(.13,.13,.045,18),headlight,side*.69,.96,-2.69);
    headlamp.rotation.x = Math.PI/2;
    for(const axle of [HOME_PICKUP_WHEELS.frontAxleZ,HOME_PICKUP_WHEELS.rearAxleZ]){
      addMesh(truck,new THREE.CylinderGeometry(.39,.39,HOME_PICKUP_WHEELS.tireWidth,20),rubber,side*.88,.39,axle).rotation.z=Math.PI/2;
      addMesh(truck,new THREE.CylinderGeometry(.21,.21,.04,18),chrome,side*1.016,.39,axle).rotation.z=Math.PI/2;
    }
  }
  return truck;
}


export function addDeliveryParking(scene) {
  const paint = new THREE.MeshBasicMaterial({color: 0xffd87a});
  const beaconPaint = new THREE.MeshBasicMaterial({color: 0xffdf91});
  return new Map(deliveryMissions.map(mission => {
    const {airport, truck, bay, id, hangar} = mission;
    const ground = airport.elevation + (hangar ? 0.42 : id === 'mail' ? 0.19 : 0.09);
    if (truck) {
      const vehicle = buildTruck(id === 'mail');
      vehicle.position.set(truck.x, ground, truck.z);
      if (id === 'supplies') vehicle.rotation.y = Math.PI;
      scene.add(vehicle);
    }

    const parking = new THREE.Group();
    parking.name = mission.title + (hangar ? ' hangar parking' : ' handoff bay');
    parking.position.set(bay.x, ground + 0.025, bay.z);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        box(parking, 3.5, 0.025, 0.3, paint, side * 7.25, 0, end * 10);
        box(parking, 0.3, 0.025, 3.5, paint, side * 9, 0, end * 8.25);
      }
    }
    const beacon = addMesh(parking, new THREE.OctahedronGeometry(1.3), beaconPaint, hangar ? hangar.doorOffset + 2.5 : 0, 5, 0);
    beacon.name = 'Handoff marker';
    parking.traverse(part => { part.castShadow = false; });
    parking.visible = false;
    scene.add(parking);
    return [id, parking];
  }));
}

