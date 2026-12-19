import { isSouthdellLake, southdellLakeCenter, southdellLakeLevel } from './southdell-water.js';

export const WATER_LANDING_ID = 'water-landing';
export const FLOAT_KEEL_DEPTH = 2.81;
// Bow, chine and planing-step stations shared by the hull mesh and water spray.
export const FLOAT_HULL_STATIONS = [
  [-3.62, .035, -1.91, -2.05], [-3.35, .23, -1.87, -2.20],
  [-2.78, .35, -1.88, -2.45], [-1.95, .39, -1.89, -2.70],
  [-.7, .40, -1.89, -FLOAT_KEEL_DEPTH + .04], [.34, .39, -1.90, -FLOAT_KEEL_DEPTH],
  [.37, .39, -1.90, -FLOAT_KEEL_DEPTH + .20], [1.20, .35, -1.91, -2.61],
  [2.20, .26, -1.92, -2.46], [2.86, .12, -1.96, -2.23], [2.99, .035, -2.00, -2.12],
];
export const FLOAT_WHEEL_EXTENSION = .36;
export const FLOAT_WHEELS = [
  {name:'nose', radius:.13, width:.09, outboard:0, hingeY:-2.04, hingeZ:-3.13, axleOffsetZ:-.17, fold:-1.58},
  {name:'main', radius:.23, width:.15, outboard:.21, hingeY:-2.46, hingeZ:.19, axleOffsetZ:.04, fold:1.52},
];
export const FLOAT_CLEARANCE = 2.16;
// Resting draft is 0.40 m at the forward keel station (z = -1.95 m)
// and 0.40 m at the aft keel station (z = 1.20 m).
export const FLOAT_REST_CLEARANCE = 2.24321;
export const FLOAT_REST_PITCH = .02856;
export const FLOAT_HALF_SPAN = 1.51;
export const FLOAT_LAKE_DATUM = southdellLakeLevel + FLOAT_CLEARANCE;
export const FLOAT_TAXI_SPEED = 8;

export const FLOAT_STEP_SPEED = 12;
export const DC3_FLOAT_STEP_SPEED = 19;
export const GOONEY_FLOAT_STEP_SPEED = 21;
const dc3FloatHeightOffset = .42;
const gooneyFloatHeightScale=1.68,gooneyFloatHeightOffset=.42;

function pistonWaterTakeoff(phase,speed,pull,{stepSpeed=FLOAT_STEP_SPEED,rotationSpeed=23,
  pitchTravel=.15,clearanceScale=1,clearanceOffset=0}={}){
  const scaledSpeed=speed*FLOAT_STEP_SPEED/stepSpeed;
  const clearance=height=>height*clearanceScale+clearanceOffset;
  const onStep = phase === 'water-step' && scaledSpeed >= FLOAT_STEP_SPEED - 2;
  const overHump = phase === 'water-hump' && speed >= stepSpeed && pull <= .2;
  if (onStep || overHump) {
    const rotating = speed >= rotationSpeed && pull > .15;
    const pitch = rotating ? .04 + pitchTravel * pull : .006 + .012 * pull;
    return {
      phase: 'water-step', pitch, rotating,
      clearance: clearance(rotating ? 2.70 + .8 * (pitch - .04) : 2.65),
      resistance: .20 + .00065 * scaledSpeed ** 2,
    };
  }
  if (phase === 'water-hump' || (scaledSpeed >= 4 && pull >= .25)) {
    const loading = Math.min(speed / stepSpeed, 1);
    const backPressure = Math.max(0, pull);
    return {
      phase: 'water-hump', pitch: .08 + .06 * backPressure,
      clearance: clearance(2.14 + .09 * backPressure),
      resistance: .62 + .45 * loading + .0015 * scaledSpeed ** 2,
    };
  }
  return {phase:'water-taxi',pitch:.035,clearance:clearance(FLOAT_REST_CLEARANCE),
    resistance:.4+.008*scaledSpeed**2};
}

export function cessnaWaterTakeoff(phase,speed,pull){
  return pistonWaterTakeoff(phase,speed,pull);
}

export function dc3WaterTakeoff(phase,speed,pull,rotationSpeed){
  return pistonWaterTakeoff(phase,speed,pull,{stepSpeed:DC3_FLOAT_STEP_SPEED,
    rotationSpeed,pitchTravel:.19,clearanceScale:1.68,clearanceOffset:.15-dc3FloatHeightOffset});
}

export function gooneyWaterTakeoff(phase,speed,pull,rotationSpeed){
  return pistonWaterTakeoff(phase,speed,pull,{stepSpeed:GOONEY_FLOAT_STEP_SPEED,
    rotationSpeed,pitchTravel:.19,clearanceScale:gooneyFloatHeightScale,clearanceOffset:-gooneyFloatHeightOffset});
}

export function floatRestBlend(speed) {
  const taxi = Math.min(1, speed / 4);
  return 1 - taxi * taxi * (3 - 2 * taxi);
}

export const FLOAT_PROFILES = Object.freeze({
  cessna:Object.freeze({halfSpan:FLOAT_HALF_SPAN,clearance:FLOAT_CLEARANCE,restOffset:FLOAT_REST_CLEARANCE-FLOAT_CLEARANCE,restPitch:FLOAT_REST_PITCH,heightScale:1,lengthScale:1,offsetZ:0,dragCoefficient:.023,wheelDragCoefficient:.012}),
  jet:Object.freeze({halfSpan:2.42,clearance:3.03,restOffset:0,heightScale:1.34,lengthScale:1.60,offsetZ:.20,dragCoefficient:.035,wheelDragCoefficient:.017}),
  dc3:Object.freeze({halfSpan:2.85,clearance:4.02-dc3FloatHeightOffset,restOffset:-.10,restPitch:.025,
    heightScale:1.65,lengthScale:2.04,offsetY:dc3FloatHeightOffset,offsetZ:-.30,dragCoefficient:.029,wheelDragCoefficient:.010}),
  gooney:Object.freeze({halfSpan:3.70,clearance:FLOAT_CLEARANCE*gooneyFloatHeightScale-gooneyFloatHeightOffset,
    restOffset:(FLOAT_REST_CLEARANCE-FLOAT_CLEARANCE)*gooneyFloatHeightScale,restPitch:.018,
    heightScale:gooneyFloatHeightScale,lengthScale:2.62,offsetY:gooneyFloatHeightOffset,offsetZ:-.25,
    dragCoefficient:.014,wheelDragCoefficient:.004,mass:1450}),
});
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
