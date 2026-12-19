const lake = { x: 2820, z: 14200, radiusX: 480, radiusZ: 950, level: 106 };
export const southdellLakeLevel = lake.level;
export const southdellLakeCenter = [lake.x, lake.level, lake.z];
export const southdellBridgeZ = 12100;

const streamRoutes = [
  [
    [4220, 12780, 590, 12], [3900, 13020, 460, 34], [3550, 13060, 352, 45],
    [3280, 13240, 276, 50], [3130, 13550, 181, 51], [2930, 13780, lake.level, 57]
  ],
  [
    [4280, 15380, 480, 12], [3990, 15190, 427, 32], [3700, 15325, 369, 41],
    [3410, 15260, 305, 48], [3160, 15060, 206, 52], [3070, 14860, 145, 57],
    [2900, 14750, lake.level, 62]
  ],
  [
    [2730, 14720, lake.level, 66], [2640, 15290, lake.level, 67], [2290, 15650, 86, 63],
    [2380, 16140, 68, 62], [1990, 16270, 56, 67], [1750, 16590, 42, 63],
    [1830, 16920, 31, 59], [1550, 17360, 23, 60], [1330, 17500, 21, 68],
    [1080, 17290, 20.8, 65], [920, 17580, 20.5, 65], [1040, 17910, 20.2, 63],
    [760, 18180, 19.8, 72], [850, 18540, 19.4, 72], [665, 18765, 19, 78],
    [535, 18940, 18.25, 78]
  ],
  [
    [2710, 13520, lake.level, 55], [2520, 13388, lake.level, 57], [2280, 13290, 84, 60],
    [2070, 13320, 32, 62], [1820, 13500, 26, 60], [1570, 13620, 24, 63],
    [1360, 13785, 23, 64], [1110, 13970, 21, 62], [965, 14070, 18.6, 66],
    [823, 14130, 18.25, 72]
  ]
];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.max(0, Math.min(1, t));
const smoothstep = t => t * t * (3 - 2 * t);

function curvedCoordinate(a, b, c, d, t) {
  return b + .5 * t * ((c - a) + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function sampleStream(route) {
  const samples = [];
  for (let i = 0; i < route.length - 1; i++) {
    const prev = route[Math.max(0, i - 1)];
    const start = route[i];
    const end = route[i + 1];
    const next = route[Math.min(i + 2, route.length - 1)];
    const count = Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 75);
    for (let step = 0; step < count; step++) {
      const t = step / count;
      samples.push([
        curvedCoordinate(prev[0], start[0], end[0], next[0], t),
        curvedCoordinate(prev[1], start[1], end[1], next[1], t),
        lerp(start[2], end[2], t),
        lerp(start[3], end[3], t)
      ]);
    }
  }
  samples.push(route.at(-1));
  return samples;
}

export const southdellStreams = streamRoutes.map(sampleStream);

function shoreRadius(angle) {
  return 1 + .09 * Math.sin(3 * angle + .8) + .045 * Math.cos(5 * angle - .5);
}

export const southdellLakeShore = Array.from({ length: 64 }, (_, i) => {
  const angle = 2 * Math.PI * i / 64;
  const radius = shoreRadius(angle);
  return [
    lake.x + lake.radiusX * radius * Math.cos(angle),
    lake.z + lake.radiusZ * radius * Math.sin(angle)
  ];
});

function lakeDistance(x, z) {
  const dx = (x - lake.x) / lake.radiusX;
  const dz = (z - lake.z) / lake.radiusZ;
  return Math.hypot(dx, dz) / shoreRadius(Math.atan2(dz, dx));
}

export function isSouthdellLake(x, z, margin = 0) {
  return lakeDistance(x, z) <= 1 - margin;
}

export function southdellWaterSurface(x, z, streamLevel) {
  const shoreBlend = smoothstep(clamp01((lakeDistance(x, z) - .99) / .17));
  return lerp(lake.level - .6, streamLevel, shoreBlend);
}

export function southdellReflectionBlend(x,z) {
  return 1-smoothstep(clamp01((lakeDistance(x,z)-1.04)/.43));
}

const streamSegments = southdellStreams.flatMap(stream => stream.slice(1).map((end, i) => {
  const start = stream[i];
  const dx = end[0] - start[0], dz = end[1] - start[1];
  return { start, end, dx, dz, lengthSquared: dx * dx + dz * dz };
}));

function nearestStream(x, z, reach) {
  let closestDistance = Infinity, level = 0, width = 0;
  for (const { start, end, dx, dz, lengthSquared } of streamSegments) {
    const offsetX = x - start[0], offsetZ = z - start[1];
    if (Math.abs(offsetX) > reach || Math.abs(offsetZ) > reach) continue;
    const t = clamp01((offsetX * dx + offsetZ * dz) / lengthSquared);
    const distance = Math.hypot(offsetX - t * dx, offsetZ - t * dz);
    if (distance >= closestDistance) continue;
    closestDistance = distance;
    level = lerp(start[2], end[2], t);
    width = lerp(start[3], end[3], t);
  }
  return { distance: closestDistance, level, width };
}

export function southdellShoreWaveStrength(x,z) {
  const {distance,width}=nearestStream(x,z,250);
  return smoothstep(clamp01((distance-width*.88)/75));
}

function nearSouthdellWater(x, z) {
  return x > 265 && x < 4600 && z > 12300 && z < 19300;
}

export function shapeSouthdellWaterTerrain(x, z, height) {
  if (!nearSouthdellWater(x, z)) return height;

  const shore = lakeDistance(x, z);
  const lakeBlend = 1 - smoothstep(clamp01((shore - 1.04) / .75));
  const lakeBed = lake.level + Math.max(-24, Math.min(30, (shore - 1) * 115));
  const bank = lerp(height, lakeBed, lakeBlend);
  const { distance, level, width } = nearestStream(x, z, 300);
  const channelBlend = 1 - smoothstep(clamp01((distance - width - 35) / 125));
  if (channelBlend === 0) return bank;
  const channelBed = southdellWaterSurface(x, z, level) - 10 + Math.max(0, distance - width - 25) * .55;
  return lerp(bank, Math.min(bank, channelBed), channelBlend);
}

export function nearSouthdellWaterBank(x, z) {
  if (!nearSouthdellWater(x, z)) return false;
  if (lakeDistance(x, z) < 1.09) return true;
  const { distance, width } = nearestStream(x, z, 160);
  return distance < width + 18;
}
