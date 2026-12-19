import * as THREE from './vendor/three.module.js';
import { LANDING_SITES, riverWidth, riverX, terrainHeight } from './flight.js';

const { lerp, smoothstep } = THREE.MathUtils;

function noise(x, z, period = 0) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const u = x - ix, v = z - iz;
  const sx = u * u * (3 - 2 * u), sz = v * v * (3 - 2 * v);
  const hash = (a, b) => {
    if (period) {
      a = (a + period) % period;
      b = (b + period) % period;
    }
    const n = Math.imul(a, 0x45d9f3b) ^ Math.imul(b, 0x119de1f3);
    return ((Math.imul(n ^ (n >>> 16), 0x27d4eb2d) ^ n) >>> 0) / 4294967296;
  };
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), sx),
    lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), sx), sz);
}

export function makeValleyGrassTexture() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = z / size;
      const patches = noise(u * 10, v * 10, 10) - .5;
      const tufts = noise(u * 29, v * 29, 29) - .5;
      const grain = noise(u * 77, v * 77, 77) - .5;
      const straw = smoothstep(noise(u * 16, v * 16, 16), .57, .84);
      const tone = .36 * patches + .18 * tufts + .10 * grain;
      const i = (z * size + x) * 4;
      pixels[i] = Math.round(255 * (.50 + tone + .050 * straw));
      pixels[i + 1] = Math.round(255 * (.50 + tone - .013 * straw));
      pixels[i + 2] = Math.round(255 * (.50 + tone - .045 * straw));
      pixels[i + 3] = Math.round(255 * smoothstep(patches + .32 * tufts, -.22, .28));
    }
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.name = 'Valley Plus mottled turf';
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

export function addValleyGrassDetail(material, enabled, texture, terrain = false) {
  const baseCompile = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey();
  const airfields = LANDING_SITES.map(({x,z,width,length})=>
    `airfieldGrass(turfPosition.xz,vec4(${x.toFixed(1)},${z.toFixed(1)},${(width/2).toFixed(1)},${(length/2).toFixed(1)}))`
  ).join('+');
  material.onBeforeCompile = function(shader, renderer) {
    baseCompile.call(this, shader, renderer);
    shader.uniforms.valleyTurfEnabled = enabled;
    shader.uniforms.valleyTurfMap = {value: texture};
    if (terrain) {
      shader.vertexShader = 'attribute float valleyGrassCoverage; varying float turfCoverage;\n'
        + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nturfCoverage=valleyGrassCoverage;');
      shader.fragmentShader = 'varying float turfCoverage;\n' + shader.fragmentShader;
    }
    shader.fragmentShader = `
      uniform float valleyTurfEnabled;
      uniform sampler2D valleyTurfMap;
      vec2 airfieldGrass(vec2 position,vec4 strip) {
        vec2 local=position-strip.xy;
        vec2 edge=abs(local)-strip.zw;
        if(edge.x>78.||edge.y>32.) return vec2(0.);
        float lengthFade=1.-smoothstep(-4.,32.,edge.y);
        float phase=local.x*.392699;
        float stripes=sin(phase)*(1.-smoothstep(.30,1.50,fwidth(phase)));
        float mowing=stripes*(1.-smoothstep(21.,78.,edge.x))*lengthFade;
        float shoulder=smoothstep(-1.2,.4,edge.x)*(1.-smoothstep(.7,6.6,edge.x))*lengthFade;
        return vec2(mowing,shoulder);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      if(valleyTurfEnabled>.5) {
        float coverage=${terrain?'turfCoverage':'1.'};
        float distanceToTurf=length(vViewPosition);
        if(coverage>.01&&distanceToTurf<1100.) {
          vec3 turfPosition=cameraPosition-vec3(dot(viewMatrix[0].xyz,vViewPosition),
            dot(viewMatrix[1].xyz,vViewPosition),dot(viewMatrix[2].xyz,vViewPosition));
          float detailFade=1.-smoothstep(38.,190.,distanceToTurf);
          vec4 mottling=vec4(.50,.50,.50,.47);
          if(detailFade>.001) mottling=texture2D(valleyTurfMap,turfPosition.xz/31.);
          diffuseColor.rgb*=mix(vec3(1.),mottling.rgb*2.,.72*coverage*detailFade);
          vec2 strips=${airfields};
          float stripFade=(1.-smoothstep(360.,1100.,distanceToTurf))*coverage;
          diffuseColor.rgb*=1.+.075*strips.x*stripFade;
          float worn=strips.y*(.16+.32*mottling.a)*stripFade;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.26,.14),worn);
        }
      }
    `);
  };
  material.customProgramCacheKey=()=>`${baseKey}|valley-grass-${terrain}`;
  material.needsUpdate=true;
}

