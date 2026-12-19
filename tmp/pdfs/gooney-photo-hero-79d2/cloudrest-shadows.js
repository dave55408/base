import * as THREE from './vendor/three.module.js';
import { AIRPORT } from './flight.js';

const bounds = { left: -1220, right: -115, north: 300, south: 1750 };

export function bakeCloudrestShadows(roots, sunOffset) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1536;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const sizeX = bounds.right - bounds.left, sizeZ = bounds.south - bounds.north;
  const direction = new THREE.Vector2(-sunOffset[0] / sunOffset[1], -sunOffset[2] / sunOffset[1]);
  const point = new THREE.Vector3(), model = new THREE.Matrix4();
  const casters = [];
  context.scale(canvas.width / sizeX, canvas.height / sizeZ);
  context.translate(-bounds.left, -bounds.north);
  context.beginPath();

  function drawMesh(mesh) {
    const { geometry } = mesh;
    const vertices = geometry.getAttribute('position');
    if (!mesh.isMesh || !mesh.castShadow || !vertices) return;
    const triangles = geometry.getIndex();
    const count = triangles?.count ?? vertices.count;
    const projected = new Float32Array(vertices.count * 2);
    for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(instance, model);
        model.premultiply(mesh.matrixWorld);
      } else {
        model.copy(mesh.matrixWorld);
      }
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i).applyMatrix4(model);
        const height = point.y - AIRPORT.elevation;
        projected[i * 2] = point.x + height * direction.x;
        projected[i * 2 + 1] = point.z + height * direction.y;
      }
      for (let i = 0; i < count; i += 3) {
        const a = (triangles ? triangles.getX(i) : i) * 2;
        let b = (triangles ? triangles.getX(i + 1) : i + 1) * 2;
        let c = (triangles ? triangles.getX(i + 2) : i + 2) * 2;
        const cross = (projected[b] - projected[a]) * (projected[c + 1] - projected[a + 1])
          - (projected[c] - projected[a]) * (projected[b + 1] - projected[a + 1]);
        // Use consistent winding so overlapping faces form one opaque silhouette.
        if (cross < 0) [b, c] = [c, b];
        context.moveTo(projected[a], projected[a + 1]);
        context.lineTo(projected[b], projected[b + 1]);
        context.lineTo(projected[c], projected[c + 1]);
        context.closePath();
      }
    }
  }

  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse(mesh => { if (mesh.isMesh && mesh.castShadow) casters.push(mesh); });
    root.traverseVisible(mesh => { if (mesh.isMesh && mesh.castShadow) drawMesh(mesh); });
  }
  context.fill();
  const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const pixels = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < pixels.length; i++) pixels[i] = rgba[i * 4 + 3];
  const map = new THREE.DataTexture(pixels, canvas.width, canvas.height, THREE.RedFormat);
  map.name = 'Cloudrest fixed building and tree shadows';
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return { map, direction, casters, enabled: { value: 0 } };
}

export function receiveCloudrestShadows(material, shadow) {
  const baseCompile = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader, renderer) {
    baseCompile.call(this, shader, renderer);
    shader.uniforms.cloudrestShadowEnabled = shadow.enabled;
    shader.uniforms.cloudrestShadowMap = { value: shadow.map };
    shader.uniforms.cloudrestShadowDirection = { value: shadow.direction };
    shader.fragmentShader = `
      uniform float cloudrestShadowEnabled;
      uniform sampler2D cloudrestShadowMap;
      uniform vec2 cloudrestShadowDirection;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(cloudrestShadowEnabled>.5) {
        vec3 receiver=cameraPosition-vec3(dot(viewMatrix[0].xyz,vViewPosition),
          dot(viewMatrix[1].xyz,vViewPosition),dot(viewMatrix[2].xyz,vViewPosition));
        float height=receiver.y-${AIRPORT.elevation.toFixed(1)};
        vec2 projected=receiver.xz+height*cloudrestShadowDirection;
        vec2 uv=(projected-vec2(${bounds.left.toFixed(1)},${bounds.north.toFixed(1)}))
          /vec2(${(bounds.right-bounds.left).toFixed(1)},${(bounds.south-bounds.north).toFixed(1)});
        if(abs(height)<1.5&&all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.)))) {
          float shadowAmount=texture2D(cloudrestShadowMap,uv).r;
          outgoingLight*=1.-.48*shadowAmount;
        }
      }
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey = () => `${baseKey}|cloudrest-fixed-shadow`;
  material.needsUpdate = true;
}
