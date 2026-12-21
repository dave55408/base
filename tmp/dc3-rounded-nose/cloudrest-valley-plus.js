import * as THREE from './vendor/three.module.js';
import { AIRPORT, AIRPORT_APRONS, CLOUDREST_FIELD_Z, CLOUDREST_CROSS_RUNWAY, FIR_HOLLOW_AVENUE, withinRunway, cloudrestTaxiwayAt } from './flight.js';
import { makeHomePickup } from './delivery-trucks.js';
import { glowTexture } from './aircraft-lights.js';

export const cloudrestStreets = {
  northSouth: [FIR_HOLLOW_AVENUE.x, -895, -730, -565],
  eastWest: [-310, -90, 130, 350, 570],
};
export const cloudrestAirportAccess = {
  crossStreetZ: CLOUDREST_FIELD_Z + cloudrestStreets.eastWest[2],
  parkingOffsetX: 14,
  eastStopOffsetX: 15.5,
};
const extraFrontYardDepth = 4;
const residentialDrivewayDepth = 41.6; // Existing garage driveways on Driftwood St.
const garageDoorOffset = .4;
const frontWalkDepth = 2.5 + extraFrontYardDepth;
const fencedWalkDepth = 10 + extraFrontYardDepth;
const houseFront = house => house.z - house.rearYardDirection * house.d / 2;
const fencedHouseIndex = 9; // Middle house in the west block off the second cross street.
// Keep garages on 24 of the 40 lots, spread across all five rows.
const garageLots = new Set([
  0, 1, 2, 5, 7,
  8, 10, 12, 13, 15,
  16, 18, 20, 21, 23,
  24, 25, 27, 29, 30,
  33, 35, 36, 38,
]);
const garageScale = 1.2;
const drivewayPickups = new Map([
  [2, ['white', 0xedece5]],
  [13, ['silver', 0xb3bac0]],
  [38, ['blue', 0x294e83]],
]);
export const cloudrestAsphaltTileSize = 128;
export const cloudrestCrossStreetWidth = 10;
const alpenglowStreetZ = CLOUDREST_FIELD_Z + cloudrestStreets.eastWest[0];
const municipalLotsFrontZ = alpenglowStreetZ - cloudrestCrossStreetWidth / 2 - 4.5;
const publicSidewalkWidth = 2.5;

export function mapCloudrestAsphalt(geometry,x,z) {
  const {position,normal,uv}=geometry.attributes;
  for(let i=0;i<uv.count;i++){
    if(normal.getY(i)>.99)uv.setXY(i,(position.getX(i)+x)/cloudrestAsphaltTileSize,-(position.getZ(i)+z)/cloudrestAsphaltTileSize);
  }
}

export function layoutCloudrestHouses(houses) {
  // Three, three, and two lots across the blocks. The southern row leaves room for the church.
  const columns = [-1030, -984, -929, -866, -819, -763, -686, -618];
  const drivewayStreets = cloudrestStreets.eastWest;
  const garageWidth = 7 * garageScale, garageDepth = 8.2 * garageScale;
  const garageHeight = 4.35 * garageScale, garageRise = 1.45 * garageScale;
  return houses.map((house, index) => {
    const row = Math.floor(index / columns.length), column = index % columns.length;
    const xOffset = house.x - (-1025 + column * 58);
    const flipped = row === drivewayStreets.length - 1;
    const side = flipped ? -1 : 1;
    const street = CLOUDREST_FIELD_Z + drivewayStreets[row];
    const driveDirection = row < 3 ? -1 : 1;
    const hasGarage = garageLots.has(index);
    const doorOffset = hasGarage ? garageDoorOffset : frontWalkDepth;
    const walkDepth = index === fencedHouseIndex ? fencedWalkDepth : doorOffset;
    const setback = cloudrestCrossStreetWidth / 2 + residentialDrivewayDepth + walkDepth;
    const front = street - driveDirection * setback;
    const x = columns[column] + xOffset * .65;
    const z = front - driveDirection * house.d / 2;
    const garage = hasGarage ? {
      // Keep the garage attached to the house and its door at the same setback.
      x: x - side * (house.w / 2 + garageWidth / 2 - .2),
      z: front + driveDirection * (garageDoorOffset - garageDepth / 2),
      w: garageWidth, d: garageDepth, height: garageHeight, rise: garageRise,
      top: AIRPORT.elevation + garageHeight + garageRise, direction: driveDirection,
    } : null;
    return {
      ...house,
      x, z, garage, flipped, street,
      yardTreeSide: (column + row) % 2 === 0 ? ((Math.floor(column / 2) + row) % 2 === 0 ? -side : side) : 0,
      rearYardDirection: -driveDirection,
    };
  });
}

function grainTexture(base, contrast, flecks) {
  const size = 128, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = (Math.imul(x + 19, 73856093) ^ Math.imul(y + 73, 19349663)) >>> 0;
      const mottling = Math.sin(x * .099 + y * .048) * Math.cos(y * .103 - x * .049);
      const tone = Math.round(base + contrast * mottling - (grain % 11) * flecks);
      pixels.set([tone, tone, tone, 255], (y * size + x) * 4);
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

function masonryTexture(rows, columns) {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const row = y * rows / size;
    for (let x = 0; x < size; x++) {
      const column = x * columns / size + .5 * (Math.floor(row) % 2);
      const across = column % 1, down = row % 1;
      const tile = ((Math.floor(column) % columns) * 31 + Math.floor(row) * 67) % 29;
      const tone = across < .045 || down < .085 ? 154 : 198 + tile + 15 * down;
      const offset = (y * size + x) * 4;
      pixels.set([tone, tone, tone, 255], offset);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function roofGeometry(ridgeX, ridgeInset, infill = false) {
  const corners = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]];
  const frontRidge = [ridgeX, 1, -.5 + ridgeInset], backRidge = [ridgeX, 1, .5 - ridgeInset];
  const positions = [], uv = [];
  function triangle(a, b, c, alongX = false) {
    for (const [x, y, z] of [a, b, c]) {
      positions.push(x, y, z);
      uv.push((alongX ? x : z) * 2, y * 1.25);
    }
  }
  const [frontLeft, frontRight, backRight, backLeft] = corners;
  if (infill || ridgeInset > 0) {
    triangle(frontLeft, frontRidge, frontRight, true);
    triangle(backRight, backRidge, backLeft, true);
  }
  if (!infill) {
    triangle(frontLeft, backLeft, backRidge);
    triangle(frontLeft, backRidge, frontRidge);
    triangle(frontRight, frontRidge, backRidge);
    triangle(frontRight, backRidge, backRight);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function addHouseLots(group, houses, plaster, gardenMaterial, glassMaterial) {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const gardens = new THREE.InstancedMesh(unitBox, gardenMaterial, houses.length);
  const homes = new THREE.InstancedMesh(unitBox, plaster, houses.length);
  gardens.name = 'Cloudrest house gardens';
  homes.name = 'Cloudrest textured house walls';
  gardens.receiveShadow = true;
  homes.castShadow = homes.receiveShadow = true;
  const transform = new THREE.Object3D();
  for (const [index, { x, z, w, d, h, wallColor, yardTreeSide, rearYardDirection }] of houses.entries()) {
    transform.position.set(x, AIRPORT.elevation + .1, z+(yardTreeSide?rearYardDirection*5:0));
    transform.scale.set(w + (yardTreeSide ? 12 : 5), .08, d + (yardTreeSide ? 17 : 7));
    transform.updateMatrix();
    gardens.setMatrixAt(index, transform.matrix);
    transform.position.set(x,AIRPORT.elevation+h/2,z);
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    homes.setMatrixAt(index, transform.matrix);
    homes.setColorAt(index, wallColor);
  }
  group.add(gardens, homes);

  const trim = new THREE.MeshStandardMaterial({ color: 0xc2b7a0, roughness: .86 });
  const frames = new THREE.InstancedMesh(unitBox, trim, houses.length * 7);
  const windows = new THREE.InstancedMesh(unitBox, glassMaterial, houses.length * 7);
  frames.name = 'Cloudrest house window frames';
  windows.name = 'Cloudrest house windows';
  let windowIndex = 0;
  for (const [index, { x, z, w, d, h, flipped }] of houses.entries()) {
    const faces = [
      { yaw: Math.PI, setback: d / 2, span: w, offsets: [-.24, 0, .24] },
      { yaw: Math.PI / 2, setback: w / 2, span: d, offsets: [-.19, .19] },
      { yaw: 0, setback: d / 2, span: w, offsets: [index % 2 ? .19 : -.19] },
      { yaw: -Math.PI / 2, setback: w / 2, span: d, offsets: [index % 2 ? -.12 : .12] },
    ];
    const height = THREE.MathUtils.clamp(h * .22, 1.8, 2.75);
    for (const { yaw: faceYaw, setback, span, offsets } of faces) {
      const yaw = faceYaw + (flipped ? Math.PI : 0);
      const facingX = Math.sin(yaw), facingZ = Math.cos(yaw);
      const width = THREE.MathUtils.clamp(span * .13, 1.9, 2.8);
      transform.rotation.y = yaw;
      for (const offset of offsets) {
        const along = offset * span;
        transform.position.set(x + facingX * (setback + .06) + facingZ * along,
          AIRPORT.elevation + h * .65, z + facingZ * (setback + .06) - facingX * along);
        transform.scale.set(width + .27, height + .27, .14);
        transform.updateMatrix();
        frames.setMatrixAt(windowIndex, transform.matrix);
        transform.position.x += facingX * .087;
        transform.position.z += facingZ * .087;
        transform.scale.set(width, height, .08);
        transform.updateMatrix();
        windows.setMatrixAt(windowIndex++, transform.matrix);
      }
    }
  }
  group.add(frames, windows);

  const doorTrim = new THREE.InstancedMesh(new THREE.BoxGeometry(2.65, 3.7, .18), trim, houses.length);
  const doors = new THREE.InstancedMesh(new THREE.BoxGeometry(2.24, 3.4, .14),
    new THREE.MeshStandardMaterial({ roughness: .85 }), houses.length);
  const handles = new THREE.InstancedMesh(new THREE.BoxGeometry(.25, .12, .16), trim, houses.length);
  doorTrim.name = 'Cloudrest house door surrounds';
  doors.name = 'Cloudrest house front doors';
  handles.name = 'Cloudrest house door handles';
  const doorColors = [0x684334, 0x405b55, 0x394d60, 0x744b3c].map(color => new THREE.Color(color));
  const matrix = new THREE.Matrix4();
  for (const [index, house] of houses.entries()) {
    const front = houseFront(house), facing = -house.rearYardDirection;
    doorTrim.setMatrixAt(index, matrix.makeTranslation(house.x, AIRPORT.elevation + 1.85, front + facing * .075));
    doors.setMatrixAt(index, matrix.makeTranslation(house.x, AIRPORT.elevation + 1.71, front + facing * .19));
    doors.setColorAt(index, doorColors[index % doorColors.length]);
    handles.setMatrixAt(index, matrix.makeTranslation(house.x + facing * .76, AIRPORT.elevation + 1.62, front + facing * .31));
  }
  for (const batch of [doorTrim, doors, handles]) batch.receiveShadow = true;
  group.add(doorTrim, doors, handles);

  const fencedHouse = houses[fencedHouseIndex];
  if (fencedHouse) addHouseBackDoor(group, fencedHouse, trim);
}

function addHouseBackDoor(group, house, trim) {
  const entrance = new THREE.Group();
  entrance.name = 'Cloudrest fenced house back entrance';
  const direction = house.rearYardDirection;
  entrance.position.set(house.x, AIRPORT.elevation, house.z + direction * house.d / 2);
  entrance.rotation.y = direction > 0 ? 0 : Math.PI;
  group.add(entrance);
  const paint = new THREE.MeshStandardMaterial({ color: 0x4b6557, roughness: .87 });
  sceneryPiece(entrance, new THREE.BoxGeometry(2.04, 3.13, .18), trim, 0, 1.58, .075);
  sceneryPiece(entrance, new THREE.BoxGeometry(1.73, 2.89, .14), paint, 0, 1.51, .19)
    .name = 'Cloudrest fenced house back door';
  sceneryPiece(entrance, new THREE.BoxGeometry(.22, .11, .13), trim, .57, 1.36, .30);
  sceneryPiece(entrance, new THREE.BoxGeometry(2.35, .22, 1.16), trim, 0, .13, .63);
}

function addYardTrees(group, houses, groundHeight) {
  const extraDeciduous = new Set([1, 12, 21, 26, 39]);
  const coniferLots = new Set([3, 10, 17, 28, 35, 37]);
  const frontYardLots = new Set([
    0, 1, 3, 6,
    11, 12, 15,
    17, 18, 21,
    26, 27, 28,
    32, 36, 39,
  ]);
  const deciduous = [], extraTrees = [], conifers = [];
  for (const [index, { x, z, w, d, garage, yardTreeSide, rearYardDirection }] of houses.entries()) {
    const side = yardTreeSide || (index % 2 ? 1 : -1);
    const variation = Math.sin((yardTreeSide ? deciduous.length : index) * 2.19);
    const inFront = frontYardLots.has(index);
    const treeSide = inFront && garage ? Math.sign(x - garage.x) : side;
    const lateralOffset = inFront ? w * .42 + variation : w * (.27 + variation * .045);
    const depthOffset = inFront ? -(d / 2 + 17 + variation * 2) : d / 2 + 8.8 + variation * .5;
    const treeX = x + treeSide * lateralOffset;
    const treeZ = z + rearYardDirection * depthOffset;
    const ground = Math.max(AIRPORT.elevation + .14, groundHeight(treeX, treeZ));
    const broadleaf = [treeX, ground, treeZ, 1 + variation * .2, treeSide * .045];
    if (yardTreeSide) deciduous.push(broadleaf);
    if (extraDeciduous.has(index)) extraTrees.push(broadleaf);
    if (coniferLots.has(index)) {
      conifers.push([treeX, ground, treeZ, .52 + .04 * (index % 4), index * 1.7]);
    }
  }
  addDeciduousTrees(group, deciduous.concat(extraTrees), 'Cloudrest yard tree');
  addConiferTrees(group, conifers, 'Cloudrest yard conifer');
}

function addDeciduousTrees(group, sites, name) {
  const bark = new THREE.MeshStandardMaterial({ color: 0x695545, roughness: 1 });
  const leaves = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.19, .32, 1, 6), bark, sites.length);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leaves, sites.length * 3);
  trunks.name = name+' trunks';
  crowns.name = name+' crowns';
  crowns.castShadow = true;
  const transform = new THREE.Object3D();
  const colors = [0x627549, 0x73864e, 0x566e48, 0x798c5b].map(color => new THREE.Color(color));
  for (const [index,[treeX,ground,treeZ,scale,lean]] of sites.entries()) {
    const heightScale = scale * 2;
    transform.position.set(treeX, ground + heightScale * 2.4, treeZ);
    transform.rotation.set(0, 0, lean);
    transform.scale.set(scale, heightScale * 4.8, scale);
    transform.updateMatrix();
    trunks.setMatrixAt(index, transform.matrix);
    for (let lobe = 0; lobe < 3; lobe++) {
      const heading = index * 1.7 + lobe * Math.PI * 2 / 3;
      const reach = lobe === 0 ? .53 : 1.44;
      transform.position.set(treeX + Math.cos(heading) * scale * reach, ground + heightScale * (lobe === 0 ? 6.1 : 4.9),
        treeZ + Math.sin(heading) * scale * reach);
      transform.rotation.set(0, heading, 0);
      transform.scale.set(scale * (lobe === 0 ? 2.45 : 2.05), heightScale * (lobe === 0 ? 2.7 : 1.95), scale * 2.05);
      transform.updateMatrix();
      const crownIndex = index * 3 + lobe;
      crowns.setMatrixAt(crownIndex, transform.matrix);
      crowns.setColorAt(crownIndex, colors[(index + (lobe === 0 ? 0 : 1)) % colors.length]);
    }
  }
  group.add(trunks, crowns);
}

