import * as THREE from './vendor/three.module.js';

function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const u = x - ix, v = z - iz;
  const sx = u * u * (3 - 2 * u), sz = v * v * (3 - 2 * v);
  const hash = (a, b) => {
    const n = Math.imul(a, 0x45d9f3b) ^ Math.imul(b, 0x119de1f3);
    return ((Math.imul(n ^ (n >>> 16), 0x27d4eb2d) ^ n) >>> 0) / 4294967296;
  };
  const lerp = THREE.MathUtils.lerp;
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), sx),
    lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), sx), sz);
}

export function groveCover(x, z, height) {
  const mass = noise(x / 860 + 11, z / 1100 - 17);
  const edge = noise(x / 290 - 5, z / 310 + 31);
  const treeLine = 1 - THREE.MathUtils.smoothstep(height, 1070, 1460);
  return THREE.MathUtils.smoothstep(mass * .72 + edge * .28, .47, .72) * treeLine;
}

export function colorValleyPlusTerrain(geometry, colors, preset) {
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const grass = new THREE.Color(preset.low);
  const dry = new THREE.Color(preset.field);
  const woodland = new THREE.Color(0x626f4d);
  const slate = new THREE.Color(preset.rock);
  const gravel = new THREE.Color(0xa29a8b);
  const snow = new THREE.Color(preset.snow);
  const result = new THREE.Color(), rock = new THREE.Color();
  const smoothstep = THREE.MathUtils.smoothstep;
  for (let i = 0; i < positions.count; i += 3) {
    const x = (positions.getX(i) + positions.getX(i + 1) + positions.getX(i + 2)) / 3;
    const y = (positions.getY(i) + positions.getY(i + 1) + positions.getY(i + 2)) / 3;
    const z = (positions.getZ(i) + positions.getZ(i + 1) + positions.getZ(i + 2)) / 3;
    const broad = noise(x / 1330, z / 1520);
    const detail = noise(x / 285 + 28, z / 340 + 19);
    const meadow = smoothstep(.76 * broad + .24 * detail, .27, .73);
    const cover = groveCover(x, z, y);
    result.copy(grass).lerp(dry, meadow * .88).lerp(woodland, cover * .50);
    const steepness = 1 - Math.max(0, normals.getY(i));
    const outcrop = smoothstep(steepness + detail * .082, .098, .24)
      * smoothstep(y + (broad - .4) * 380, 250, 690);
    const alpineRock = smoothstep(y + (detail - .4) * 320, 800, 1430);
    rock.copy(slate).lerp(gravel, detail * .52);
    result.lerp(rock, Math.max(outcrop, alpineRock));
    const snowCover = smoothstep(y + (broad - .5) * 350 + (detail - .5) * 145,
      preset.snowLine - 110, preset.snowLine + 155);
    result.lerp(snow, snowCover).multiplyScalar(.92 + .15 * detail);
    for (let j = 0; j < 3; j++) result.toArray(colors.array, (i + j) * 3);
  }
}
