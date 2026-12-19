import * as THREE from './vendor/three.module.js';
import { makeGooneyAircraft } from './gooney-aircraft.js';
import { GOONEY, GOONEY_GEAR } from './gooney-flight.js';

const width = 1800;
const height = 999;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(19.5, width / height, .5, 900);
camera.position.set(40, 6.75, -48);
camera.lookAt(0, 3.85, -.5);
camera.setViewOffset(width, height, -147, 0, width, height);
camera.updateMatrixWorld();
const direction = camera.getWorldDirection(new THREE.Vector3());
const horizon = .5 + direction.y / Math.hypot(direction.x, direction.z) /
  (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));

function canvasSurface(w = width, h = height) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(width, height);
renderer.setClearColor(0, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.26;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;

const sky = canvasSurface(1024, 512);
const skyContext = sky.getContext('2d');
const ambient = skyContext.createLinearGradient(0, 0, 0, sky.height);
for (const [position, color] of [[0, '#d9e5f1'], [.28, '#c6d7e9'], [.50, '#a9bac9'], [.58, '#777e83'], [1, '#6a737e']]) {
  ambient.addColorStop(position, color);
}
skyContext.fillStyle = ambient;
skyContext.fillRect(0, 0, sky.width, sky.height);
function cloud(x, y, w, h, opacity) {
  skyContext.save();
  skyContext.translate(x, y);
  skyContext.scale(w, h);
  const light = skyContext.createRadialGradient(0, 0, .08, 0, 0, 1);
  light.addColorStop(0, 'rgba(255,251,241,' + opacity + ')');
  light.addColorStop(.45, 'rgba(244,248,255,' + opacity * .55 + ')');
  light.addColorStop(1, 'transparent');
  skyContext.fillStyle = light;
  skyContext.fillRect(-1, -1, 2, 2);
  skyContext.restore();
}
cloud(320, 92, 160, 99, .88);
cloud(690, 164, 208, 39, .68);
cloud(556, 101, 112, 32, .4);
cloud(1030, 114, 85, 38, .48);
cloud(6, 114, 85, 38, .48);
const skyMap = new THREE.CanvasTexture(sky);
skyMap.mapping = THREE.EquirectangularReflectionMapping;
skyMap.colorSpace = THREE.SRGBColorSpace;
scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(skyMap).texture;
scene.environmentIntensity = 1.05;
scene.add(new THREE.HemisphereLight(0xc9ddf8, 0xa1a2a1, .88));
const sun = new THREE.DirectionalLight(0xfff3e0, 1.36);
sun.position.set(-12, 35, -14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -29, right: 29, top: 24, bottom: -24, near: 1, far: 85 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.radius = 10;
sun.shadow.blurSamples = 16;
sun.shadow.bias = -.00012;
sun.shadow.normalBias = .032;
scene.add(sun);

const aircraft = makeGooneyAircraft();
aircraft.group.position.y = GOONEY.groundClearance;
aircraft.updateGear(0, true);
aircraft.propellers.forEach((propeller, index) => { propeller.rotation.z = .23 + index * .54; });

const liftingSurface = /lifting surface|carry-through|flap and aileron divider|wing ahead|inboard flaps|outboard aileron/i;
const panelMaterials = new Set();
aircraft.group.traverse((object) => {
  if (!object.isMesh) return;
  const material = object.material;
  if (object.name === 'Upper surface panel lines') material.color.set('#929ba2');
  if (object.name === 'Tapered fuselage') {
    material.metalness = .16;
    material.roughness = .38;
  }
  if (/glazing/i.test(object.name)) {
    material.roughness = .13;
    material.clearcoat = .82;
    material.clearcoatRoughness = .21;
    material.envMapIntensity = 1.27;
  }
  if (/engine cowling|engine nacelle|nacelle/i.test(object.name) && !/mouth|lining|spinner/i.test(object.name)) {
    material.roughness = .29;
    material.envMapIntensity = 1.26;
  }
  if (liftingSurface.test(object.name)) panelMaterials.add(material);
  if (material.map) material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
});
for (const material of panelMaterials) {
  material.roughness = .385;
  const originalShader = material.onBeforeCompile;
  material.onBeforeCompile = function (shader, activeRenderer) {
    originalShader.call(this, shader, activeRenderer);
    shader.vertexShader = 'varying vec3 panelPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\npanelPosition = (modelMatrix * vec4(position, 1.0)).xyz;'
    );
    shader.fragmentShader = 'varying vec3 panelPosition;\n' + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\n' +
      'float panel = floor(abs(panelPosition.x) / 2.85) + floor((panelPosition.z + 20.0) / 2.3) * 5.0;\n' +
      'roughnessFactor += 0.045 * sin(panel * 15.37) + 0.022 * sin(panelPosition.x * 1.08 + panelPosition.z * 0.36);'
    );
  };
  material.customProgramCacheKey = () => 'apron-wing-panel-sheen';
}
const airframe = new THREE.Group();
airframe.add(aircraft.group);
scene.add(airframe);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100),
  new THREE.ShadowMaterial({ color: '#222c3b', opacity: .24, depthWrite: false }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
function contactTexture(peak) {
  const tile = canvasSurface(128, 128);
  const ctx = tile.getContext('2d');
  const shadow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  shadow.addColorStop(0, 'rgba(21,28,38,' + peak + ')');
  shadow.addColorStop(.4, 'rgba(21,28,38,' + peak * .45 + ')');
  shadow.addColorStop(1, 'rgba(21,28,38,0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(tile);
}
const tireTextures = [contactTexture(.45), contactTexture(.81)];
const tireShadows = new THREE.Group();
scene.add(tireShadows);
for (const { x, z, track, radius } of GOONEY_GEAR) {
  const footprints = [[track + .76, radius * 3.2], [track + .15, radius * .94]];
  footprints.forEach(([w, h], index) => {
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tireTextures[index], transparent: true, depthWrite: false, toneMapped: false }));
    shade.position.set(x, .006 + index * .003, z);
    shade.rotation.x = -Math.PI / 2;
    shade.renderOrder = 1 + index;
    tireShadows.add(shade);
  });
}