function addCloudrestPark(group, grass) {
  const park = new THREE.Group();
  park.name = 'Cloudrest park';
  park.position.set(-769, AIRPORT.elevation, CLOUDREST_FIELD_Z + 68);
  group.add(park);
  const outline = new THREE.Shape();
  const eastStreetEdge = cloudrestStreets.northSouth[2] - 5.5 - park.position.x;
  const southStreetEdge = CLOUDREST_FIELD_Z + cloudrestStreets.eastWest[2] - cloudrestCrossStreetWidth / 2 - park.position.z;
  const vergeWidth = 3;
  const eastEdge = eastStreetEdge - vergeWidth, southEdge = southStreetEdge - vergeWidth;
  for (const [index, [x, z]] of [
    [-80, -31], [-76, -35], [eastEdge - 4, -35], [eastEdge, -31],
    [eastEdge, southEdge - 3], [eastEdge - 3, southEdge], [-77, southEdge], [-80, southEdge - 3],
  ].entries()) {
    if (index === 0) outline.moveTo(x, -z);
    else outline.lineTo(x, -z);
  }
  outline.closePath();
  const lawn=new THREE.InstancedMesh(new THREE.ShapeGeometry(outline).rotateX(-Math.PI/2),grass,1);
  lawn.name='Cloudrest park lawn';
  lawn.position.y=.159;
  lawn.setMatrixAt(0,new THREE.Matrix4());
  lawn.setColorAt(0,new THREE.Color().setRGB(.60,.76,.60));
  lawn.receiveShadow=true;
  park.add(lawn);

  const gravel = new THREE.MeshStandardMaterial({ color: 0xa29d8b, roughness: .98 });
  const pathWidth = 3.4;
  const westEnd = -61;
  sceneryPiece(park, new THREE.PlaneGeometry(eastStreetEdge - westEnd, pathWidth).rotateX(-Math.PI / 2),
    gravel, (eastStreetEdge + westEnd) / 2, .175, 0).name = 'Cloudrest park entry path';
  sceneryPiece(park, new THREE.PlaneGeometry(pathWidth, southStreetEdge - pathWidth / 2).rotateX(-Math.PI / 2),
    gravel, -41, .175, (southStreetEdge + pathWidth / 2) / 2).name = 'Cloudrest park south path';
  addParkBenches(park, gravel);

  addDeciduousTrees(park, [
    [-19, .16, -14, 1.17, .04], [-7, .16, 12, 1.36, -.04], [9, .16, -15, 1.06, .05],
    [18, .16, 13, 1.19, -.06], [-20, .16, 14, .91, .035], [-67, .16, -22, 1.18, .045],
    [-48, .16, -27, .99, -.04], [-64, .16, 33, 1.29, -.03], [-11, .16, 37, 1.13, .05],
  ], 'Cloudrest park tree');
  addConiferTrees(park, [[-59, .16, 16, .71, .9]], 'Cloudrest park conifer');
}

function addParkBenches(park, gravel) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x93623f, roughness: .88 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x414b46, roughness: .62, metalness: .24 });
  const seatSlat = new THREE.BoxGeometry(2.6, .09, .16);
  const backSlat = new THREE.BoxGeometry(2.6, .15, .07);
  const frontLeg = new THREE.BoxGeometry(.13, .48, .13);
  const backLeg = new THREE.BoxGeometry(.13, 1.02, .13);
  const pad = new THREE.PlaneGeometry(3.4, 2.4).rotateX(-Math.PI / 2);
  const sites = [[-54, -2.9, 0], [10, -2.9, 0], [-12, 2.9, Math.PI], [-43.9, 29, Math.PI / 2]];
  for (const [index, [x, z, yaw]] of sites.entries()) {
    const bench = new THREE.Group();
    bench.name = 'Cloudrest park bench ' + (index + 1);
    bench.position.set(x, .175, z);
    bench.rotation.y = yaw;
    sceneryPiece(bench, pad, gravel, 0, 0, 0);
    for (const side of [-1, 1]) {
      sceneryPiece(bench, frontLeg, iron, side * 1.03, .24, .22, true);
      sceneryPiece(bench, backLeg, iron, side * 1.03, .51, -.24, true);
    }
    for (const offset of [-.18, 0, .18]) {
      sceneryPiece(bench, seatSlat, wood, 0, .49, offset, true);
      sceneryPiece(bench, backSlat, wood, 0, .8 + offset, -.26, true);
    }
    park.add(bench);
  }
}

export function makeControlTowerGlass() {
  return new THREE.MeshStandardMaterial({
    color: 0xb5c9d0, metalness: .98, roughness: .075, envMapIntensity: 1.2,
    userData: { controlTowerMirror: true },
  });
}

function addControlCab(group, position) {
  const cab = new THREE.Group();
  cab.name = 'Cloudrest glazed control cab';
  cab.position.copy(position);
  const frame = new THREE.MeshStandardMaterial({ color: 0xb6b9ae, roughness: .75 });
  const shell = new THREE.Mesh(new THREE.BoxGeometry(13, 7, 13), frame);
  shell.castShadow = shell.receiveShadow = true;
  cab.add(shell);

  const glass = makeControlTowerGlass();
  const panes = new THREE.InstancedMesh(new THREE.BoxGeometry(3.84, 5.52, .16), glass, 12);
  panes.name = 'Cloudrest control tower windows';
  const transform = new THREE.Object3D();
  for (let side = 0; side < 4; side++) {
    const yaw = side * Math.PI / 2, facingX = Math.sin(yaw), facingZ = Math.cos(yaw);
    transform.rotation.y = yaw;
    for (let pane = 0; pane < 3; pane++) {
      const along = (pane - 1) * 4.04;
      const index = side * 3 + pane;
      transform.position.set(facingX * 6.55 + facingZ * along, .13, facingZ * 6.55 - facingX * along);
      transform.updateMatrix();
      panes.setMatrixAt(index, transform.matrix);
    }
  }
  cab.add(panes);
  group.add(cab);
}

