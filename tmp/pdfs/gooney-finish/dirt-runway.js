import * as THREE from './vendor/three.module.js';

function noiseField(columns, rows, random) {
  const values = Float32Array.from({length: columns * rows}, random);
  return (u, v) => {
    const x = u * (columns - 1), y = v * (rows - 1);
    const left = Math.floor(x), top = Math.floor(y);
    const right = Math.min(left + 1, columns - 1), bottom = Math.min(top + 1, rows - 1);
    const upper = THREE.MathUtils.lerp(values[top * columns + left], values[top * columns + right], x - left);
    const lower = THREE.MathUtils.lerp(values[bottom * columns + left], values[bottom * columns + right], x - left);
    return THREE.MathUtils.lerp(upper, lower, y - top);
  };
}

export function makeDirtRunwaySurface(random) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 2048;
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(canvas.width, canvas.height);
  const soil = noiseField(5, 42, random);
  const gravel = noiseField(36, 244, random);

  for (let row = 0; row < canvas.height; row++) {
    const v = row / (canvas.height - 1);
    const leftShoulder = .005 + .013 * gravel(0, v);
    const rightShoulder = 1 - (.005 + .013 * gravel(1, v));
    const wornCenter = .018 * Math.sin(v * 23) + .009 * Math.sin(v * 71);
    for (let column = 0; column < canvas.width; column++) {
      const u = column / (canvas.width - 1);
      const lateral = Math.abs(u - .5 - wornCenter);
      const rut = Math.exp(-Math.pow((lateral - .105) / .049, 2));
      const shoulder = Math.pow(Math.abs(u - .5) * 2, 5);
      const patches = soil(u, v);
      const grain = 17 * (gravel(u, v) - .5) + 13 * (random() - .5);
      const shade = 32 * (patches - .5) + grain + 10 * (1 - 2 * lateral) - rut * (13 + 15 * patches) - 14 * shoulder;
      const offset = (row * canvas.width + column) * 4;
      pixels.data[offset] = 153 + shade;
      pixels.data[offset + 1] = 128 + shade * .92;
      pixels.data[offset + 2] = 104 + shade * .82;
      pixels.data[offset + 3] = u >= leftShoulder && u <= rightShoulder ? 255 : 0;
    }
  }
  context.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.name = 'Southdell packed dirt, worn ruts and gravel';
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({map, roughness: .98, alphaTest: .45});
}

