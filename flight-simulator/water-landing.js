import { isSouthdellLake, southdellLakeCenter, southdellLakeLevel } from './southdell-water.js';

export const WATER_LANDING_ID = 'water-landing';
export const FLOAT_CLEARANCE = 2.16;
export const FLOAT_HALF_SPAN = 1.51;
export const FLOAT_LAKE_DATUM = southdellLakeLevel + FLOAT_CLEARANCE;
export const FLOAT_TAXI_SPEED = 8;
export const lakeWindHeading = Math.PI / 4;
const lakeWindSpeed = 3.087;
export const lakeWindHud = 'WIND NE / 6 KT';
export const lakeWind = { x: -lakeWindSpeed * Math.sin(lakeWindHeading), y: 0, z: lakeWindSpeed * Math.cos(lakeWindHeading) };
export const lakeApproach = { x: 2410, z: 13655, altitude: 60, speed: 30, heading: 186 * Math.PI / 180, flaps: -15, verticalSpeed: 0 };
export const lakeTarget = { x: southdellLakeCenter[0], y: southdellLakeLevel, z: southdellLakeCenter[2] };
export const lakeDock = { x: 2457, z: 14200, radius: 8, shoreX: 2396, endX: 2446, length: 28, cabinX: 2338, cabinZ: 14216 };
export const lakeScout = { x: lakeDock.shoreX - 9, z: lakeDock.z - 9, range: 115 };
export const lakeHazards = [
  { kind: 'moored skiff', x: 2590, z: 14585, radius: 5 },
  { kind: 'floating log', x: 3070, z: 14305, radius: 5 },
  { kind: 'buoy', x: 2735, z: 14755, radius: 1.3 },
  { kind: 'buoy', x: 2950, z: 14755, radius: 1.3 },
];

export function lakeObstructionAt(x, z) {
  const dock = lakeDock;
  if (x > dock.shoreX - 1.5 && x < dock.endX + 2 && Math.abs(z - dock.z) < dock.length / 2 + 1.5) return 'dock';
  return lakeHazards.find(hazard => Math.hypot(hazard.x - x, hazard.z - z) < hazard.radius + 1.6)?.kind;
}

export function floatWaterAt(x, z, terrain) {
  return terrain < southdellLakeLevel - .25 && isSouthdellLake(x, z, .009);
}