function addTerminalDoor(group,terminal){
  const {x,y,z}=terminal.position;
  const {height,depth}=terminal.geometry.parameters;
  const frame=new THREE.MeshStandardMaterial({color:0xb6b9ae,roughness:.75});
  const entrance = new THREE.Group();
  entrance.name = 'Cloudrest terminal south entrance';
  entrance.position.set(x,y-height/2,z+depth/2);
  const surround = new THREE.Mesh(new THREE.BoxGeometry(3.14,4.32,.16),frame);
  surround.position.set(0,2.16,.085);
  surround.receiveShadow=true;
  const doorMaterial = new THREE.MeshStandardMaterial({color:0x475c60,roughness:.83});
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.81,3.99,.11),doorMaterial);
  door.name = 'Cloudrest terminal rectangular door';
  door.position.set(0,2.04,.19);
  door.receiveShadow=true;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(.13,.38,.16),frame);
  handle.position.set(.98,1.8,.28);
  entrance.add(surround,door,handle);
  group.add(entrance);
}

function parkPickup(group, [colorName, bodyColor], x, y, z, yaw) {
  const bedColor = new THREE.Color(bodyColor).multiplyScalar(.46);
  const pickup = makeHomePickup({bodyColor, bedColor});
  pickup.name = `Cloudrest parked ${colorName} pickup`;
  pickup.position.set(x, y, z);
  pickup.rotation.y = yaw;
  group.add(pickup);
}

function addBackyardFence(group, house) {
  const fence = new THREE.Group();
  fence.name = 'Cloudrest wooden yard fence';
  fence.position.set(house.x, AIRPORT.elevation + .146, house.z);
  fence.rotation.y = house.rearYardDirection > 0 ? 0 : Math.PI;
  group.add(fence);
  const halfWidth = 21, halfHouse = house.w / 2;
  const depth = house.d / 2 + 50;
  const corners = [[-halfHouse, 0], [-halfWidth, 0], [-halfWidth, depth],
    [halfWidth, depth], [halfWidth, 0], [halfHouse, 0]];
  const postPositions = [], rails = [];
  for (let i = 0; i < corners.length - 1; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[i + 1];
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    const spans = Math.ceil(length / 4.3);
    for (let post = 0; post < spans; post++) {
      postPositions.push([ax + dx * post / spans, az + dz * post / spans]);
    }
    for (const y of [.42, .90, 1.38]) {
      rails.push([(ax + bx) / 2, y, (az + bz) / 2, length, Math.atan2(-dz, dx)]);
    }
  }
  postPositions.push(corners.at(-1));
  const postMaterial = new THREE.MeshStandardMaterial({color:0x765337, roughness:.9});
  const railMaterial = new THREE.MeshStandardMaterial({color:0xa07750, roughness:.82});
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.25, 1.7, .25), postMaterial, postPositions.length);
  posts.name = 'Cloudrest cedar fence posts';
  const fenceRails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .16, .11), railMaterial, rails.length);
  fenceRails.name = 'Cloudrest cedar fence rails';
  const transform = new THREE.Object3D();
  for (const [i, [postX, postZ]] of postPositions.entries()) {
    transform.position.set(postX, .83, postZ);
    transform.updateMatrix();
    posts.setMatrixAt(i, transform.matrix);
  }
  for (const [i, [railX, railY, railZ, length, yaw]] of rails.entries()) {
    transform.position.set(railX, railY, railZ);
    transform.rotation.y = yaw;
    transform.scale.x = length;
    transform.updateMatrix();
    fenceRails.setMatrixAt(i, transform.matrix);
  }
  posts.castShadow = posts.receiveShadow = fenceRails.castShadow = fenceRails.receiveShadow = true;
  fence.add(posts, fenceRails);
}

function addRoadsideDetails(group, houses) {
  const paving = [], uv = [];
  const walks = [], walkUVs = [];
  function drivewayPatch(minX, maxX, minZ, maxZ, y) {
    for (const [x, z] of [[minX, minZ], [minX, maxZ], [maxX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ]]) {
      paving.push(x, y, z);
      uv.push((x - minX) / (maxX - minX), (z - minZ) / 4.5);
    }
  }
  function walkPatch(minX, maxX, startZ, endZ) {
    const minZ = Math.min(startZ, endZ), maxZ = Math.max(startZ, endZ);
    for (const [x, z] of [[minX, minZ], [minX, maxZ], [maxX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ]]) {
      walks.push(x, base + .172, z);
      walkUVs.push(x / 2, z / 2);
    }
  }
  const base = AIRPORT.elevation;
  const pickups = new THREE.Group();
  pickups.name = 'Cloudrest parked pickups';
  group.add(pickups);

  const hedges = [], wornGrass = [];
  for (const [index, house] of houses.entries()) {
    const column = index % 8, row = Math.floor(index / 8);
    const direction = -house.rearYardDirection;
    const streetEdge = house.street - direction * cloudrestCrossStreetWidth / 2;
    const doorZ = houseFront(house);
    const walkHalfWidth = 1.15;
    if (index === fencedHouseIndex) {
      const front = doorZ + direction * fencedWalkDepth;
      const drivewayHalfWidth = 2.6;
      drivewayPatch(house.x - drivewayHalfWidth, house.x + drivewayHalfWidth,
        Math.min(streetEdge, front), Math.max(streetEdge, front), base + .146);
      addBackyardFence(group, house);
      walkPatch(house.x - walkHalfWidth, house.x + walkHalfWidth, doorZ, front);
    } else if (house.flipped || house.garage || (column + row) % 3 !== 2) {
      const driveX=house.garage?.x??house.x;
      const front = house.garage
        ? house.garage.z + direction * house.garage.d / 2
        : doorZ + direction * frontWalkDepth;
      const halfWidth=house.garage ? 2.7 * garageScale : 1.9;
      drivewayPatch(driveX-halfWidth,driveX+halfWidth,Math.min(front,streetEdge),Math.max(front,streetEdge),base+.146);
      if (house.garage) {
        const turnZ = front + direction * (3.8 + extraFrontYardDepth);
        const towardHouse = Math.sign(house.x - driveX);
        const fromX = driveX + towardHouse * (halfWidth - .2);
        const toX = house.x + towardHouse * walkHalfWidth;
        walkPatch(house.x - walkHalfWidth, house.x + walkHalfWidth, doorZ, turnZ - direction * walkHalfWidth);
        walkPatch(Math.min(fromX, toX), Math.max(fromX, toX), turnZ - walkHalfWidth, turnZ + walkHalfWidth);
      } else {
        walkPatch(house.x - walkHalfWidth, house.x + walkHalfWidth, doorZ, front);
      }
      const pickup = drivewayPickups.get(index);
      if (pickup) parkPickup(pickups, pickup, driveX, base+.146, front+direction*8, direction>0?Math.PI:0);
      const edge = (index % 2 ? -1 : 1);
      wornGrass.push([driveX+edge*halfWidth,front+direction*1.7,5.4,6.4,base+.157]);
      if(index%3===0)wornGrass.push([driveX-edge*halfWidth,front+direction*4.8,3.4,5.2,base+.157]);
    } else {
      walkPatch(house.x - walkHalfWidth, house.x + walkHalfWidth, doorZ, streetEdge);
    }
    if ((column * 3 + row) % 7 < 2) {
      const x = house.x + (house.flipped ? -1 : 1) * (house.w / 2 + 1.6);
      for (let i = 0; i < 5; i++) hedges.push([x, house.z + (i - 2) * 2.55, index + i, 0]);
    }
    if ((column + row * 3) % 5 === 1) {
      // Keep the crosswise hedge on the side facing away from the driveway.
      const z = house.z - direction * (house.d / 2 + 2.2);
      for (let i = 0; i < 5; i++) hedges.push([house.x + (i - 2) * 2.45, z, 2 * index + i, Math.PI / 2]);
    }
  }
  const [westStreet, ...otherStreets] = cloudrestStreets.northSouth;
  const eastStreet = otherStreets.at(-1);
  const westWalk = westStreet + 10, eastWalk = eastStreet - 17;
  const northStreetEdge = CLOUDREST_FIELD_Z + cloudrestStreets.eastWest[3] + cloudrestCrossStreetWidth / 2;
  const southStreetEdge = CLOUDREST_FIELD_Z + cloudrestStreets.eastWest[4] - cloudrestCrossStreetWidth / 2;
  const northWalk = northStreetEdge + 10, southWalk = southStreetEdge - 12;
  const halfWalk = publicSidewalkWidth / 2, halfStreet = 5.5;
  const spans = [
    [westStreet + halfStreet, otherStreets[0] - halfStreet],
    [otherStreets[0] + halfStreet, otherStreets[1] - halfStreet],
    [otherStreets[1] + halfStreet, eastStreet - halfStreet],
  ];
  for (const [start, end] of spans) {
    walkPatch(start, end, northWalk - halfWalk, northWalk + halfWalk);
    walkPatch(start, end, southWalk - halfWalk, southWalk + halfWalk);
  }
  for (const x of [westWalk, eastWalk]) {
    walkPatch(x - halfWalk, x + halfWalk, northStreetEdge, northWalk - halfWalk);
    walkPatch(x - halfWalk, x + halfWalk, northWalk + halfWalk, southWalk - halfWalk);
    walkPatch(x - halfWalk, x + halfWalk, southWalk + halfWalk, southStreetEdge);
  }
  // Use blocks outside the moving pickup's route and leave the intersections open.
  parkPickup(pickups, ['black', 0x242629], -640, base+.115, CLOUDREST_FIELD_Z+cloudrestStreets.eastWest[0]+3.65, -Math.PI/2);
  parkPickup(pickups, ['green', 0x395647], -659, base+.115, CLOUDREST_FIELD_Z+cloudrestStreets.eastWest[4]-3.65, Math.PI/2);
  const drivewayGeometry = new THREE.BufferGeometry();
  drivewayGeometry.setAttribute('position', new THREE.Float32BufferAttribute(paving, 3));
  drivewayGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  drivewayGeometry.computeVertexNormals();
  const concreteGrain = grainTexture(247, 2.4, .3);
  // The first row of each repeating panel forms a narrow expansion joint.
  const {data, width} = concreteGrain.image;
  for (let i = 0; i < width * 4; i += 4) data[i] = data[i + 1] = data[i + 2] = 202;
  const concrete = new THREE.MeshStandardMaterial({color:0xbab9b0, map:concreteGrain, roughness:.96});
  const driveways = new THREE.Mesh(drivewayGeometry, concrete);
  driveways.name = 'Cloudrest concrete driveways';
  driveways.receiveShadow = true;
  group.add(driveways);
  const walkGeometry = new THREE.BufferGeometry();
  walkGeometry.setAttribute('position', new THREE.Float32BufferAttribute(walks, 3));
  walkGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(walkUVs, 2));
  walkGeometry.computeVertexNormals();
  const sidewalks = new THREE.Mesh(walkGeometry, concrete);
  sidewalks.name = 'Cloudrest house sidewalks';
  sidewalks.receiveShadow = true;
  group.add(sidewalks);

  const leaves = new THREE.MeshStandardMaterial({ color: 0x596c43, roughness: 1, flatShading: true });
  const hedge = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), leaves, hedges.length);
  hedge.name = 'Cloudrest garden hedges';
  const part = new THREE.Object3D(), tone = new THREE.Color();
  for (const [i, [x, z, seed, yaw]] of hedges.entries()) {
    const variation = Math.sin(2.37 * seed);
    part.position.set(x + variation * .27, base + .71 + variation * .1, z);
    part.scale.set(1.05 + .14 * variation, .91 + .12 * variation, 1.75);
    part.rotation.y = yaw + variation * .3;
    part.updateMatrix();
    hedge.setMatrixAt(i, part.matrix);
    hedge.setColorAt(i, tone.setScalar(.78 + variation * .12));
  }
  group.add(hedge);

  return wornGrass;
}

