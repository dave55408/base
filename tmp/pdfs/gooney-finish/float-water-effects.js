import * as THREE from './vendor/three.module.js';
import { FLOAT_HALF_SPAN, FLOAT_HULL_STATIONS, FLOAT_PROFILES } from './water-landing.js';
import { southdellLakeCenter, southdellLakeLevel, southdellLakeShore } from './southdell-water.js';
import { lakeWavePhases, lakeWindDirection } from './lake-surface-ripples.js';

function makeSubsurfaceWater(water) {
  const depth = southdellLakeLevel - 1.12;
  const positions = [southdellLakeCenter[0], depth, southdellLakeCenter[2]];
  const indices = [];
  const points = southdellLakeShore.length;
  for (let i = 0; i < points; i++) {
    const [x, z] = southdellLakeShore[i];
    positions.push(x, depth, z);
    indices.push(0, 1 + (i + 1) % points, 1 + i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = water.material.clone();
  material.color = water.material.color;
  material.transparent = false;
  material.vertexColors = false;
  const subsurface = new THREE.Mesh(geometry, material);
  subsurface.name = 'Water beneath the floats';
  subsurface.visible = false;
  return subsurface;
}

export function createFloatWaterEffects(scene, water, lakeWaveTime) {
  const subsurface = makeSubsurfaceWater(water);
  scene.add(subsurface);
  const center = new THREE.Vector2(), forward = new THREE.Vector2(0, -1);
  const clarity = { value: 0 };
  const reflections = { value: 0 };
  let profile=FLOAT_PROFILES.cessna;
  const floatDimensions={value:new THREE.Vector3(profile.halfSpan,profile.lengthScale,1)};
  const reflectedHorizon = new THREE.Color(), reflectedZenith = new THREE.Color();
  water.material.onBeforeCompile = shader => {
    shader.uniforms.floatWaterCenter = { value: center };
    shader.uniforms.floatWaterForward = { value: forward };
    shader.uniforms.floatWaterDimensions = floatDimensions;
    shader.uniforms.floatWaterClarity = clarity;
    shader.uniforms.floatWaterLevel = { value: southdellLakeLevel };
    shader.uniforms.valleyLakeReflection = reflections;
    shader.uniforms.valleyLakeHorizon = { value: reflectedHorizon };
    shader.uniforms.valleyLakeZenith = { value: reflectedZenith };
    shader.uniforms.lakeWaveTime = lakeWaveTime;
    shader.uniforms.lakeWindDirection = { value: lakeWindDirection };
    shader.vertexShader = 'attribute float valleyLakeVertex;\nvarying float valleyLakeMask;\nvarying vec3 floatWaterWorld;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloatWaterWorld=(modelMatrix*vec4(transformed,1.0)).xyz;\nvalleyLakeMask=valleyLakeVertex;');
    shader.fragmentShader = `
      varying vec3 floatWaterWorld;
      uniform vec2 floatWaterCenter, floatWaterForward;
      varying float valleyLakeMask;
      uniform vec3 valleyLakeHorizon, valleyLakeZenith;
      uniform float valleyLakeReflection;
      uniform float lakeWaveTime;
      uniform vec2 lakeWindDirection;
      uniform vec3 floatWaterDimensions;
      uniform float floatWaterClarity, floatWaterLevel;
      float floatFootprint(vec2 offset) {
        float besideFloat=abs(abs(offset.x)-floatWaterDimensions.x)/floatWaterDimensions.z;
        return (1.0-smoothstep(0.35,0.73,besideFloat))*(1.0-smoothstep(3.22,4.03,abs(offset.y)/floatWaterDimensions.y));
      }
    ` + lakeWavePhases + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec2 floatWaterPosition=floatWaterWorld.xz;
      vec2 offset=floatWaterPosition-floatWaterCenter;
      vec2 right=vec2(-floatWaterForward.y,floatWaterForward.x);
      vec2 surface=vec2(dot(offset,right),dot(offset,floatWaterForward));
      // Project the underwater parts onto the surface from the actual viewing angle.
      vec2 raySlope=(floatWaterPosition-cameraPosition.xz)/max(0.3,cameraPosition.y-floatWaterLevel);
      raySlope/=max(1.0,length(raySlope)/8.0);
      vec2 slope=vec2(dot(raySlope,right),dot(raySlope,floatWaterForward));
      float oppositeX=(surface.x+floatWaterDimensions.x);
      float sameX=(surface.x-floatWaterDimensions.x);
      float invSlope=1.0/(slope.x*slope.x+0.00001);
      float portDepth=clamp(-oppositeX*slope.x*invSlope,0.0,0.82);
      float starboardDepth=clamp(-sameX*slope.x*invSlope,0.0,0.82);
      float localClarity=max(floatFootprint(surface),floatFootprint(surface+slope*0.82));
      localClarity=max(localClarity,floatFootprint(surface+slope*portDepth));
      localClarity=max(localClarity,floatFootprint(surface+slope*starboardDepth));
      float reflectionWeight=valleyLakeReflection*valleyLakeMask;
      if(reflectionWeight>0.001) {
        outgoingLight-=reflectedLight.directSpecular*reflectionWeight*0.72;
        vec3 toEye=normalize(cameraPosition-floatWaterWorld);
        vec2 phase=lakeWindPhases(lakeWindCoordinates(floatWaterPosition));
        vec2 resolved=1.0-smoothstep(vec2(0.15),vec2(0.52),fwidth(phase));
        vec2 slope=cos(phase*6.2831853)*resolved*vec2(0.026,0.013);
        vec2 crosswind=vec2(lakeWindDirection.y,-lakeWindDirection.x);
        vec2 tilt=lakeWindDirection*(slope.x+slope.y)+crosswind*slope.y*0.25;
        vec3 rippleNormal=normalize(vec3(tilt.x,1.0,tilt.y));
        vec3 reflectionRay=reflect(-toEye,rippleNormal);
        float elevation=max(0.0,reflectionRay.y);
        float facing=clamp(dot(toEye,rippleNormal),0.0,1.0);
        float fresnel=0.018+0.982*pow(1.0-facing,4.2);
        vec3 skyColor=mix(valleyLakeHorizon,valleyLakeZenith,pow(elevation,0.70));
        vec2 cloudSample=floatWaterPosition*0.0032+reflectionRay.xz*(3.4/max(0.10,elevation));
        float billows=sin(cloudSample.x*0.73+0.8)*cos(cloudSample.y*0.66)
          +0.44*sin(dot(cloudSample,vec2(1.53,-1.17)));
        float cloud=smoothstep(0.2,1.1,billows);
        skyColor=mix(skyColor,valleyLakeHorizon,cloud*0.28);
        outgoingLight=mix(outgoingLight,skyColor*0.67,
          reflectionWeight*fresnel*(1.0-0.66*floatWaterClarity*localClarity));
      }
      diffuseColor.a*=1.0-floatWaterClarity*localClarity;
      #include <opaque_fragment>`);
  };

  const sprayCapacity = 224;
  const spray = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.12, 0),
    new THREE.MeshBasicMaterial({ color: 0xdbf5f5, transparent: true, opacity: .83, depthWrite: false }), sprayCapacity);
  spray.name = 'Floatplane spray';
  spray.frustumCulled = false;
  spray.renderOrder = 2;
  spray.count = 0;
  spray.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(spray);

  const maxRipples = 50, bowRippleCount = 4, segments = 12;
  const rippleCapacity = maxRipples + bowRippleCount;
  const wakeGeometry = new THREE.BufferGeometry();
  const wakePositions = new THREE.Float32BufferAttribute(new Float32Array(rippleCapacity * segments * 6), 3);
  const wakeColors = new THREE.Float32BufferAttribute(new Float32Array(rippleCapacity * segments * 8), 4);
  wakePositions.setUsage(THREE.DynamicDrawUsage);
  wakeColors.setUsage(THREE.DynamicDrawUsage);
  wakeGeometry.setAttribute('position', wakePositions);
  wakeGeometry.setAttribute('color', wakeColors);
  wakeGeometry.setDrawRange(0, 0);
  const wake = new THREE.LineSegments(wakeGeometry,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  wake.name = 'Floatplane trailing ripples';
  wake.frustumCulled = false;
  wake.renderOrder = 2;
  scene.add(wake);

  const pose = new THREE.Object3D();
  const droplets = [];
  const ripples = [];
  let impact = null;
  let nextRipple = 0, bowIntensity = 0, sprayCarry = 0;
  let seed = 86261;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function addSplash(contact) {
    impact = contact;
    droplets.length = 0;
    const sine = Math.sin(contact.heading), cosine = Math.cos(contact.heading);
    const intensity = THREE.MathUtils.clamp(.72 + contact.sink * .24 + contact.speed * .011, .85, 1.8);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 48; i++) {
        const lateral = side * profile.halfSpan + (random() - .5) * .72;
        const aft = (random() - .65) * 4 * profile.lengthScale + profile.offsetZ;
        const outward = side * (.65 + 2.55 * random()) * intensity;
        const back = (1.5 + 4.5 * random()) * intensity;
        droplets.push({
          x: contact.x + cosine * lateral - sine * aft, level: contact.level,
          z: contact.z + sine * lateral + cosine * aft,
          vx: cosine * outward - sine * back, vz: sine * outward + cosine * back,
          vy: (1.2 + 3.7 * random()) * intensity,
          size: .34 + random() * 1.15, age: 0, delay: random() * .24
        });
      }
    }
  }

  function emitTakeoffSpray(state, dt) {
    const speed = state.waterSpeed ?? state.groundSpeed;
    const level = state.waterLevel ?? southdellLakeLevel;
    const sinPitch = Math.sin(state.pitch), cosPitch = Math.cos(state.pitch);
    const sources = [];
    for (const [z, width, top, bottom] of FLOAT_HULL_STATIONS) {
      const waterline = (level - state.y + z * sinPitch) / cosPitch;
      if (waterline <= bottom || waterline >= top + .035) continue;
      // Intersect the waterline with the outboard face of this hull section.
      const chine = top + (bottom - top) * .75;
      const edge = [
        [0, bottom], [.78 * width, chine], [width, chine + .07],
        [.93 * width, top], [0, top + .035],
      ];
      const index = edge.findIndex(([, y]) => y >= waterline);
      const [lowerX, lowerY] = edge[index - 1];
      const [upperX, upperY] = edge[index];
      const offset = THREE.MathUtils.lerp(lowerX, upperX, (waterline - lowerY) / (upperY - lowerY));
      sources.push({ lateral: FLOAT_HALF_SPAN + offset, aft: z * cosPitch + waterline * sinPitch });
    }
    if (!sources.length) return;
    const sine = forward.x, cosine = -forward.y;
    sprayCarry += (24 + Math.min(speed, 30) * 2.2) * dt;
    const pairs = Math.floor(sprayCarry);
    sprayCarry -= pairs;
    for (let i = 0; i < pairs && droplets.length + 2 <= sprayCapacity; i++) {
      const { lateral, aft } = sources[Math.floor(random() * sources.length)];
      for (const side of [-1, 1]) {
        const x = side * (lateral + .02);
        const outward = side * (.45 + 1.85 * random());
        const back = 1.4 + speed * .16 + 2 * random();
        droplets.push({
          x: state.x + cosine * x - sine * aft, level,
          z: state.z + sine * x + cosine * aft,
          vx: cosine * outward - sine * back, vz: sine * outward + cosine * back,
          vy: 1.25 + speed * .085 + 1.15 * random(),
          size: .34 + .54 * random(), age: 0, delay: random() * dt,
        });
      }
    }
  }

  function advanceSpray(dt) {
    let visible = 0, remaining = 0;
    for (const drop of droplets) {
      drop.age += dt;
      const t = drop.age - drop.delay;
      if (t < 0) {
        droplets[remaining++] = drop;
        continue;
      }
      const height = drop.vy * t - 5.4 * t * t;
      if (height < 0) continue;
      droplets[remaining++] = drop;
      pose.position.set(drop.x + drop.vx * t, drop.level + .07 + height, drop.z + drop.vz * t);
      const size = drop.size * Math.max(.23, 1 - t * .51);
      pose.scale.set(size * .72, size * 1.28, size * .72);
      pose.updateMatrix();
      spray.setMatrixAt(visible++, pose.matrix);
    }
    spray.count = visible;
    if (visible) spray.instanceMatrix.needsUpdate = true;
    droplets.length = remaining;
  }

  function addRipples(state) {
    const sine = Math.sin(state.heading), cosine = Math.cos(state.heading);
    for (const side of [-1, 1]) {
      const lateral = side * profile.halfSpan;
      const stern = 3.18*profile.lengthScale+profile.offsetZ;
      if (ripples.length >= maxRipples) ripples.shift();
      ripples.push({
        x: state.x + cosine * lateral - sine * stern, z: state.z + sine * lateral + cosine * stern,
        sine, cosine, level: state.waterLevel, age: 0, distance: state.distance, strength: Math.min(1, .26 + state.waterSpeed / 12)
      });
    }
  }

  function writeRipple(vertex, x, z, level, sine, cosine, spread, reach, opacity) {
    for (let i = 0; i < segments; i++) {
      for (let end = 0; end <= 1; end++) {
        const t = (i + end) / segments;
        const angle = (t - .5) * Math.PI * .94;
        const lateral = Math.sin(angle) * spread;
        const aft = Math.cos(angle) * reach;
        wakePositions.setXYZ(vertex, x + cosine * lateral - sine * aft,
          level + .105, z + sine * lateral + cosine * aft);
        wakeColors.setXYZW(vertex++, .68, .88, .94, opacity * Math.sin(t * Math.PI) ** .6);
      }
    }
    return vertex;
  }

  function addBowRipples(vertex, state) {
    const sine = forward.x, cosine = -forward.y;
    const bow = 3.05*profile.lengthScale-profile.offsetZ;
    for (const side of [-1, 1]) {
      const float = side * profile.halfSpan;
      const x = state.x + cosine * float + sine * bow;
      const z = state.z + sine * float - cosine * bow;
      for (let i = 0; i < bowRippleCount / 2; i++) {
        const phase = (state.distance / 1.35 + i / 2) % 1;
        const spread = .24 + phase * .57;
        const reach = -.16 - phase * .64;
        const opacity = bowIntensity * (.55 + .45 * Math.sin(Math.PI * phase)) * (1 - .74 * phase);
        vertex = writeRipple(vertex, x, z, state.waterLevel, sine, cosine, spread, reach, opacity);
      }
    }
    return vertex;
  }

  function advanceWake(dt, state) {
    let vertex = 0;
    for (const ripple of ripples) {
      ripple.age += dt;
      if (ripple.age >= 3.2) continue;
      const fade = ripple.strength * .82 * (1 - ripple.age / 3.2) ** 1.55;
      const distanceBehind = Math.max(0, state.distance - ripple.distance);
      const spread = .11 + 2.9 * (1 - Math.exp(-distanceBehind / 18));
      const trail = .10 + ripple.age * .9;
      vertex = writeRipple(vertex, ripple.x, ripple.z, ripple.level, ripple.sine, ripple.cosine, spread, trail, fade);
    }
    while (ripples.length && ripples[0].age >= 3.2) ripples.shift();
    if (bowIntensity > .015) vertex = addBowRipples(vertex, state);
    wakeGeometry.setDrawRange(0, vertex);
    if (vertex) wakePositions.needsUpdate = wakeColors.needsUpdate = true;
  }

  function reset(previousImpact = null) {
    impact = previousImpact;
    nextRipple = bowIntensity = sprayCarry = 0;
    droplets.length = ripples.length = 0;
    clarity.value = 0;
    subsurface.visible = false;
    spray.count = 0;
    wakeGeometry.setDrawRange(0, 0);
  }

  function update(state, dt, enabled) {
    if (!enabled) return;
    const afloat = state.onGround && state.waterLevel !== null && state.mode === 'playing';
    const onLake = afloat && state.landingAirport === 'southdell-lake';
    clarity.value = onLake ? .62 : 0;
    subsurface.visible = onLake;
    center.set(state.x, state.z);
    forward.set(Math.sin(state.heading), -Math.cos(state.heading));
    if (state.waterImpact && state.waterImpact !== impact) addSplash(state.waterImpact);
    if (afloat && state.waterSpeed > .52) {
      nextRipple -= dt;
      if (nextRipple <= 0) {
        addRipples(state);
        nextRipple = THREE.MathUtils.clamp(1.3 / state.waterSpeed, .12, .4);
      }
    } else nextRipple = 0;
    const takingOff = afloat && (state.phase === 'water-hump' || state.phase === 'water-step');
    if (takingOff && dt > 0) emitTakeoffSpray(state, dt);
    else sprayCarry = 0;
    advanceSpray(dt);
    const bowTarget = afloat && !takingOff ? THREE.MathUtils.clamp((state.waterSpeed - .35) / 5, 0, .88) : 0;
    bowIntensity = THREE.MathUtils.damp(bowIntensity, bowTarget, 8, dt);
    advanceWake(dt, state);
  }
  function setReflection(amount, horizon, zenith) {
    reflections.value = amount;
    if (amount) { reflectedHorizon.set(horizon); reflectedZenith.set(zenith); }
  }
  function setProfile(next) {
    profile=next;
    floatDimensions.value.set(profile.halfSpan,profile.lengthScale,profile.halfSpan/FLOAT_PROFILES.cessna.halfSpan);
  }
  return { reset, update, setReflection, setProfile };
}
