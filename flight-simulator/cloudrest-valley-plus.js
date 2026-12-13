import * as THREE from './vendor/three.module.js';
import { AIRPORT } from './flight.js';
import { makeHomePickup } from './delivery-trucks.js';

export const cloudrestStreets = {
  northSouth: [-1060, -895, -730, -565],
  eastWest: [-310, -90, 130, 350, 570],
};
const drivewayStreets = [-310, -90, 130, 350, 350];
const fencedHouseIndex = 9; // Middle house in the west block off the second cross street.
const additionalGarageLots = new Set([2, 13, 18, 27, 38]);
const drivewayPickups = new Map([
  [2, ['white', 0xedece5]],
  [13, ['silver', 0xb3bac0]],
  [38, ['blue', 0x294e83]],
]);
export const cloudrestAsphaltTileSize = 128;
export const cloudrestCrossStreetWidth = 10;

export function mapCloudrestAsphalt(geometry,x,z) {
  const {position,normal,uv}=geometry.attributes;
  for(let i=0;i<uv.count;i++){
    if(normal.getY(i)>.99)uv.setXY(i,(position.getX(i)+x)/cloudrestAsphaltTileSize,-(position.getZ(i)+z)/cloudrestAsphaltTileSize);
  }
}

export function layoutCloudrestHouses(houses) {
  // Three, three, and two lots across the blocks. The southern row leaves room for the church.
  const columns = [-1030, -984, -929, -866, -819, -763, -686, -618];
  const rows = [-215, -6, 184, 294, 470];
  return houses.map((house, index) => {
    const row = Math.floor(index / columns.length), column = index % columns.length;
    const xOffset = house.x - (-1025 + column * 58);
    const zOffset = house.z - (AIRPORT.z - 225 + row * 180);
    const driveDirection=Math.sign(drivewayStreets[row]-rows[row]);
    const x=columns[column]+xOffset*.65;
    // Bring the street-facing walls into a more even row while keeping some variation.
    const z=AIRPORT.z+rows[row]+zOffset*.32+driveDirection*(23-house.d)*.35;
    const garage = (column*2+row)%5===0 || additionalGarageLots.has(index) ? {
      x:x-house.w/2-3.3,z:z+driveDirection*(house.d/2-3.7),w:7,d:8.2,
      height:4.35,rise:1.45,top:AIRPORT.elevation+5.8,direction:driveDirection,
    } : null;
    return {
      ...house,
      x,z,garage,
      yardTreeSide: (column + row) % 2 === 0 ? ((Math.floor(column / 2) + row) % 2 === 0 ? -1 : 1) : 0,
      rearYardDirection: Math.sign(rows[row] - drivewayStreets[row]),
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
  for (const [index, { x, z, w, d, h }] of houses.entries()) {
    const faces = [
      { yaw: Math.PI, setback: d / 2, span: w, offsets: [-.24, 0, .24] },
      { yaw: Math.PI / 2, setback: w / 2, span: d, offsets: [-.19, .19] },
      { yaw: 0, setback: d / 2, span: w, offsets: [index % 2 ? .19 : -.19] },
      { yaw: -Math.PI / 2, setback: w / 2, span: d, offsets: [index % 2 ? -.12 : .12] },
    ];
    const height = THREE.MathUtils.clamp(h * .22, 1.8, 2.75);
    for (const { yaw, setback, span, offsets } of faces) {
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
}

function addYardTrees(group, houses, groundHeight) {
  const sites=houses.filter(house=>house.yardTreeSide).map(({x,z,w,d,yardTreeSide,rearYardDirection},index)=>{
    const variation=Math.sin(index*2.19);
    const treeX=x+yardTreeSide*w*(.27+variation*.045);
    const treeZ=z+rearYardDirection*(d/2+8.8+variation*.5);
    return [treeX,Math.max(AIRPORT.elevation+.14,groundHeight(treeX,treeZ)),treeZ,1+variation*.2,yardTreeSide*.045];
  });
  addDeciduousTrees(group,sites,'Cloudrest yard tree');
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
    transform.position.set(treeX, ground + scale * 2.4, treeZ);
    transform.rotation.set(0, 0, lean);
    transform.scale.set(scale, scale * 4.8, scale);
    transform.updateMatrix();
    trunks.setMatrixAt(index, transform.matrix);
    for (let lobe = 0; lobe < 3; lobe++) {
      const heading = index * 1.7 + lobe * Math.PI * 2 / 3;
      const reach = lobe === 0 ? .53 : 1.44;
      transform.position.set(treeX + Math.cos(heading) * scale * reach, ground + scale * (lobe === 0 ? 6.1 : 4.9),
        treeZ + Math.sin(heading) * scale * reach);
      transform.rotation.set(0, heading, 0);
      transform.scale.set(scale * (lobe === 0 ? 2.45 : 2.05), scale * (lobe === 0 ? 2.7 : 1.95), scale * 2.05);
      transform.updateMatrix();
      const crownIndex = index * 3 + lobe;
      crowns.setMatrixAt(crownIndex, transform.matrix);
      crowns.setColorAt(crownIndex, colors[(index + (lobe === 0 ? 0 : 1)) % colors.length]);
    }
  }
  group.add(trunks, crowns);
}

function addCloudrestPark(group, grass) {
  const park=new THREE.Group();
  park.name='Cloudrest park';
  park.position.set(-769,AIRPORT.elevation,AIRPORT.z+68);
  group.add(park);
  const outline=new THREE.Shape();
  for(const [index,[x,z]] of [[-29,-17],[-24,-26],[22,-26],[29,-19],[29,19],[23,26],[-22,26],[-29,19]].entries()){
    if(index===0)outline.moveTo(x,z);
    else outline.lineTo(x,z);
  }
  outline.closePath();
  const lawn=new THREE.InstancedMesh(new THREE.ShapeGeometry(outline).rotateX(-Math.PI/2),grass,1);
  lawn.name='Cloudrest park lawn';
  lawn.position.y=.159;
  lawn.setMatrixAt(0,new THREE.Matrix4());
  lawn.setColorAt(0,new THREE.Color().setRGB(.60,.76,.60));
  lawn.receiveShadow=true;
  park.add(lawn);
  const pathMaterial=new THREE.MeshStandardMaterial({color:0x878985,roughness:1});
  const path=new THREE.Mesh(new THREE.PlaneGeometry(26,2.65).rotateX(-Math.PI/2),pathMaterial);
  path.name='Cloudrest park entry path';
  path.position.set(20.5,.175,0);
  path.receiveShadow=true;
  park.add(path);
  addDeciduousTrees(park,[[-19,.16,-14,1.17,.04],[-7,.16,12,1.36,-.04],
    [9,.16,-15,1.06,.05],[18,.16,13,1.19,-.06],[-20,.16,14,.91,.035]],'Cloudrest park tree');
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

function addDrivewayFence(group, x, front, depth, gateWidth) {
  const fence = new THREE.Group();
  fence.name = 'Cloudrest wooden yard fence';
  fence.position.set(x, AIRPORT.elevation + .146, front);
  group.add(fence);
  const halfWidth = 21, halfGate = gateWidth / 2;
  const corners = [[-halfGate, 0], [-halfWidth, 0], [-halfWidth, depth],
    [halfWidth, depth], [halfWidth, 0], [halfGate, 0]];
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
  postPositions.push([halfGate, 0]);
  const postMaterial = new THREE.MeshStandardMaterial({color:0x765337, roughness:.9});
  const railMaterial = new THREE.MeshStandardMaterial({color:0xa07750, roughness:.82});
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.25, 1.7, .25), postMaterial, postPositions.length);
  posts.name = 'Cloudrest cedar fence posts';
  const railGeometry = new THREE.BoxGeometry(1, .16, .11);
  const fenceRails = new THREE.InstancedMesh(railGeometry, railMaterial, rails.length);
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

  const gate = new THREE.Group();
  gate.name = 'Cloudrest wooden driveway gate';
  fence.add(gate);
  const leafWidth = halfGate - .22;
  const gateBeams = new THREE.InstancedMesh(railGeometry, postMaterial, 8);
  gateBeams.castShadow = gateBeams.receiveShadow = true;
  let beam = 0;
  for (const side of [-1, 1]) {
    const centerX = side * (halfGate / 2 - .03);
    for (const y of [.36, .84, 1.32]) {
      transform.position.set(centerX, y, 0);
      transform.rotation.set(0, 0, 0);
      transform.scale.set(leafWidth, 1, 1);
      transform.updateMatrix();
      gateBeams.setMatrixAt(beam++, transform.matrix);
    }
    transform.position.set(centerX, .84, .05);
    transform.rotation.z = side * Math.atan2(.96, leafWidth);
    transform.scale.x = Math.hypot(leafWidth, .96);
    transform.updateMatrix();
    gateBeams.setMatrixAt(beam++, transform.matrix);
  }
  gate.add(gateBeams);
}

function addRoadsideDetails(group, houses) {
  const paving = [], uv = [];
  function drivewayPatch(minX, maxX, minZ, maxZ, y) {
    for (const [x, z] of [[minX, minZ], [minX, maxZ], [maxX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ]]) {
      paving.push(x, y, z);
      uv.push((x - minX) / (maxX - minX), (z - minZ) / 4.5);
    }
  }
  const base = AIRPORT.elevation;
  const pickups = new THREE.Group();
  pickups.name = 'Cloudrest parked pickups';
  group.add(pickups);

  const hedges = [], wornGrass = [];
  for (const [index, house] of houses.entries()) {
    const column = index % 8, row = Math.floor(index / 8);
    const street = AIRPORT.z + drivewayStreets[row];
    const direction = Math.sign(street - house.z);
    const streetEdge = street - direction * cloudrestCrossStreetWidth / 2;
    if (index === fencedHouseIndex) {
      const front = house.z - house.d / 2 - 10;
      const gateWidth = 5.2;
      drivewayPatch(house.x-gateWidth/2,house.x+gateWidth/2,streetEdge,front,base+.146);
      addDrivewayFence(group, house.x, front, house.d+60, gateWidth);
    } else if (house.garage||(column + row) % 3 !== 2) {
      const driveX=house.garage?.x??house.x;
      const front=house.garage ? house.garage.z+direction*house.garage.d/2 : house.z+direction*(house.d/2+2.5);
      const halfWidth=house.garage ? 2.7 : 1.9;
      drivewayPatch(driveX-halfWidth,driveX+halfWidth,Math.min(front,streetEdge),Math.max(front,streetEdge),base+.146);
      const pickup = drivewayPickups.get(index);
      if (pickup) parkPickup(pickups, pickup, driveX, base+.146, front+direction*8, direction>0?Math.PI:0);
      const edge = (index % 2 ? -1 : 1);
      wornGrass.push([driveX+edge*halfWidth,front+direction*1.7,5.4,6.4,base+.157]);
      if(index%3===0)wornGrass.push([driveX-edge*halfWidth,front+direction*4.8,3.4,5.2,base+.157]);
    }
    if ((column * 3 + row) % 7 < 2) {
      const x = house.x + house.w / 2 + 1.6;
      for (let i = 0; i < 5; i++) hedges.push([x, house.z + (i - 2) * 2.55, index + i, 0]);
    }
    if ((column + row * 3) % 5 === 1) {
      // Keep the crosswise hedge on the side facing away from the driveway.
      const z = house.z - Math.sign(street - house.z) * (house.d / 2 + 2.2);
      for (let i = 0; i < 5; i++) hedges.push([house.x + (i - 2) * 2.45, z, 2 * index + i, Math.PI / 2]);
    }
  }
  // Use blocks outside the moving pickup's route and leave the intersections open.
  parkPickup(pickups, ['black', 0x242629], -640, base+.115, AIRPORT.z+cloudrestStreets.eastWest[0]+3.65, -Math.PI/2);
  parkPickup(pickups, ['green', 0x395647], -659, base+.115, AIRPORT.z+cloudrestStreets.eastWest[4]-3.65, Math.PI/2);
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
  const westEdge = centerX - width / 2;
  const lot = new THREE.Group();
  lot.name = 'Cloudrest control tower parking';
  group.add(lot);
  const street = cloudrestStreets.northSouth.at(-1);
  const roadEnd = westEdge + .5;
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(roadEnd - street,10).rotateX(-Math.PI/2),roadMaterial);
  lane.name = 'Cloudrest control tower access road';
  lane.position.set((roadEnd+street)/2,base+.127,centerZ);
  mapCloudrestAsphalt(lane.geometry,lane.position.x,lane.position.z);
  lane.receiveShadow = true;
  lot.add(lane);

  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(width,depth).rotateX(-Math.PI/2),roadMaterial);
  asphalt.name = 'Cloudrest parking lot pavement';
  asphalt.position.set(centerX,base+.141,centerZ);
  mapCloudrestAsphalt(asphalt.geometry,asphalt.position.x,asphalt.position.z);
  asphalt.receiveShadow = true;
  lot.add(asphalt);
  const concrete = new THREE.MeshStandardMaterial({color:0xa69e8d,roughness:1});
  const walkway = new THREE.Mesh(new THREE.PlaneGeometry(4.2,2.3).rotateX(-Math.PI/2),concrete);
  walkway.name='Cloudrest terminal entry landing';
  walkway.position.set(terminal.position.x,base+.159,southWall+1.15);
  walkway.receiveShadow = true;
  lot.add(walkway);

  const stripe = new THREE.MeshStandardMaterial({color:0xe4e0d2,roughness:.92,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const spaceDividers = new THREE.InstancedMesh(new THREE.PlaneGeometry(.18,5.4*scale).rotateX(-Math.PI/2),stripe,7);
  spaceDividers.name = 'Cloudrest parking space dividers';
  spaceDividers.receiveShadow = true;
  const matrix = new THREE.Matrix4();
  for(let i=0;i<7;i++)spaceDividers.setMatrixAt(i,matrix.makeTranslation(terminal.position.x+(i-3)*3.5*scale,base+.155,southWall+3.35));
  lot.add(spaceDividers);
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
    for (const [index, { x, z, w, d, h, wallColor }] of batch.entries()) {
      const eaveHeight = AIRPORT.elevation + h;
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
      transform.position.set(x + chimneyOffset, eaveHeight + h * .55 * roofFraction + .64, z);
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
    transform.scale.set(w+.8,rise,d+.8);transform.updateMatrix();
    roofs.setMatrixAt(index,transform.matrix);roofs.setColorAt(index,roofTint);
    const front=z+direction*d/2;
    transform.position.set(x,base+1.92,front+direction*.065);
    transform.scale.set(5.38,3.74,.17);transform.updateMatrix();
    frames.setMatrixAt(index,transform.matrix);
    transform.position.z=front+direction*.174;
    transform.scale.set(5.03,3.4,.09);transform.updateMatrix();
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
  const streetEdge = AIRPORT.z + cloudrestStreets.eastWest.at(-1) + cloudrestCrossStreetWidth / 2;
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

function addApproachConifers(group, groundHeight, random) {
  // Four irregular stands flank the runway ends, outside the runway and taxiway strips.
  const stands = [
    [-215, -492, [[-36,-44],[-24,-17],[-9,7],[7,-16],[16,18],[36,-2]]],
    [145, -431, [[-12,-21],[15,-43],[26,-13],[5,5],[22,23],[52,5],[47,34]]],
    [-219, 637, [[-22,-48],[1,-37],[-21,-13],[-6,14],[22,-22],[27,8],[2,41]]],
    [149, 577, [[-16,-43],[13,-38],[6,-10],[29,-16],[-13,27],[18,26],[45,45]]],
  ];
  const sites = stands.flatMap(([east, north, offsets]) =>
    offsets.map(([x, z]) => [AIRPORT.x + east + x, AIRPORT.z + north + z]));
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

export function createCloudrestValleyPlus(houses, church, controlCabPosition, terminal, groundHeight, random, grass, glass, road,hangars) {
  const group = new THREE.Group();
  group.name = 'Cloudrest Valley Plus';
  const plaster = new THREE.MeshStandardMaterial({ map: grainTexture(246, 3.5, .64), roughness: .94 });
  const tile = new THREE.MeshStandardMaterial({ map: masonryTexture(12, 9), roughness: .88, side: THREE.DoubleSide });
  addHouseLots(group, houses, plaster, grass, glass);
  addYardTrees(group, houses, groundHeight);
  addCloudrestPark(group,grass);
  addControlCab(group, controlCabPosition);
  const wornGrass=addRoadsideDetails(group,houses);
  addControlTowerParking(group, terminal, road);
  addTerminalDoor(group,terminal);
  addTerminalWindows(group,terminal,glass);
  addBuildingWear(group,houses,church,controlCabPosition,hangars,wornGrass);
  addRoofBatches(group,houses,plaster,tile);
  addHouseGarages(group,houses,plaster,tile);
  addChurchDetails(group, church);
  addApproachConifers(group, groundHeight, random);
  return group;
}