function addControlTowerParking(group, terminal, roadMaterial) {
  const base = AIRPORT.elevation;
  const scale = Math.sqrt(1.20);
  const width = 43 * scale, depth = 22 * scale;
  const southWall = terminal.position.z + terminal.geometry.parameters.depth / 2;
  const centerX = terminal.position.x - 5.5, centerZ = southWall + depth / 2;
  const lot = new THREE.Group();
  lot.name = 'Cloudrest control tower parking';
  group.add(lot);

  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(width,depth).rotateX(-Math.PI/2),roadMaterial);
  asphalt.name = 'Cloudrest parking lot pavement';
  asphalt.position.set(centerX,base+.141,centerZ);
  mapCloudrestAsphalt(asphalt.geometry,asphalt.position.x,asphalt.position.z);
  asphalt.receiveShadow = true;
  lot.add(asphalt);

  const apron = AIRPORT_APRONS[0];
  const apronEntrance = apron.z - apron.d / 2 + .3;
  const lotExit = centerZ + depth / 2 - .2;
  const accessX = centerX + cloudrestAirportAccess.parkingOffsetX;
  const streetStart = cloudrestStreets.northSouth.at(-1);
  const streetEnd = accessX + cloudrestCrossStreetWidth / 2;
  addPavement(lot, roadMaterial, 'Cloudrest airport cross street extension',
    (streetStart + streetEnd) / 2, cloudrestAirportAccess.crossStreetZ,
    streetEnd - streetStart, cloudrestCrossStreetWidth, base + .118);
  addPavement(lot, roadMaterial, 'Cloudrest parking lot to apron road',
    accessX, (lotExit + apronEntrance) / 2, cloudrestCrossStreetWidth, apronEntrance - lotExit, base + .13);
  const concrete = new THREE.MeshStandardMaterial({ color: 0xa69e8d, roughness: 1 });
  const walkWidth = publicSidewalkWidth, walkY = base + .17;
  const walkWest = terminal.position.x - terminal.geometry.parameters.width / 2;
  const walkVerge = 2;
  const walkEast = streetEnd + walkVerge + walkWidth;
  const apronEdge = apron.z - apron.d / 2;
  const turnZ = southWall + walkWidth;
  sceneryPiece(lot, new THREE.BoxGeometry(walkEast - walkWest, .06, walkWidth), concrete,
    (walkWest + walkEast) / 2, walkY, southWall + walkWidth / 2).name = 'Cloudrest terminal entry landing';
  sceneryPiece(lot, new THREE.BoxGeometry(walkWidth, .06, apronEdge - turnZ), concrete,
    walkEast - walkWidth / 2, walkY, (turnZ + apronEdge) / 2).name = 'Cloudrest terminal sidewalk to apron';

  const stripe = new THREE.MeshStandardMaterial({color:0xe4e0d2,roughness:.92,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const stallDepth = 5.4 * scale, stallWidth = 3.5 * scale;
  const stallFront = turnZ + .3;
  const stallWest = centerX - width / 2 + 1.5, stallZ = stallFront + stallDepth / 2;
  const spaceDividers = new THREE.InstancedMesh(new THREE.PlaneGeometry(.18, stallDepth).rotateX(-Math.PI / 2), stripe, 11);
  spaceDividers.name = 'Cloudrest parking space dividers';
  spaceDividers.receiveShadow = true;
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < spaceDividers.count; i++) {
    spaceDividers.setMatrixAt(i, matrix.makeTranslation(stallWest + i * stallWidth, base + .155, stallZ));
  }
  lot.add(spaceDividers);
  parkPickup(lot, ['gray tower lot', 0x80868a], stallWest + stallWidth / 2, asphalt.position.y, stallZ - .1, 0);
}

function addControlTowerHallway(group, terminal, towerBase, terminalRoof) {
  const { height, width } = terminal.geometry.parameters;
  const { width: towerWidth, depth: towerDepth } = towerBase.geometry.parameters;
  const west = towerBase.position.x + towerWidth / 2;
  const east = terminal.position.x - width / 2;
  const hall = sceneryPiece(group, new THREE.BoxGeometry(east - west, height, towerDepth),
    terminal.material, (east + west) / 2, terminal.position.y, towerBase.position.z, true);
  hall.name = 'Cloudrest control tower hallway';

  const { width: roofWidth, height: roofHeight, depth: roofDepth } = terminalRoof.geometry.parameters;
  const roofEast = terminalRoof.position.x - roofWidth / 2;
  const overhang = roofDepth - terminal.geometry.parameters.depth;
  const roof = sceneryPiece(group, new THREE.BoxGeometry(roofEast - west, roofHeight, towerDepth + overhang),
    terminalRoof.material, (west + roofEast) / 2, terminalRoof.position.y, towerBase.position.z, true);
  roof.name = 'Cloudrest control tower hallway roof';
}

function addPavement(group, material, name, x, z, width, depth, y) {
  const pavement = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), material);
  pavement.name = name;
  pavement.position.set(x, y, z);
  mapCloudrestAsphalt(pavement.geometry, x, z);
  pavement.receiveShadow = true;
  group.add(pavement);
}

function sceneryPiece(group, geometry, material, x, y, z, castShadow = false) {
  const piece = new THREE.Mesh(geometry, material);
  piece.position.set(x, y, z);
  piece.receiveShadow = true;
  piece.castShadow = castShadow;
  group.add(piece);
  return piece;
}

function addAirportIntersectionFixtures(group) {
  const intersectionX = cloudrestStreets.northSouth.at(-1);
  const intersectionZ = cloudrestAirportAccess.crossStreetZ;
  const steel = new THREE.MeshStandardMaterial({ color: 0x89938e, roughness: .6, metalness: .35 });
  const pole = new THREE.CylinderGeometry(.045, .058, 2.75, 8);
  const backplate = new THREE.CircleGeometry(.53, 8, Math.PI / 8);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  context.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = Math.PI / 8 + i * Math.PI / 4;
    context.lineTo(64 + Math.cos(angle) * 63, 64 + Math.sin(angle) * 63);
  }
  context.closePath();
  context.fillStyle = '#b9232b';
  context.fill();
  context.strokeStyle = '#fff9ea';
  context.lineWidth = 5;
  context.stroke();
  context.fillStyle = '#fff9ea';
  context.font = 'bold 36px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('STOP', 64, 65);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const signPaint = new THREE.MeshStandardMaterial({ map, alphaTest: .5, roughness: .68 });
  const signFace = new THREE.PlaneGeometry(1.06, 1.06);
  for (const [x, z, yaw] of [[cloudrestAirportAccess.eastStopOffsetX, -8.5, Math.PI / 2], [-13.5, 8.5, -Math.PI / 2]]) {
    const sign = new THREE.Group();
    sign.name = 'Cloudrest airport intersection stop sign';
    sign.position.set(intersectionX + x, AIRPORT.elevation, intersectionZ + z);
    sign.rotation.y = yaw;
    sceneryPiece(sign, pole, steel, 0, 1.375, 0, true);
    sceneryPiece(sign, backplate, steel, 0, 2.64, -.013, true).rotation.y = Math.PI;
    sceneryPiece(sign, signFace, signPaint, 0, 2.64, .054, true);
    group.add(sign);
  }

  const hydrant = new THREE.Group();
  hydrant.name = 'Cloudrest airport intersection fire hydrant';
  hydrant.position.set(intersectionX + 9.5, AIRPORT.elevation, intersectionZ + 7.5);
  group.add(hydrant);
  const enamel = new THREE.MeshStandardMaterial({ color: 0xc83c2c, roughness: .67, metalness: .18 });
  sceneryPiece(hydrant, new THREE.CylinderGeometry(.21, .28, .11, 12), enamel, 0, .055, 0, true);
  sceneryPiece(hydrant, new THREE.CylinderGeometry(.17, .21, .78, 12), enamel, 0, .46, 0, true);
  sceneryPiece(hydrant, new THREE.CylinderGeometry(.22, .22, .085, 12), enamel, 0, .82, 0, true);
  sceneryPiece(hydrant, new THREE.SphereGeometry(.22, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    enamel, 0, .86, 0, true);
  const outlet = new THREE.CylinderGeometry(.103, .103, .18, 8);
  for (const side of [-1, 1]) {
    sceneryPiece(hydrant, outlet, enamel, side * .215, .53, 0, true).rotation.z = Math.PI / 2;
  }
  sceneryPiece(hydrant, outlet, steel, 0, .54, -.19, true).rotation.x = Math.PI / 2;
  sceneryPiece(hydrant, new THREE.BoxGeometry(.11, .075, .11), steel, 0, 1.083, 0, true);
}

