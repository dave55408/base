import * as THREE from './vendor/three.module.js';
import { southdellLakeCenter, southdellLakeLevel, southdellLakeShore, southdellShoreWaveStrength } from './southdell-water.js';
import { lakeWind } from './water-landing.js';

export const lakeWindDirection = new THREE.Vector2(lakeWind.x, lakeWind.z).normalize();
export const lakeWavePhases = `
  vec2 lakeWindCoordinates(vec2 position) {
    vec2 crosswind=vec2(lakeWindDirection.y,-lakeWindDirection.x);
    return vec2(dot(position,crosswind),dot(position,lakeWindDirection));
  }

  vec2 lakeWindPhases(vec2 distance) {
    float swell=distance.y-lakeWaveTime*1.10;
    float chop=distance.y-lakeWaveTime*1.60;
    return vec2(swell/13.8+0.14*sin(distance.x*0.081),
                chop/5.25+distance.x*0.032+0.17*sin(swell*0.16));
  }
`;

const waveFunctions = `
  float lakeNoise(vec2 p) {
    vec2 cell=floor(p), t=fract(p);
    t=t*t*(3.0-2.0*t);
    vec4 hashes=fract(sin(vec4(
      dot(cell,vec2(127.1,311.7)),
      dot(cell+vec2(1.0,0.0),vec2(127.1,311.7)),
      dot(cell+vec2(0.0,1.0),vec2(127.1,311.7)),
      dot(cell+1.0,vec2(127.1,311.7))))*43758.5453);
    return mix(mix(hashes.x,hashes.y,t.x),mix(hashes.z,hashes.w,t.x),t.y);
  }

  float lakeCrest(float phase,float width) {
    float edge=clamp(fwidth(phase),0.006,0.45);
    float fromCrest=abs(fract(phase+0.5)-0.5);
    return (1.0-smoothstep(width,width+edge,fromCrest))
      *(1.0-smoothstep(0.24,0.62,edge));
  }
`;

const windFragment = `
  vec2 distance=lakeWindCoordinates(lakeWaveCoordinates);
  vec2 swell=distance-vec2(0.0,lakeWaveTime*1.10);
  vec2 chop=distance-vec2(0.0,lakeWaveTime*1.60);
  vec2 phase;
  if(lakeWaveReflectivity>0.5) {
    phase=lakeWindPhases(distance);
  } else {
    phase=vec2(swell.y/13.8+0.32*lakeNoise(swell/38.0)+0.14*sin(swell.x*0.081),
               chop.y/5.25+chop.x*0.032+0.39*lakeNoise(chop/16.0));
  }
  float patches=smoothstep(0.47,0.74,lakeNoise(swell/vec2(23.0,8.0)));
  float breaks=smoothstep(0.46,0.76,lakeNoise(chop/vec2(12.0,5.5)));
  float crest=lakeCrest(phase.x,0.034)*patches;
  float shortCrest=lakeCrest(phase.y,0.035)*breaks*0.64;
  float trough=lakeCrest(phase.x+0.19,0.035)*patches;
  float glint=max(crest,shortCrest);
  outgoingLight=mix(lakeWaterColor*0.32,lakeGlintColor,
    glint/max(0.001,glint+trough*0.25));
  diffuseColor.a=max(glint*0.33,trough*0.10);
`;

const shoreFragment = `
  float along=lakeWaveCoordinates.x;
  float inlandDistance=lakeWaveCoordinates.y;
  float band=0.8+0.94*lakeNoise(vec2(along/47.0,1.0));
  float phase=inlandDistance*0.21+lakeWaveTime*0.57
    +0.28*lakeNoise(vec2(along/15.0,2.0));
  float nearShore=smoothstep(0.55,1.65,inlandDistance)
    *(1.0-smoothstep(2.8*band,8.2*band,inlandDistance));
  float broken=0.35+0.65*smoothstep(0.26,0.79,
    lakeNoise(vec2(along/9.0,inlandDistance*0.17+lakeWaveTime*0.12)));
  float foam=lakeCrest(phase,0.053)*nearShore*broken;
  outgoingLight=mix(lakeWaterColor,lakeGlintColor,0.87);
  diffuseColor.a=foam*0.54*mix(1.0,shoreWaveStrength,lakeWaveReflectivity);
`;