export function groveCover(x, z, height) {
  const mass = noise(x / 860 + 11, z / 1100 - 17);
  const edge = noise(x / 290 - 5, z / 310 + 31);
  const treeLine = 1 - THREE.MathUtils.smoothstep(height, 1070, 1460);
  return THREE.MathUtils.smoothstep(mass * .72 + edge * .28, .47, .72) * treeLine;
}

export function bakeValleyPlusTerrain(geometry, preset) {
  const positions = geometry.getAttribute('position');
  const faceNormals = geometry.getAttribute('normal');
  const normals = new Float32Array(positions.count * 3);
  const colors = new Float32Array(normals.length);
  const grassCoverage = new Float32Array(positions.count);
  const grass = new THREE.Color(preset.low);
  const dry = new THREE.Color(preset.field);
  const pasture = new THREE.Color(0x90965f);
  const bank = new THREE.Color(0x687e57);
  const shingle = new THREE.Color(0xa49d80);
  const woodland = new THREE.Color(0x626f4d);
  const slate = new THREE.Color(preset.rock);
  const gravel = new THREE.Color(0xa29a8b);
  const snow = new THREE.Color(preset.snow);
  const rock = new THREE.Color();
  const vertices = new Map();
  const normal = new THREE.Vector3(), face = new THREE.Vector3();
  const sampleRadius = 105;
  const sun = new THREE.Vector2(preset.offset[0], preset.offset[2]).setLength(52);

  function bakeVertex(x, y, z) {
    const west = terrainHeight(x - sampleRadius, z), east = terrainHeight(x + sampleRadius, z);
    const north = terrainHeight(x, z - sampleRadius), south = terrainHeight(x, z + sampleRadius);
    const normal = new THREE.Vector3(west - east, 2 * sampleRadius, north - south).normalize();
    const steepness = 1 - normal.y;
    const gully = Math.max(0, (west + east) * .5 - y, (north + south) * .5 - y);
    const broad = noise(x / 1330, z / 1520);
    const detail = noise(x / 285 + 28, z / 340 + 19);
    const meadow = smoothstep(.76 * broad + .24 * detail, .27, .73);
    const cover = groveCover(x, z, y);
    const color = grass.clone().lerp(dry, meadow * .72);

    // Broad, irregular field edges read from the air at the existing mesh spacing.
    const parcelX = (x + z * .23 + (detail - .5) * 250) / 630;
    const parcelZ = (z - x * .23 + (broad - .5) * 410) / 815;
    const edgeX = Math.abs(parcelX - Math.round(parcelX));
    const edgeZ = Math.abs(parcelZ - Math.round(parcelZ));
    const parcel = noise(Math.round(parcelX) + 33, Math.round(parcelZ) - 17);
    const fieldEdge = smoothstep(edgeX, .08, .28) * smoothstep(edgeZ, .07, .24);
    const farmable = (1 - smoothstep(y, 100, 330)) * (1 - smoothstep(steepness, .014, .061));
    color.lerp(pasture, fieldEdge * farmable * (1 - cover) * smoothstep(parcel, .28, .75) * .78);

    const riverCenter = riverX(z);
    const riverDistance = x - riverCenter;
    const fromBank = Math.abs(riverDistance) - riverWidth(z) * .92;
    const lowBank = 1 - smoothstep(y, 25, 75);
    const damp = lowBank * (1 - smoothstep(fromBank, 5, 145 + 65 * detail));
    const bend = riverCenter - (riverX(z - 240) + riverX(z + 240)) * .5;
    const insideBend = smoothstep(-bend * Math.sign(riverDistance), .5, 7);
    const gravelBar = lowBank * insideBend * smoothstep(detail, .32, .7)
      * (1 - smoothstep(Math.abs(fromBank), 18, 104));
    color.lerp(bank, damp * .68).lerp(shingle, gravelBar * .72).lerp(woodland, cover * .55);

    const outcrop = smoothstep(steepness + detail * .082, .098, .24)
      * smoothstep(y + (broad - .4) * 380, 250, 690);
    const alpineRock = smoothstep(y + (detail - .4) * 320, 800, 1430);
    rock.copy(slate).lerp(gravel, detail * .52);
    const rockCover = Math.max(outcrop, alpineRock);
    color.lerp(rock, rockCover);
    const snowCover = smoothstep(y + (broad - .5) * 350 + (detail - .5) * 145,
      preset.snowLine - 110, preset.snowLine + 155);
    const groveShade = Math.max(cover, groveCover(x + sun.x, z + sun.y, y) * .86);
    const ambientShade = 1 - .22 * groveShade * (1 - alpineRock) - .16 * smoothstep(gully, 2, 26);
    color.lerp(snow, snowCover).multiplyScalar((.92 + .15 * detail) * lerp(ambientShade, 1, snowCover * .75));
    const grassAmount = (1 - rockCover) * (1 - snowCover) * (1 - .55 * cover) * (1 - .73 * gravelBar);
    return { normal, color, grassAmount };
  }

  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    const key = `${x},${z}`;
    let vertex = vertices.get(key);
    if (!vertex) {
      vertex = bakeVertex(x, positions.getY(i), z);
      vertices.set(key, vertex);
    }
    face.fromBufferAttribute(faceNormals, i);
    const retainRockEdges = .72 * smoothstep(1 - face.y, .12, .38);
    normal.copy(vertex.normal).lerp(face, retainRockEdges).normalize().toArray(normals, i * 3);
    vertex.color.toArray(colors, i * 3);
    grassCoverage[i] = vertex.grassAmount;
  }
  return { normals: new THREE.BufferAttribute(normals, 3), colors, grassCoverage: new THREE.BufferAttribute(grassCoverage, 1) };
}

export function makeValleyConiferCrown() {
  const sides = 5;
  const rings = [[4.9, 3.5], [9.2, 6.3], [17.6, 3.4]];
  const vertices = [0, 6.3, 0];
  const tones = [.48];
  const indices = [];
  for (const [ring, [height, radius]] of rings.entries()) {
    for (let side = 0; side < sides; side++) {
      const angle = (side + ring * .19) * Math.PI * 2 / sides;
      const reach = radius * (.83 + .30 * noise(side * .71, ring * .86));
      vertices.push(Math.cos(angle) * reach, height + (noise(ring + 11, side) - .5) * 2.5,
        Math.sin(angle) * reach);
      tones.push(.48 + ring * .12 + .37 * noise(side + 18, ring));
    }
  }
  const tip = vertices.length / 3;
  vertices.push(.62, 29.4, -.36);
  tones.push(1.08);
  for (let side = 0; side < sides; side++) {
    const next = (side + 1) % sides;
    indices.push(0, side + 1, next + 1);
    for (let ring = 0; ring < rings.length - 1; ring++) {
      const a = 1 + ring * sides + side, b = 1 + ring * sides + next;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
    indices.push(tip - sides + side, tip, tip - sides + next);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tones.flatMap(tone => [tone, tone, tone]), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