function addMunicipalBlock(group, road, glass) {
  const base = AIRPORT.elevation;
  const civic = new THREE.Group();
  civic.name = 'Cloudrest municipal building';
  const x = -949, z = CLOUDREST_FIELD_Z - 374, width = 57, depth = 32, height = 15;
  civic.position.set(x, base, z);
  group.add(civic);
  const masonry = new THREE.MeshStandardMaterial({ color: 0x9c6a54, map: masonryTexture(8, 16), roughness: .95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xd3c9ad, roughness: .89 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x505a59, roughness: .9 });
  sceneryPiece(civic, new THREE.BoxGeometry(width, height, depth), masonry, 0, height / 2, 0, true);
  sceneryPiece(civic, new THREE.BoxGeometry(width + 1, 1.1, depth + 1), roof, 0, height + .55, 0, true);
  sceneryPiece(civic, new THREE.BoxGeometry(width + .4, .45, depth + .4), trim, 0, 7.35, 0);
  const window = new THREE.BoxGeometry(3.45, 2.7, .18);
  for (const south of [-1, 1]) {
    for (const y of [4.55, 11.05]) {
      for (const offset of [-22, -15, -8, 8, 15, 22]) {
        sceneryPiece(civic, window, glass, offset, y, south * (depth / 2 + .09));
      }
    }
  }
  sceneryPiece(civic, new THREE.BoxGeometry(6.5, 4.5, .22), trim, 0, 2.25, 16.09);
  for (const offset of [-1.37, 1.37]) {
    sceneryPiece(civic, new THREE.BoxGeometry(2.55, 3.9, .13), glass, offset, 2.08, 16.25);
    sceneryPiece(civic, new THREE.BoxGeometry(.62, 4.6, .62), trim, offset * 2.8, 2.3, 19.4, true);
  }
  sceneryPiece(civic, new THREE.BoxGeometry(9.3, .55, 4.8), trim, 0, 4.8, 17.9, true);
  sceneryPiece(civic, new THREE.BoxGeometry(9.6, .28, 5), trim, 0, .14, 18.5);

  const lotDepth = 27, lotZ = municipalLotsFrontZ - lotDepth / 2;
  addPavement(group, road, 'Cloudrest municipal parking lot', x, lotZ, 63, lotDepth, base + .14);
  const entryStart = municipalLotsFrontZ - .25, entryEnd = alpenglowStreetZ - 3;
  addPavement(group, road, 'Cloudrest municipal parking entrance', x, (entryStart + entryEnd) / 2,
    8.5, entryEnd - entryStart, base + .13);
  const paint = new THREE.MeshStandardMaterial({ color: 0xe1decb, roughness: .95 });
  const stripe = new THREE.PlaneGeometry(.16, 5.6).rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const offset of [6, 9.4, 12.8, 16.2, 19.6, 23, 26.4, 29.8]) {
      sceneryPiece(group, stripe, paint, x + side * offset, base + .153, lotZ - 9.7);
    }
  }
  sceneryPiece(group, new THREE.BoxGeometry(3.4, .08, 7), trim, x, base + .14, z + 24.05);

  const tower = new THREE.Group();
  tower.name = 'Cloudrest water tower';
  tower.position.set(-1023, base, CLOUDREST_FIELD_Z - 399);
  group.add(tower);
  const steel = new THREE.MeshStandardMaterial({ color: 0x778b8c, roughness: .56, metalness: .32 });
  const tank = new THREE.MeshStandardMaterial({ color: 0xabc3c4, roughness: .58, metalness: .2 });
  sceneryPiece(tower, new THREE.CylinderGeometry(5.6, 6.2, .3, 18), trim, 0, .15, 0);
  const pumpHouse = new THREE.Group();
  pumpHouse.name = 'Cloudrest pump house';
  pumpHouse.position.x = 10;
  tower.add(pumpHouse);
  sceneryPiece(pumpHouse, new THREE.BoxGeometry(5, .3, 4.6), trim, 0, .15, 0);
  sceneryPiece(pumpHouse, new THREE.BoxGeometry(4.4, 3, 4), masonry, 0, 1.8, 0, true);
  const gable = new THREE.Shape();
  gable.moveTo(-2.42, 0); gable.lineTo(2.42, 0); gable.lineTo(0, 1.08); gable.closePath();
  sceneryPiece(pumpHouse, new THREE.ExtrudeGeometry(gable, { depth: 4.45, bevelEnabled: false }),
    roof, 0, 3.3, -2.225, true);
  sceneryPiece(pumpHouse, new THREE.BoxGeometry(1.7, 2.28, .1), trim, 0, 1.44, 2.03);
  sceneryPiece(pumpHouse, new THREE.BoxGeometry(1.48, 2.13, .085), steel, 0, 1.37, 2.1);
  sceneryPiece(pumpHouse, new THREE.BoxGeometry(.12, .08, .09), roof, .53, 1.35, 2.17);
  sceneryPiece(pumpHouse, new THREE.BoxGeometry(.065, .6, .92), steel, 2.23, 2.25, 0);
  for (const y of [2.1, 2.25, 2.4]) {
    sceneryPiece(pumpHouse, new THREE.BoxGeometry(.08, .055, .75), roof, 2.27, y, 0);
  }
  for (const sideX of [-1, 1]) {
    for (const sideZ of [-1, 1]) {
      sceneryPiece(tower, new THREE.CylinderGeometry(.25, .37, 19, 8), steel, sideX * 3.4, 9.5, sideZ * 3.4, true);
      const brace = sceneryPiece(tower, new THREE.CylinderGeometry(.13, .13, Math.hypot(6.8, 13.8), 6),
        steel, 0, 9, sideZ * 3.4, true);
      brace.rotation.z = sideX * Math.atan2(6.8, 13.8);
    }
  }
  sceneryPiece(tower, new THREE.CylinderGeometry(5.7, 2.9, 2.3, 20), tank, 0, 19.1, 0, true);
  sceneryPiece(tower, new THREE.CylinderGeometry(5.7, 5.7, 5.5, 20), tank, 0, 23, 0, true);
  sceneryPiece(tower, new THREE.CylinderGeometry(.8, 5.9, 1.5, 20), steel, 0, 26.5, 0, true);
  sceneryPiece(tower, new THREE.CylinderGeometry(.21, .32, .28, 12), steel, 0, 27.39, 0);
  const beacon = new THREE.Group();
  beacon.name = 'Cloudrest water tower obstruction light';
  beacon.position.y = 27.7;
  beacon.visible = false;
  tower.add(beacon);
  sceneryPiece(beacon, new THREE.SphereGeometry(.23, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xff3830, toneMapped: false }), 0, 0, 0);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: 0xff281f, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false
  }));
  halo.scale.setScalar(5);
  beacon.add(halo);
  return [{ x, z, w: width + 1, d: depth + 1, top: base + height + 1.1 },
    { x: tower.position.x, z: tower.position.z, w: 12, d: 12, top: base + 27.25 },
    { x: tower.position.x + pumpHouse.position.x, z: tower.position.z, w: 4.84, d: 4.45, top: base + 4.38 }];
}

function addMunicipalVehicleShed(group, road) {
  const base = AIRPORT.elevation;
  const streetZ = alpenglowStreetZ;
  const x = -844, z = streetZ - 59;
  const width = 74, depth = 30, eave = 9, rise = 3.7;
  const shed = new THREE.Group();
  shed.name = 'Cloudrest municipal vehicle shed';
  shed.position.set(x, base, z);
  group.add(shed);

  const ribs = new THREE.DataTexture(
    new Uint8Array([172, 172, 172, 255, 224, 224, 224, 255, 251, 251, 251, 255, 230, 230, 230, 255]), 4, 1);
  ribs.colorSpace = THREE.SRGBColorSpace;
  ribs.wrapS = THREE.RepeatWrapping;
  ribs.repeat.x = 48;
  ribs.minFilter = THREE.LinearMipmapLinearFilter;
  ribs.magFilter = THREE.LinearFilter;
  ribs.generateMipmaps = true;
  ribs.needsUpdate = true;
  const siding = new THREE.MeshStandardMaterial({ color: 0xa0aaa7, map: ribs, roughness: .62, metalness: .32 });
  const roofing = new THREE.MeshStandardMaterial({ color: 0x58676a, roughness: .65, metalness: .41 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x47575a, roughness: .62, metalness: .3 });
  const garageDoor = new THREE.MeshStandardMaterial({ color: 0xb9c7c5, roughness: .58, metalness: .37 });
  const stripePaint = new THREE.MeshStandardMaterial({ color: 0xe7dfc7, roughness: .92 });
  const safetyPaint = new THREE.MeshStandardMaterial({ color: 0xe2ad43, roughness: .76 });
  sceneryPiece(shed, new THREE.BoxGeometry(width, eave, depth), siding, 0, eave/2, 0, true);

  const roofHalfDepth = depth/2 + .7;
  const roofSlope = Math.atan2(rise, roofHalfDepth);
  const roofPanel = new THREE.BoxGeometry(width+1.4, .25, Math.hypot(roofHalfDepth, rise));
  const gable = new THREE.Shape();
  gable.moveTo(-depth/2, 0); gable.lineTo(depth/2, 0); gable.lineTo(0, rise); gable.closePath();
  const gableFace = new THREE.ShapeGeometry(gable);
  for (const side of [-1, 1]) {
    sceneryPiece(shed, roofPanel, roofing, 0, eave+rise/2, side*roofHalfDepth/2, true).rotation.x = side*roofSlope;
    sceneryPiece(shed, gableFace, siding, side*width/2, eave, 0, true).rotation.y = side*Math.PI/2;
  }
  sceneryPiece(shed, new THREE.BoxGeometry(width+1.4, .22, .42), trim, 0, eave+rise+.12, 0, true);

  const doorWidth = 8.2, doorHeight = 7.2, front = depth/2;
  const doorPanel = new THREE.BoxGeometry(doorWidth, doorHeight, .2);
  const panelSeam = new THREE.BoxGeometry(doorWidth, .045, .035);
  for (const offset of [-26, -9, 9, 26]) {
    sceneryPiece(shed, new THREE.BoxGeometry(doorWidth+.45, doorHeight+.3, .23), trim, offset, doorHeight/2+.1, front+.09);
    sceneryPiece(shed, doorPanel, garageDoor, offset, doorHeight/2, front+.23).name = 'Cloudrest truck bay door';
    for (let y = .7; y < doorHeight; y += .6) sceneryPiece(shed, panelSeam, trim, offset, y, front+.34);
    for (const side of [-1, 1]) {
      sceneryPiece(shed, new THREE.CylinderGeometry(.18, .2, 1.42, 10), safetyPaint,
        offset+side*(doorWidth/2+.68), .71, front+.94, true);
    }
  }

  const lotNorth = z+front, lotSouth = municipalLotsFrontZ;
  addPavement(group, road, 'Cloudrest vehicle shed parking lot', x+12, (lotNorth+lotSouth)/2, 102, lotSouth-lotNorth, base+.139);
  const apronEdge = lotSouth, roadEdge = streetZ-3.2;
  const drivewayDepth = roadEdge-apronEdge;
  const throatStart = apronEdge+drivewayDepth*.35, throatEnd = roadEdge-drivewayDepth*.35;
  const driveway = new THREE.Shape();
  driveway.moveTo(-14, -apronEdge);
  for (const [px, pz] of [[14, apronEdge], [10, throatStart], [10, throatEnd], [15, roadEdge],
    [-15, roadEdge], [-10, throatEnd], [-10, throatStart]]) driveway.lineTo(px, -pz);
  driveway.closePath();
  const drivewayGeometry = new THREE.ShapeGeometry(driveway).rotateX(-Math.PI/2);
  mapCloudrestAsphalt(drivewayGeometry, x, 0);
  sceneryPiece(group, drivewayGeometry, road, x, base+.131, 0).name = 'Cloudrest vehicle shed truck driveway';

  const stallStripe = new THREE.PlaneGeometry(8.8, .155).rotateX(-Math.PI/2);
  for (let index = 0; index <= 5; index++) {
    sceneryPiece(group, stallStripe, stripePaint, x+53, base+.158, lotNorth+4+4.5*index);
  }
  return { x, z, w: width+1.4, d: depth+1.4, top: base+eave+rise+.23 };
}

