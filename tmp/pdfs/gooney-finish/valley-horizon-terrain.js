import * as THREE from './vendor/three.module.js';

const rings = [0, .01, .025, .05, .09, .15, .24, .36, .52, .72, 1];

export function createValleyHorizonTerrain(terrain, backdrop, preset) {
  const geometry = terrain.geometry;
  geometry.computeBoundingBox();
  backdrop.geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const backdropBounds = backdrop.geometry.boundingBox;
  const { position, color, normal, valleyGrassCoverage } = geometry.attributes;
  const north = new Map(), east = new Map(), south = new Map(), west = new Map();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    if (z === min.z && x < max.x) north.set(x, i);
    else if (x === max.x && z < max.z) east.set(z, i);
    else if (z === max.z && x > min.x) south.set(x, i);
    else if (x === min.x && z > min.z) west.set(z, i);
  }
  const sorted = (side, direction) => Array.from(side).sort(([a], [b]) => direction * (a - b)).map(([, i]) => i);
  const perimeter = [...sorted(north, 1), ...sorted(east, 1), ...sorted(south, -1), ...sorted(west, -1)];

  // Stretch matching copies of the perimeter beyond the backdrop's footprint.
  const outerWest = backdropBounds.min.x - 600, outerEast = backdropBounds.max.x + 600;
  const outerNorth = backdropBounds.min.z - 600, outerSouth = backdropBounds.max.z + 600;
  const positions = [], colors = [], grass = [], indices = [];
  const distantGround = new THREE.Color(preset.low).lerp(new THREE.Color(preset.rock), .55);
  const edgeColor = new THREE.Color(), tint = new THREE.Color();
  const { clamp, lerp, smoothstep } = THREE.MathUtils;
  for (const amount of rings) {
    for (const i of perimeter) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const dx = (lerp(outerWest, outerEast, (x - min.x) / (max.x - min.x)) - x) * amount;
      const dz = (lerp(outerNorth, outerSouth, (z - min.z) / (max.z - min.z)) - z) * amount;
      const distance = Math.hypot(dx, dz);
      const fade = smoothstep(distance, 0, 4700);
      const slope = clamp(-(normal.getX(i) * dx + normal.getZ(i) * dz) / Math.max(.2, normal.getY(i)),
        -distance * .5, distance * .5);
      const rollingGround = Math.max(15, 85 + y * .18 + 64 * Math.sin((x + dx) * .0011 + (z + dz) * .0004)
        + 38 * Math.cos((z + dz) * .00084 - x * .00057));
      positions.push(x + dx, lerp(y, rollingGround, fade) + slope * Math.exp(-distance / 850), z + dz);
      edgeColor.fromBufferAttribute(color, i);
      tint.copy(edgeColor).lerp(distantGround, fade).toArray(colors, colors.length);
      grass.push((valleyGrassCoverage?.getX(i) ?? 0) * (1 - fade));
    }
  }
  const count = perimeter.length;
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < count; i++) {
      const start = ring * count;
      const a = start + i, b = start + (i + 1) % count;
      indices.push(a, b, a + count, b, b + count, a + count);
    }
  }
  const border = new THREE.BufferGeometry();
  border.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  border.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  border.setAttribute('valleyGrassCoverage', new THREE.Float32BufferAttribute(grass, 1));
  border.setIndex(indices);
  border.computeVertexNormals();
  const borderNormals = border.attributes.normal;
  for (const [index, i] of perimeter.entries()) {
    borderNormals.setXYZ(index, normal.getX(i), normal.getY(i), normal.getZ(i));
  }
  const mesh = new THREE.Mesh(border, terrain.material);
  mesh.name = 'Valley Plus horizon terrain';
  mesh.receiveShadow = terrain.receiveShadow;
  return mesh;
}
