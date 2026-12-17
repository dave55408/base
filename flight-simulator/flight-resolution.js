import * as THREE from './vendor/three.module.js';

const pixelRatioCaps = {high: 1.75, low: 1, extraLow: .8};
const preferenceKeys = {desktop: 'alpine-flight-graphics-resolution', mobile: 'alpine-flight-graphics-resolution-mobile'};

export function createFlightResolution(renderer, controls, compactViewport) {
  const presets = {desktop: 'high', mobile: 'low'};
  let mobilePreview;
  const viewport = () => compactViewport.matches ? 'mobile' : 'desktop';
  for (const [mode, key] of Object.entries(preferenceKeys)) {
    try {
      const saved = localStorage.getItem(key);
      if (Object.prototype.hasOwnProperty.call(pixelRatioCaps, saved)) presets[mode] = saved;
    } catch {}
  }

  const buttons = controls.querySelectorAll('button');
  function updateSelection() {
    const preset = presets[viewport()];
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.resolution === preset));
    }
  }
  function savePreset(mode) {
    try { localStorage.setItem(preferenceKeys[mode], presets[mode]); } catch {}
  }
  function setPreset(preset) {
    presets[viewport()] = preset;
    updateSelection();
  }
  function beginMobilePreview() { mobilePreview = presets.mobile; }
  function finishMobilePreview(commit) {
    if (mobilePreview === undefined) return;
    if (!commit) presets.mobile = mobilePreview;
    else if (presets.mobile !== mobilePreview) savePreset('mobile');
    mobilePreview = undefined;
    updateSelection();
  }
  updateSelection();
  compactViewport.addEventListener('change', updateSelection);
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const mode = viewport();
      setPreset(button.dataset.resolution);
      if (mode !== 'mobile' || mobilePreview === undefined) savePreset(mode);
    });
  }

  const size = new THREE.Vector2();
  const region = new THREE.Vector4();
  const panelCorners = Array.from({length: 4}, () => new THREE.Vector3());
  const clippedPoint = new THREE.Vector3();
  const screenCamera = new THREE.Camera();
  const panelCamera = new THREE.PerspectiveCamera();
  const screen = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    uniforms: {frame: {value: null}},
    vertexShader: 'varying vec2 frameUV; void main() { frameUV = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // The framebuffer already contains the display colors, including tone mapping.
    fragmentShader: 'uniform sampler2D frame; varying vec2 frameUV; void main() { gl_FragColor = texture2D(frame, frameUV); }',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  screen.add(quad);

  function getPanelRegion(camera, face, width, height) {
    face.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    if (!face.geometry.boundingBox) face.geometry.computeBoundingBox();
    const {min, max} = face.geometry.boundingBox;
    panelCorners[0].set(min.x, min.y, min.z);
    panelCorners[1].set(max.x, min.y, min.z);
    panelCorners[2].set(max.x, max.y, min.z);
    panelCorners[3].set(min.x, max.y, min.z);
    for (const point of panelCorners) point.applyMatrix4(face.matrixWorld).applyMatrix4(camera.matrixWorldInverse);

    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    function includePoint(point) {
      clippedPoint.copy(point).applyMatrix4(camera.projectionMatrix);
      left = Math.min(left, clippedPoint.x);
      bottom = Math.min(bottom, clippedPoint.y);
      right = Math.max(right, clippedPoint.x);
      top = Math.max(top, clippedPoint.y);
    }
    const near = -camera.near;
    for (let i = 0; i < panelCorners.length; i++) {
      const point = panelCorners[i];
      const next = panelCorners[(i + 1) % panelCorners.length];
      if (point.z <= near) includePoint(point);
      if ((point.z <= near) !== (next.z <= near)) {
        clippedPoint.copy(point).lerp(next, (near - point.z) / (next.z - point.z));
        includePoint(clippedPoint);
      }
    }
    if (left > 1 || right < -1 || bottom > 1 || top < -1) return null;

    const x = Math.max(0, Math.floor((left + 1) * width / 2) - 2);
    const y = Math.max(0, Math.floor((bottom + 1) * height / 2) - 2);
    const endX = Math.min(width, Math.ceil((right + 1) * width / 2) + 2);
    const endY = Math.min(height, Math.ceil((top + 1) * height / 2) + 2);
    return region.set(x, y, endX - x, endY - y);
  }

  function renderFlight(scene, camera, panelFace) {
    renderer.getSize(size);
    const {x: width, y: height} = size;
    const nativeRatio = window.devicePixelRatio || 1;
    const worldRatio = Math.min(nativeRatio, pixelRatioCaps[presets[viewport()]]);
    const panel = panelFace && worldRatio < nativeRatio && getPanelRegion(camera, panelFace, width, height);
    const displayRatio = panel ? nativeRatio : worldRatio;
    if (renderer.getPixelRatio() !== displayRatio) renderer.setPixelRatio(displayRatio);
    if (!panel) {
      renderer.render(scene, camera);
      return;
    }

    const scaledWidth = Math.max(1, Math.floor(width * worldRatio));
    const scaledHeight = Math.max(1, Math.floor(height * worldRatio));
    let frame = material.uniforms.frame.value;
    if (!frame || frame.image.width !== scaledWidth || frame.image.height !== scaledHeight) {
      frame?.dispose();
      frame = new THREE.FramebufferTexture(scaledWidth, scaledHeight);
      frame.minFilter = frame.magFilter = THREE.LinearFilter;
      material.uniforms.frame.value = frame;
    }

    // Reuse the opaque scene's colors and shadow maps, then redraw only the
    // projected instrument region at native resolution with normal occlusion.
    const shadowsAutoUpdate = renderer.shadowMap.autoUpdate;
    try {
      renderer.setScissorTest(true);
      renderer.setViewport(0, 0, scaledWidth / displayRatio, scaledHeight / displayRatio);
      renderer.setScissor(0, 0, scaledWidth / displayRatio, scaledHeight / displayRatio);
      renderer.render(scene, camera);
      renderer.copyFramebufferToTexture(frame);

      renderer.shadowMap.autoUpdate = false;
      renderer.setViewport(0, 0, width, height);
      renderer.setScissorTest(false);
      renderer.render(screen, screenCamera);

      panelCamera.copy(camera, false);
      panelCamera.setViewOffset(width, height, panel.x, height - panel.y - panel.w, panel.z, panel.w);
      renderer.setViewport(panel);
      renderer.setScissor(panel);
      renderer.setScissorTest(true);
      renderer.render(scene, panelCamera);
    } finally {
      renderer.shadowMap.autoUpdate = shadowsAutoUpdate;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.setScissor(0, 0, width, height);
    }
  }
  return {renderFlight, setPreset, beginMobilePreview, finishMobilePreview};
}