function addCloudlineMarket(group, road, glass) {
  const base = AIRPORT.elevation;
  const intersectionX = cloudrestStreets.northSouth.at(-1);
  const intersectionZ = cloudrestAirportAccess.crossStreetZ;
  const x = intersectionX - 37, z = intersectionZ - 43;
  const width = 26, depth = 20, height = 8.1, roofHeight = .75;
  const market = new THREE.Group();
  market.name = 'Cloudline Market';
  market.position.set(x, base, z);
  group.add(market);

  const brick = new THREE.MeshStandardMaterial({ color: 0xb39174, map: masonryTexture(8, 18), roughness: .94 });
  const awning = new THREE.MeshStandardMaterial({ color: 0x315e50, roughness: .88 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xdcd0ae, roughness: .83 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x555851, roughness: .95 });
  const lights = new THREE.Group();
  lights.name = 'Cloudline Market lights';
  lights.visible = false;
  market.add(lights);
  const litGlass = new THREE.MeshBasicMaterial({ color: 0xffd99b, toneMapped: false });
  sceneryPiece(market, new THREE.BoxGeometry(width, height, depth), brick, 0, height / 2, 0, true);
  sceneryPiece(market, new THREE.BoxGeometry(width + .6, roofHeight, depth + .6), roof, 0, height + roofHeight / 2, 0, true)
    .name = 'Cloudline Market roof';
  for (const [offset, paneWidth, paneHeight, paneY] of [[-7, 7.6, 2.3, 1.95], [0, 3.2, 2.9, 1.48], [7, 7.6, 2.3, 1.95]]) {
    sceneryPiece(market, new THREE.BoxGeometry(paneWidth + .22, paneHeight + .24, .18), trim, offset, paneY, 10.04);
    sceneryPiece(market, new THREE.BoxGeometry(paneWidth, paneHeight, .15), glass, offset, paneY, 10.16);
    sceneryPiece(market, new THREE.BoxGeometry(.12, paneHeight, .08), trim, offset, paneY, 10.27);
    sceneryPiece(lights, new THREE.PlaneGeometry(paneWidth, paneHeight), litGlass, offset, paneY, 10.24)
      .name = offset === 0 ? 'Cloudline Market lit entry doors' : 'Cloudline Market lit window';
  }
  const flood = new THREE.SpotLight(0xffe2b9, 270, 20, THREE.MathUtils.degToRad(48), .86, 2);
  flood.name = 'Cloudline Market entrance floodlight';
  flood.position.set(0, 4.7, 11.15);
  flood.target.position.set(0, .23, 14.4);
  lights.add(flood, flood.target);
  const bracket = new THREE.MeshStandardMaterial({ color: 0x39434a, roughness: .72 });
  sceneryPiece(market, new THREE.BoxGeometry(.24, .18, 1.14), bracket, 0, 4.8, 10.57);
  sceneryPiece(market, new THREE.BoxGeometry(.75, .24, .42), bracket, 0, 4.8, 11.15);
  sceneryPiece(lights, new THREE.PlaneGeometry(.62, .33), litGlass, 0, 4.67, 11.15).rotation.x = Math.PI / 2;
  for (const [side, offset] of [['west', -7], ['east', 7]]) {
    const windowAwning = new THREE.Group();
    windowAwning.name = 'Cloudline Market ' + side + ' window awning';
    windowAwning.position.set(offset, 3.67, depth / 2);
    market.add(windowAwning);
    sceneryPiece(windowAwning, new THREE.BoxGeometry(8.35, .13, 2.22), awning, 0, 0, .98, true).rotation.x = .23;
    sceneryPiece(windowAwning, new THREE.BoxGeometry(8.35, .28, .11), awning, 0, -.31, 2.04, true);
  }
  const sign = document.createElement('canvas');
  sign.width = 768; sign.height = 112;
  const signContext = sign.getContext('2d');
  signContext.fillStyle = '#315e50';
  signContext.fillRect(0, 0, sign.width, sign.height);
  signContext.fillStyle = '#fff3d9';
  signContext.font = 'bold 63px Arial';
  signContext.textAlign = 'center';
  signContext.textBaseline = 'middle';
  signContext.fillText('CLOUDLINE MARKET', sign.width / 2, sign.height / 2);
  const signMap = new THREE.CanvasTexture(sign);
  signMap.colorSpace = THREE.SRGBColorSpace;
  sceneryPiece(market, new THREE.PlaneGeometry(14, 2.04), new THREE.MeshStandardMaterial({ map: signMap, roughness: .9 }),
    0, 6.12, 10.2);

  addPavement(group, road, 'Cloudline Market parking lot', x, intersectionZ - 19, 40, 24, base + .13);
  addPavement(group, road, 'Cloudline Market driveway', x + 12, intersectionZ - 6, 7.5, 3.5, base + .135);
  sceneryPiece(market, new THREE.BoxGeometry(23, .19, 2.8), trim, 0, .12, 11.4);
  const stripe = new THREE.PlaneGeometry(.13, 5.6).rotateX(-Math.PI / 2);
  for (const offset of [-16, -12.8, -9.6, -6.4, 6.4, 9.6, 12.8, 16]) {
    sceneryPiece(market, stripe, trim, offset, .145, 15.3);
  }

  const dumpster = new THREE.Group();
  dumpster.name = 'Cloudline Market closed dumpster';
  dumpster.position.set(-16.2, 0, 8);
  market.add(dumpster);
  const dumpsterSteel = new THREE.MeshStandardMaterial({ color: 0x3d5946, roughness: .75, metalness: .24 });
  const lid = new THREE.MeshStandardMaterial({ color: 0x252c29, roughness: .86 });
  sceneryPiece(dumpster, new THREE.BoxGeometry(2.85, .12, 4.2), trim, 0, .06, 0);
  sceneryPiece(dumpster, new THREE.BoxGeometry(2.05, 1.45, 3.3), dumpsterSteel, 0, .92, 0, true);
  for (const side of [-1, 1]) {
    sceneryPiece(dumpster, new THREE.BoxGeometry(2.2, .16, 1.69), lid, 0, 1.725, side * .855, true)
      .name = 'Closed dumpster lid';
    sceneryPiece(dumpster, new THREE.BoxGeometry(.24, .22, 1.2), dumpsterSteel, side * 1.1, .66, 0, true);
    for (const zOffset of [-1.32, 1.32]) {
      sceneryPiece(dumpster, new THREE.CylinderGeometry(.14, .14, .12, 10), lid, side * .77, .25, zOffset, true).rotation.z = Math.PI / 2;
      sceneryPiece(dumpster, new THREE.BoxGeometry(.07, 1.18, .12), dumpsterSteel, side * 1.05, .94, zOffset);
    }
  }
  return [
    { x, z, w: width + .6, d: depth + .6, top: base + height + roofHeight },
    { x: x + dumpster.position.x, z: z + dumpster.position.z, w: 2.44, d: 3.4, top: base + 1.81 }
  ];
}

function addSolarArray(group, groundHeight) {
  const array = new THREE.Group();
  array.name = 'Cloudrest solar array';
  array.position.set(-957, 0, CLOUDREST_FIELD_Z - 482);
  // Positive Z is south. Turn 22.5 degrees east of south.
  array.rotation.y = Math.PI / 8;
  group.add(array);

  const pixels = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const frame = x < 2 || x > 61 || y < 2 || y > 61;
      const grid = x % 10 === 2 || y % 10 === 2;
      pixels.set(frame ? [156, 171, 177, 255] : grid ? [82, 108, 140, 255] :
        [22 + y % 7, 42 + x % 9, 76 + y % 11, 255], (y * 64 + x) * 4);
    }
  }
  const map = new THREE.DataTexture(pixels, 64, 64);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const cells = new THREE.MeshStandardMaterial({ map, roughness: .37, metalness: .22 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x5b6b71, roughness: .71 });
  const rowCount = 4, panelsPerRow = 18;
  const panelCount = rowCount * panelsPerRow;
  const postOffsets = [-.9, .9];
  const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, .12, 2.4),
    [frame, frame, cells, frame, frame, frame], panelCount);
  const supports = new THREE.InstancedMesh(new THREE.BoxGeometry(.17, 1.65, .2), frame, panelCount * postOffsets.length);
  panels.name = 'Cloudrest tilted solar panels';
  panels.castShadow = panels.receiveShadow = true;
  supports.receiveShadow = true;
  const transform = new THREE.Object3D();
  const world = new THREE.Vector3();
  array.updateMatrix();
  for (let index = 0; index < panels.count; index++) {
    const x = (index % panelsPerRow - (panelsPerRow - 1) / 2) * 4.1;
    const z = (Math.floor(index / panelsPerRow) - (rowCount - 1) / 2) * 11;
    world.set(x, 0, z).applyMatrix4(array.matrix);
    const y = groundHeight(world.x, world.z);
    transform.rotation.x = THREE.MathUtils.degToRad(48);
    transform.position.set(x, y + 1.65, z);
    transform.updateMatrix();
    panels.setMatrixAt(index, transform.matrix);
    transform.rotation.x = 0;
    for (const [post, offset] of postOffsets.entries()) {
      transform.position.set(x + offset, y + .825, z);
      transform.updateMatrix();
      supports.setMatrixAt(index * postOffsets.length + post, transform.matrix);
    }
  }
  array.add(supports, panels);
}

function addStreetLights(group, church) {
  const churchStreet = CLOUDREST_FIELD_Z + cloudrestStreets.eastWest.at(-1);
  const parkCorner = CLOUDREST_FIELD_Z + cloudrestStreets.eastWest[2];
  const sites = [
    [church.position.x - 12, churchStreet + 7.4, Math.PI, 'west church'],
    [church.position.x + 12, churchStreet + 7.4, Math.PI, 'east church'],
    [cloudrestStreets.northSouth[2] - 8, parkCorner - 7.4, Math.PI / 2, 'park corner'],
  ];
  const metal = new THREE.MeshStandardMaterial({ color: 0x424c49, metalness: .38, roughness: .62 });
  const lens = new THREE.MeshStandardMaterial({ color: 0xf0dfb1, emissive: 0xffcd87, emissiveIntensity: .34 });
  const pole = new THREE.CylinderGeometry(.14, .24, 7.5, 8);
  const arm = new THREE.BoxGeometry(.16, .16, 2.2);
  const housing = new THREE.BoxGeometry(.65, .24, 1.03);
  const diffuser = new THREE.BoxGeometry(.54, .06, .86);
  for (const [x, z, yaw, name] of sites) {
    const lamp = new THREE.Group();
    lamp.name = 'Cloudrest ' + name + ' street light';
    lamp.position.set(x, AIRPORT.elevation, z);
    lamp.rotation.y = yaw;
    sceneryPiece(lamp, pole, metal, 0, 3.75, 0, true);
    sceneryPiece(lamp, arm, metal, 0, 7.43, 1.08);
    sceneryPiece(lamp, housing, metal, 0, 7.41, 2.04);
    sceneryPiece(lamp, diffuser, lens, 0, 7.28, 2.04);
    const bulb = new THREE.SpotLight(0xffd39b, 70, 22, Math.PI / 3, .65);
    bulb.position.set(0, 7.19, 2.04);
    bulb.target.position.set(0, 0, 3.2);
    lamp.add(bulb, bulb.target);
    group.add(lamp);
  }
}