const photo = new Image();
photo.src = './airport.png';
await photo.decode();
const output = document.querySelector('canvas');
output.width = width;
output.height = height;
const canvas = output.getContext('2d');
const photoHeight = 1.44 * height;
const photoWidth = photoHeight * photo.width / photo.height;
const photoLeft = (width - photoWidth) * .59;
const photoTop = (horizon + .024) * height - .457 * photoHeight;
canvas.filter = 'saturate(.73) brightness(1.05) blur(7px)';
canvas.drawImage(photo, photoLeft, photoTop, photoWidth, photoHeight);
const foreground = canvasSurface();
const fg = foreground.getContext('2d');
fg.drawImage(photo, photoLeft, photoTop, photoWidth, photoHeight);
fg.globalCompositeOperation = 'destination-in';
const ramp = fg.createLinearGradient(0, .52 * height, 0, .86 * height);
ramp.addColorStop(0, 'transparent');
ramp.addColorStop(1, '#fff');
fg.fillStyle = ramp;
fg.fillRect(0, 0, width, height);
canvas.filter = 'saturate(.73) brightness(1.05) blur(2px)';
canvas.drawImage(foreground, 0, 0);
canvas.filter = 'none';

// Reflect the actual airframe about the ground plane, then break up the image with uneven wetness.
airframe.scale.y = -1;
ground.visible = false;
tireShadows.visible = false;
renderer.shadowMap.enabled = false;
renderer.render(scene, camera);
const reflection = canvasSurface();
const wet = reflection.getContext('2d', { willReadFrequently: true });
wet.filter = 'blur(3px)';
wet.drawImage(renderer.domElement, 0, 1);
const reflectionPixels = wet.getImageData(0, 0, width, height);
const pixels = reflectionPixels.data;
for (let y = Math.round(height * .40); y < height; y++) {
  for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    if (pixels[offset + 3] === 0) continue;
    const patches = .56 + .19 * Math.sin(y * .058 + x * .013) +
      .14 * Math.cos(y * .159 - x * .019) + .08 * Math.cos(x * .037 + y * .10);
    const fade = 1 - THREE.MathUtils.smoothstep(y, height * .67, height * .89) * .58;
    pixels[offset] *= .75;
    pixels[offset + 1] *= .83;
    pixels[offset + 2] *= .90;
    pixels[offset + 3] *= .29 * patches * fade;
  }
}
wet.putImageData(reflectionPixels, 0, 0);
canvas.drawImage(reflection, 0, 0);
airframe.scale.y = 1;
ground.visible = true;
tireShadows.visible = true;
renderer.shadowMap.enabled = true;

// Offset the lens across a small aperture while keeping the cockpit focal plane still.
const focusDistance = new THREE.Vector3(0, 3.9, -5.5).sub(camera.position).dot(direction);
const apertureRadius = .74;
const sampleCount = 24;
const center = camera.position.clone();
const projection = camera.projectionMatrix.clone();
const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
const plate = canvasSurface();
const accumulation = plate.getContext('2d', { willReadFrequently: true });
const apertureSum = new Uint16Array(width * height * 4);
for (let i = 0; i < sampleCount; i++) {
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  const radius = apertureRadius * Math.sqrt((i + .5) / sampleCount);
  const x = Math.cos(angle) * radius;
  const y = Math.sin(angle) * radius;
  camera.position.copy(center).addScaledVector(right, x).addScaledVector(up, y);
  camera.projectionMatrix.copy(projection);
  camera.projectionMatrix.elements[8] -= x * projection.elements[0] / focusDistance;
  camera.projectionMatrix.elements[9] -= y * projection.elements[5] / focusDistance;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  renderer.render(scene, camera);
  if (i === 0) renderer.shadowMap.autoUpdate = false;
  accumulation.drawImage(output, 0, 0);
  accumulation.drawImage(renderer.domElement, 0, 0);
  const sample = accumulation.getImageData(0, 0, width, height).data;
  for (let channel = 0; channel < sample.length; channel++) apertureSum[channel] += sample[channel];
}

const resolved = accumulation.createImageData(width, height);
let seed = 8147;
function rand() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
for (let i = 0; i < resolved.data.length; i += 4) {
  const luminance = (.2126 * apertureSum[i] + .7152 * apertureSum[i + 1] + .0722 * apertureSum[i + 2]) / sampleCount;
  const grain = (rand() - rand()) * (5.6 - .012 * luminance);
  resolved.data[i] = apertureSum[i] / sampleCount + grain;
  resolved.data[i + 1] = apertureSum[i + 1] / sampleCount + grain;
  resolved.data[i + 2] = apertureSum[i + 2] / sampleCount + grain;
  resolved.data[i + 3] = 255;
}
canvas.putImageData(resolved, 0, 0);
window.heroReady = true;