function createRippleMaterial(time, waterColor, reflectivity, shore = false) {
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.uniforms.lakeWaveTime = time;
    shader.uniforms.lakeWaveReflectivity = reflectivity;
    shader.uniforms.lakeWaveLevel = { value: southdellLakeLevel };
    shader.uniforms.lakeWaterColor = { value: waterColor };
    shader.uniforms.lakeWindDirection = { value: lakeWindDirection };
    shader.vertexShader = 'varying vec2 lakeWaveWorld;\nvarying vec2 lakeWaveCoordinates;\n' + shader.vertexShader;
    const coordinates = shore ? 'uv' : 'transformed.xz';
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nlakeWaveWorld=transformed.xz;\nlakeWaveCoordinates=' + coordinates + ';');
    if(shore){
      shader.vertexShader='attribute float lakeShoreWave; varying float shoreWaveStrength;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nshoreWaveStrength=lakeShoreWave;');
      shader.fragmentShader='varying float shoreWaveStrength;\n'+shader.fragmentShader;
    }
    shader.fragmentShader = `
      varying vec2 lakeWaveCoordinates, lakeWaveWorld;
      uniform float lakeWaveTime, lakeWaveReflectivity, lakeWaveLevel;
      uniform vec3 lakeWaterColor;
      uniform vec2 lakeWindDirection;
    ` + waveFunctions + lakeWavePhases + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float waterBrightness=dot(lakeWaterColor,vec3(0.2126,0.7152,0.0722));
      vec3 lakeGlintColor=mix(lakeWaterColor,vec3(0.68,0.83,0.86),
        clamp(waterBrightness*2.1,0.11,0.78));
      ${shore ? shoreFragment : windFragment}
      vec3 view=normalize(cameraPosition-vec3(lakeWaveWorld.x,lakeWaveLevel,lakeWaveWorld.y));
      float grazing=pow(1.0-clamp(view.y,0.0,1.0),2.0);
      diffuseColor.a*=mix(1.0,0.49+0.31*grazing,lakeWaveReflectivity);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => shore ? 'southdell-shore-wavelets' : 'southdell-wind-ripples';
  return material;
}

function makeShoreRibbon() {
  const width = 16;
  const positions = [], uv = [], indices = [], waveStrength = [];
  const [cx, , cz] = southdellLakeCenter;
  let length = 0;
  for (let i = 0; i <= southdellLakeShore.length; i++) {
    const [x, z] = southdellLakeShore[i % southdellLakeShore.length];
    if (i > 0) {
      const [px, pz] = southdellLakeShore[i - 1];
      length += Math.hypot(x - px, z - pz);
    }
    const scale = width / Math.hypot(cx - x, cz - z);
    positions.push(x, southdellLakeLevel + .084, z,
      x + (cx - x) * scale, southdellLakeLevel + .084, z + (cz - z) * scale);
    const strength=southdellShoreWaveStrength(x,z);
    waveStrength.push(strength,strength);
    uv.push(length, 0, length, width);
    if (i > 0) {
      const a = 2 * (i - 1);
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('lakeShoreWave',new THREE.Float32BufferAttribute(waveStrength,1));
  geometry.setIndex(indices);
  return geometry;
}

export function addSouthdellLakeSurface(scene, waterColor) {
  const time = { value: 0 }, reflectivity = { value: 0 };
  const shore = new THREE.Shape(southdellLakeShore.map(([x, z]) => new THREE.Vector2(x, -z)));
  const lake = new THREE.ShapeGeometry(shore).rotateX(-Math.PI / 2).translate(0, southdellLakeLevel + .067, 0);
  const ripples = new THREE.Mesh(lake, createRippleMaterial(time, waterColor, reflectivity));
  ripples.name = 'Southdell wind ripples';
  ripples.renderOrder = 1;
  const wavelets = new THREE.Mesh(makeShoreRibbon(), createRippleMaterial(time, waterColor, reflectivity, true));
  wavelets.name = 'Southdell shoreline wavelets';
  wavelets.renderOrder = 1.1;
  scene.add(ripples, wavelets);
  return { time, update(dt) { time.value += dt; }, setReflectivity(value) { reflectivity.value = value; } };
}