function addTerminalWindows(group, terminal, glassMaterial) {
  const {x,y,z} = terminal.position;
  const halfDepth = terminal.geometry.parameters.depth/2;
  const trim = new THREE.MeshStandardMaterial({color:0xd1c4aa,roughness:.88});
  const frames = new THREE.InstancedMesh(new THREE.BoxGeometry(3.36,2.16,.15),trim,4);
  const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(3.1,1.90,.10),glassMaterial,4);
  windows.name = 'Cloudrest terminal north and south windows';
  const matrix = new THREE.Matrix4();
  let index=0;
  for(const side of [-1,1]){
    for(const offset of [-8.1,8.1]){
      frames.setMatrixAt(index,matrix.makeTranslation(x+offset,y+.64,z+side*(halfDepth+.045)));
      windows.setMatrixAt(index,matrix.makeTranslation(x+offset,y+.64,z+side*(halfDepth+.145)));
      index++;
    }
  }
  group.add(frames,windows);
}

function addBuildingWear(group, houses, church, controlCab, hangars, wornGrass) {
  const size = 64, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = Math.abs((x + .5) / size * 2 - 1), v = Math.abs((y + .5) / size * 2 - 1);
      const edge = Math.max(u,v), mottling = .77 + .23 * Math.sin(x * .43 + y * .30) * Math.cos(y * .51 - x * .17);
      const opacity = (1 - THREE.MathUtils.smoothstep(edge, .60, .98)) * mottling;
      pixels.set([100,79,57,Math.round(66 * opacity)],(y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(pixels,size,size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  const ground = AIRPORT.elevation;
  const footprints = houses.map(({x,z,w,d})=>[x,z,w,d,ground+.149]);
  footprints.push([church.position.x,church.position.z,30,45,ground+.177],
    [controlCab.x,controlCab.z,9,9,ground+.115],[controlCab.x+28,controlCab.z,36,25,ground+.115]);
  for(const {x,z} of hangars)footprints.push([x,z,48,52,ground+.201]);
  const geometry = new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const material = new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false});
  const patches=footprints.map(([x,z,w,d,y])=>[x,z,w+8,d+8,y]).concat(wornGrass);
  const wear = new THREE.InstancedMesh(geometry,material,patches.length);
  wear.name = 'Cloudrest baked dirt and foundation wear';
  const transform = new THREE.Object3D();
  for(const [index,[x,z,w,d,y]] of patches.entries()){
    transform.position.set(x,y,z);
    transform.scale.set(w,1,d);
    transform.updateMatrix();
    wear.setMatrixAt(index,transform.matrix);
  }
  wear.renderOrder=-1;
  group.add(wear);
}

function addRoofBatches(group, houses, plaster, tile) {
  const chimneyStone = new THREE.MeshStandardMaterial({ color: 0xb1a089, roughness: .93 });
  const chimneys = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 2.5, 1.7), chimneyStone, houses.length);
  chimneys.name = 'Cloudrest roof chimneys';
  chimneys.castShadow = chimneys.receiveShadow = true;
  group.add(chimneys);
  let chimneyIndex = 0;
  const styles = [
    { name: 'Gable', ridge: 0, inset: 0 },
    { name: 'Hipped', ridge: 0, inset: .21 },
    { name: 'Saltbox', ridge: .19, inset: 0 },
  ];
  const palette = [0x995b43, 0xb77a55, 0x704c40, 0xa86a52, 0x6b6661].map(color => new THREE.Color(color));
  const transform = new THREE.Object3D();
  for (const [styleIndex, { name, ridge, inset }] of styles.entries()) {
    const batch = houses.filter((_, index) => (index * 7 + Math.floor(index / 8)) % styles.length === styleIndex);
    const roofs = new THREE.InstancedMesh(roofGeometry(ridge, inset), tile, batch.length);
    roofs.name = `Cloudrest ${name.toLowerCase()} roofs`;
    roofs.castShadow = roofs.receiveShadow = true;
    const gables = inset === 0 ? new THREE.InstancedMesh(roofGeometry(ridge, 0, true), plaster, batch.length) : null;
    if (gables) {
      gables.name = `Cloudrest ${name.toLowerCase()} end walls`;
      gables.castShadow = gables.receiveShadow = true;
      group.add(gables);
    }
    for (const [index, { x, z, w, d, h, wallColor, flipped }] of batch.entries()) {
      const eaveHeight = AIRPORT.elevation + h;
      transform.rotation.y = flipped ? Math.PI : 0;
      transform.position.set(x, eaveHeight - .02, z);
      transform.scale.set(w + 1.6, h * .55, d + 1.6);
      transform.updateMatrix();
      roofs.setMatrixAt(index, transform.matrix);
      roofs.setColorAt(index, palette[(index * 3 + styleIndex) % palette.length]);
      if (gables) {
        transform.position.y = eaveHeight - .05;
        transform.scale.set(w, h * .52, d);
        transform.updateMatrix();
        gables.setMatrixAt(index, transform.matrix);
        gables.setColorAt(index, wallColor);
      }
      const chimneyOffset = w * .2;
      const chimneyRoofX = chimneyOffset / (w + 1.6);
      const roofFraction = chimneyRoofX >= ridge
        ? (.5 - chimneyRoofX) / (.5 - ridge)
        : (chimneyRoofX + .5) / (ridge + .5);
      transform.position.set(x + (flipped ? -chimneyOffset : chimneyOffset), eaveHeight + h * .55 * roofFraction + .64, z);
      transform.scale.setScalar(1);
      transform.updateMatrix();
      chimneys.setMatrixAt(chimneyIndex++, transform.matrix);
    }
    group.add(roofs);
  }
}

function addHouseGarages(group,houses,plaster,tile) {
  const homes=houses.filter(house=>house.garage);
  const unitBox=new THREE.BoxGeometry(1,1,1);
  const walls=new THREE.InstancedMesh(unitBox,plaster,homes.length);
  const roofs=new THREE.InstancedMesh(roofGeometry(0,.16),tile,homes.length);
  const trimMaterial=new THREE.MeshStandardMaterial({color:0xb9afa0,roughness:.84});
  const frames=new THREE.InstancedMesh(unitBox,trimMaterial,homes.length);
  const size=64,pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++){
    const tone=y%10===0 ? 150 : 221;
    for(let x=0;x<size;x++)pixels.set([tone,tone,tone,255],(y*size+x)*4);
  }
  const map=new THREE.DataTexture(pixels,size,size);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  const doorMaterial=new THREE.MeshStandardMaterial({color:0x647679,map,roughness:.86});
  const doors=new THREE.InstancedMesh(unitBox,doorMaterial,homes.length);
  walls.name='Cloudrest attached garages';
  doors.name='Cloudrest garage doors';
  walls.castShadow=walls.receiveShadow=true;
  roofs.castShadow=roofs.receiveShadow=true;
  const transform=new THREE.Object3D(),base=AIRPORT.elevation,roofTint=new THREE.Color(0x996951);
  for(const [index,{wallColor,garage:{x,z,w,d,height,rise,direction}}] of homes.entries()){
    transform.position.set(x,base+height/2,z);
    transform.scale.set(w,height,d);transform.updateMatrix();
    walls.setMatrixAt(index,transform.matrix);walls.setColorAt(index,wallColor);
    transform.position.set(x,base+height,z);
    transform.scale.set(w + .8 * garageScale, rise, d + .8 * garageScale);transform.updateMatrix();
    roofs.setMatrixAt(index,transform.matrix);roofs.setColorAt(index,roofTint);
    const front=z+direction*d/2;
    transform.position.set(x, base + 1.92 * garageScale, front + direction * .065 * garageScale);
    transform.scale.set(5.38, 3.74, .17).multiplyScalar(garageScale);transform.updateMatrix();
    frames.setMatrixAt(index,transform.matrix);
    transform.position.z = front + direction * .174 * garageScale;
    transform.scale.set(5.03, 3.4, .09).multiplyScalar(garageScale);transform.updateMatrix();
    doors.setMatrixAt(index,transform.matrix);
  }
  group.add(walls,roofs,frames,doors);
}

function addChurchDetails(group, church) {
  const details = new THREE.Group();
  details.name = 'Cloudrest church exterior details';
  details.position.copy(church.position);
  details.rotation.copy(church.rotation);
  group.add(details);
  const edging = new THREE.MeshStandardMaterial({ color: 0x958b76, roughness: .95 });
  const limestone = new THREE.MeshStandardMaterial({ color: 0xc8c0a8, roughness: .92 });
  const timber = new THREE.MeshStandardMaterial({ color: 0x664735, roughness: .88 });

  function add(geometry, material, x, y, z, parent = details) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  const slate = new THREE.MeshStandardMaterial({ color: 0x637f88, map: masonryTexture(15, 10), roughness: .92 });
  const naveRoof = add(roofGeometry(0, .16), slate, 0, 14.98, 0);
  naveRoof.name = 'Cloudrest church nave roof';
  naveRoof.scale.set(32, 9, 46.8);
  naveRoof.castShadow = true;
  add(new THREE.BoxGeometry(.55, .38, 32.4), edging, 0, 23.96, 0);
  const stepCenter = 23.9, stepDepth = 3.3;
  add(new THREE.BoxGeometry(7, .26, stepDepth), limestone, 0, .26, stepCenter);
  const streetEdge = CLOUDREST_FIELD_Z + cloudrestStreets.eastWest.at(-1) + cloudrestCrossStreetWidth / 2;
  const walkStart = stepCenter + stepDepth / 2;
  const walkEnd = church.position.z - streetEdge;
  const walkSurface = new THREE.MeshStandardMaterial({color:0xbab8ae, roughness:.96});
  const walk = add(new THREE.PlaneGeometry(3.8, walkEnd - walkStart).rotateX(-Math.PI / 2),
    walkSurface, 0, .158, (walkStart + walkEnd) / 2);
  walk.name = 'Cloudrest church entrance walk';
  add(new THREE.BoxGeometry(5.8, .29, 2.2), limestone, 0, .51, 23.5);
  const arch = new THREE.Shape();
  arch.moveTo(-3.15, 0);
  arch.lineTo(3.15, 0);
  arch.lineTo(3.15, 4.95);
  arch.absarc(0, 4.95, 3.15, 0, Math.PI);
  arch.lineTo(-3.15, 0);
  const portal = new THREE.ShapeGeometry(arch);
  add(portal, limestone, 0, .64, 22.54).name='Cloudrest church entrance stone arch';
  const door = add(portal, timber, 0, .65, 22.63);
  door.name='Cloudrest church front double door';
  door.scale.set(.80, .89, 1);
  add(new THREE.BoxGeometry(.14, 6.6, .12), edging, 0, 3.96, 22.71);
  const insetWood = new THREE.MeshStandardMaterial({color:0x443127,roughness:.87});
  const hardware = new THREE.MeshStandardMaterial({color:0x9d8050,roughness:.55});
  for(const sign of [-1,1]){
    add(new THREE.BoxGeometry(1.84,3.22,.11),insetWood,sign*1.3,2.78,22.72);
    add(new THREE.BoxGeometry(.11,.59,.20),hardware,sign*.45,2.85,22.82);
  }
  const towerEntrance = new THREE.Group();
  towerEntrance.name = 'Cloudrest church tower entrance';
  towerEntrance.position.z = -32.06;
  towerEntrance.rotation.y = Math.PI;
  details.add(towerEntrance);
  const towerArch = add(portal, limestone, 0, .35, 0, towerEntrance);
  towerArch.scale.set(.74, .78, 1);
  const towerDoor = add(portal, timber, 0, .36, .085, towerEntrance);
  towerDoor.name = 'Cloudrest church tower door';
  towerDoor.scale.set(.58, .69, 1);
  add(new THREE.BoxGeometry(4.9,.23,1.65),limestone,0,.25,.61,towerEntrance);
  add(new THREE.BoxGeometry(2.65,2.82,.12),insetWood,0,2.17,.11,towerEntrance);
  add(new THREE.BoxGeometry(.12,.54,.18),hardware,1.14,2.64,.23,towerEntrance);
}

export function makeDetailedConiferCrown() {
  const positions = [], colors = [], indices = [];
  const tips = 12;
  function vertex(x, y, z, shade) {
    positions.push(x, y, z);
    colors.push(shade * .91, shade, shade * .88);
    return positions.length / 3 - 1;
  }
  const tiers = [[7.5, 14, 5.6], [11.7, 18.7, 4.9], [16.3, 23, 3.8], [20.7, 26.8, 2.65], [24.2, 30, 1.4]];
  for (const [tier, [height, peak, radius]] of tiers.entries()) {
    const offset = .15 * tier;
    const underside = vertex(offset, height + 1.5, -.14, .38);
    const leader = vertex(offset, peak, -.24, .96);
    const ring = [];
    for (let i = 0; i < tips; i++) {
      const angle = (i + tier * .67) * Math.PI * 2 / tips;
      const tip = i % 2 === 0;
      const reach = radius * (tip ? 1 : .53) * (1 + .14 * Math.sin(i * 1.9 + tier));
      const branchHeight = height + (tip ? Math.sin(i + tier) * .66 : 1.35);
      ring.push(vertex(offset + Math.cos(angle) * reach, branchHeight, -.16 + Math.sin(angle) * reach,
        tip ? .72 + .13 * Math.cos(i + tier) : .55));
    }
    for (let i = 0; i < tips; i++) {
      const next = (i + 1) % tips;
      indices.push(ring[i], leader, ring[next], underside, ring[i], ring[next]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addConiferTrees(group, sites, name) {
  const foliage = new THREE.MeshStandardMaterial({ color: 0x526647, vertexColors: true, roughness: .98 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x665544, roughness: 1 });
  const crowns = new THREE.InstancedMesh(makeDetailedConiferCrown(), foliage, sites.length);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.15, .61, 27, 6), bark, sites.length);
  crowns.name = name + ' crowns';
  trunks.name = name + ' trunks';
  crowns.castShadow = crowns.receiveShadow = true;
  trunks.castShadow = trunks.receiveShadow = true;
  const transform = new THREE.Object3D();
  for (const [index, [x, ground, z, scale, yaw]] of sites.entries()) {
    transform.rotation.y = yaw;
    transform.scale.setScalar(scale);
    transform.position.set(x, ground, z);
    transform.updateMatrix();
    crowns.setMatrixAt(index, transform.matrix);
    transform.position.y += 13.5 * scale;
    transform.updateMatrix();
    trunks.setMatrixAt(index, transform.matrix);
  }
  group.add(trunks, crowns);
}

function addChurchSwingSet(group, church, groundHeight) {
  const swings = new THREE.Group();
  swings.name = 'Cloudrest church swing set';
  const x = church.position.x - 44, z = church.position.z + 27;
  swings.position.set(x, groundHeight(x, z) + .12, z);
  group.add(swings);

  const steel = new THREE.MeshStandardMaterial({ color: 0x315c7c, metalness: .28, roughness: .59 });
  const chain = new THREE.MeshStandardMaterial({ color: 0x696e70, metalness: .52, roughness: .46 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x333538, roughness: .89 });
  const chips = new THREE.MeshStandardMaterial({ color: 0xb99768, map: grainTexture(234, 12, 1.8), roughness: 1 });
  sceneryPiece(swings, new THREE.PlaneGeometry(9.2, 7.2).rotateX(-Math.PI / 2), chips, 0, 0, 0);

  const height = 3.1, legSpread = 1.35;
  const leg = new THREE.CylinderGeometry(.085, .105, Math.hypot(height, legSpread), 8);
  for (const side of [-1, 1]) {
    for (const foot of [-1, 1]) {
      sceneryPiece(swings, leg, steel, side * 2.75, height / 2, foot * legSpread / 2, true)
        .rotation.x = -foot * Math.atan2(legSpread, height);
    }
  }
  sceneryPiece(swings, new THREE.CylinderGeometry(.11, .11, 5.8, 10), steel, 0, height, 0, true).rotation.z = Math.PI / 2;
  const hanger = new THREE.CylinderGeometry(.025, .025, 2.43, 6);
  const seat = new THREE.BoxGeometry(.78, .09, .34);
  for (const seatX of [-1.16, 1.16]) {
    for (const offset of [-.35, .35]) {
      sceneryPiece(swings, hanger, chain, seatX + offset, 1.86, 0, true);
    }
    sceneryPiece(swings, seat, rubber, seatX, .65, 0, true).name = 'Cloudrest swing seat';
  }
}

function addApproachConifers(group, groundHeight, random) {
  // Four irregular stands flank the runway ends, outside the runway and taxiway strips.
  const stands = [
    [-215, -492, [[-36,-44],[-24,-17],[-9,7],[7,-16],[16,18],[36,-2]]],
    [145, -431, [[-12,-21],[15,-43],[26,-13],[5,5],[22,23],[52,5],[47,34]]],
    [-219, 637, [[-22,-48],[1,-37],[-21,-13],[-6,14],[22,-22],[27,8],[2,41]]],
    [149, 577, [[-16,-43],[13,-38],[6,-10],[29,-16],[-13,27],[18,26],[45,45]]],
  ];
  const sites = stands.flatMap(([east, north, offsets]) =>
    offsets.map(([x, z]) => [-300 + east + x, CLOUDREST_FIELD_Z + north + z]))
    .filter(([x,z])=>!withinRunway(AIRPORT,x,z,-20)&&!withinRunway(CLOUDREST_CROSS_RUNWAY,x,z,-20)&&!cloudrestTaxiwayAt(x,z,12));
  const foliage = new THREE.MeshStandardMaterial({ color: 0x526647, vertexColors: true, roughness: .98 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x665544, roughness: 1 });
  const crowns = new THREE.InstancedMesh(makeDetailedConiferCrown(), foliage, sites.length);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.15, .61, 27, 6), bark, sites.length);
  crowns.name = 'Cloudrest approach conifer crowns';
  trunks.name = 'Cloudrest approach conifer trunks';
  const transform = new THREE.Object3D(), tint = new THREE.Color();
  for (const [index, [x, z]] of sites.entries()) {
    const height = .57 + random() * .48, spread = .72 + random() * .53, y = groundHeight(x, z);
    transform.rotation.y = random() * Math.PI * 2;
    transform.position.set(x, y - .06, z);
    transform.scale.set(spread, height, spread * (.86 + random() * .24));
    transform.updateMatrix();
    crowns.setMatrixAt(index, transform.matrix);
    const shade = .65 + random() * .35;
    crowns.setColorAt(index, tint.setRGB(shade * (.83 + random() * .18), shade, shade * (.87 + random() * .25)));
    transform.position.y += height * 13.5;
    transform.scale.set(spread, height, spread);
    transform.updateMatrix();
    trunks.setMatrixAt(index, transform.matrix);
  }
  group.add(trunks, crowns);
}

export function makeCloudrestHouseMaterials() {
  const plaster = new THREE.MeshStandardMaterial({ map: grainTexture(246, 3.5, .64), roughness: .94 });
  const tile = new THREE.MeshStandardMaterial({ map: masonryTexture(12, 9), roughness: .88, side: THREE.DoubleSide });
  return {plaster, tile};
}

export function createCloudrestHouseRoofs(houses, {plaster, tile}) {
  const roofs = new THREE.Group();
  roofs.name = 'Cloudrest house roofs';
  addRoofBatches(roofs, houses, plaster, tile);
  return roofs;
}

export function createCloudrestValleyPlus(houses, church, controlCabPosition, terminal, groundHeight, random, grass, glass, road, hangars,
  towerBase, terminalRoof, {plaster, tile}) {
  const group = new THREE.Group();
  group.name = 'Cloudrest Valley Plus';
  addHouseLots(group, houses, plaster, grass, glass);
  addYardTrees(group, houses, groundHeight);
  addCloudrestPark(group,grass);
  addControlCab(group, controlCabPosition);
  const wornGrass=addRoadsideDetails(group,houses);
  addControlTowerParking(group, terminal, road);
  addControlTowerHallway(group, terminal, towerBase, terminalRoof);
  addTerminalDoor(group,terminal);
  addTerminalWindows(group,terminal,glass);
  addBuildingWear(group,houses,church,controlCabPosition,hangars,wornGrass);
  addHouseGarages(group,houses,plaster,tile);
  addChurchDetails(group, church);
  addChurchSwingSet(group, church, groundHeight);
  group.userData.municipalObstacles = [
    ...addMunicipalBlock(group, road, glass),
    addMunicipalVehicleShed(group, road),
    ...addCloudlineMarket(group, road, glass)
  ];
  addSolarArray(group, groundHeight);
  addStreetLights(group, church);
  addAirportIntersectionFixtures(group);
  addApproachConifers(group, groundHeight, random);
  return group;
}
