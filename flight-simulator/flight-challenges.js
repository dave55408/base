import { AIRPORT, GROUND_CLEARANCE, runwayAt } from './flight.js';

const radians = Math.PI / 180;
export const courseHangar = { x: -475, z: AIRPORT.z + 230, doorOffset: 26, doorHalfWidth: 12 };
const takeoffFlaps = setting => setting === 0 || setting === -15;

export const obstacleGates = [
  { label: 'Warm-up gate', x: -1170, y: 84, z: 1700, radius: 30, heading: 0 },
  { label: 'Descending turn', x: -1073, y: 56, z: 1277, radius: 24, heading: 45 * radians },
  { label: 'Hangar lineup', x: -840, y: 35, z: courseHangar.z, radius: 12, heading: Math.PI / 2 },
  { label: 'Fly through Hangar 01', x: courseHangar.x, y: 28, z: courseHangar.z, radius: 6, heading: Math.PI / 2,
    planes: [-courseHangar.doorOffset, 0, courseHangar.doorOffset] },
  { label: 'Climb-out', x: 100, y: 59, z: 1180, radius: 28, heading: Math.PI / 2 },
  { label: 'Buzz the tower', x: -458, y: 69, z: AIRPORT.z + 50, radius: 12, heading: -Math.PI / 2 },
];
const hoopPoints = 12;
const landingPoints = 18;

export const flightChallenges = [
  {
    id: 'touch-and-go', challenge: true, airport: AIRPORT, title: 'Touch-and-Go',
    description: 'Land at Cloudrest, reset the flaps while rolling, and take off again.',
    intro: 'You are lined up on final for Runway 36 with landing flaps. Land, raise the flaps to 15° or 0° while rolling, then add full power and climb away.',
    goal: 'Stay on the runway and take off again without stopping.',
    bonusRule: 'Score for a smooth touchdown and for lifting off within 18 seconds.',
    documentTitle: 'Touch-and-Go score',
    approach: { eastOffset: 0, zOffset: 1240, altitude: 48, speed: 29, heading: 0, flaps: -30, verticalSpeed: -1.8, throttle: .34 },
  },
  {
    id: 'obstacle-course', challenge: true, airport: AIRPORT, title: 'Obstacle Course',
    description: 'Fly six hoops in order, including the hangar and tower, then land at Cloudrest.',
    intro: 'Follow the six numbered hoops. Approach Hangar 01 from the west with your wings level and fly through both doors. Make a wide turn to buzz the tower, then line up with the Cloudrest runway for your final landing.',
    goal: 'Earn 12 points per hoop and 18 points for landing at Cloudrest after the last hoop.',
    bonusRule: 'Earn up to 10 bonus points by finishing within 220 seconds.',
    documentTitle: 'Obstacle Course score',
    approach: { eastOffset: -870, zOffset: 1100, altitude: 64, speed: 32, heading: 0 },
  },
];

function score(state, rows, detail, completed = true) {
  return { rows, score: rows.reduce((total, row) => total + row.points, 0), time: state.time, distance: state.distance, detail, completed };
}

function createTouchAndGo(mission) {
  let touchdown, liftoff, configured = false, finished = false;
  function finish(state, detail, departed = false) {
    finished = true;
    const completed = departed && configured;
    return score(state, [
      { label: 'Runway touchdown', points: touchdown ? 25 : 0, max: 25 },
      { label: 'Smooth touchdown', points: touchdown && touchdown.sink <= 350 / 196.85 ? 10 : 0, max: 10 },
      { label: 'Flaps reset while rolling', points: configured ? 15 : 0, max: 15 },
      { label: 'Departure without stopping', points: departed ? 40 : 0, max: 40 },
      { label: 'Liftoff within 18 seconds', points: completed && liftoff - touchdown.time <= 18 ? 10 : 0, max: 10 },
    ], detail, completed);
  }
  return {
    mission,
    fail(state) { return finish(state, state.reason); },
    get progress() { return touchdown ? liftoff === undefined ? 'TOUCHDOWN / KEEP ROLLING' : 'CLIMB OUT' : 'FINAL / RUNWAY 36'; },
    get tip() {
      if (!touchdown) return 'Stay on the centerline and flare gently for touchdown.';
      if (liftoff !== undefined) return 'Keep climbing to finish the touch-and-go.';
      return configured ? 'Add full power and rotate gently. Keep rolling.' : 'Raise flaps to 15° or 0° and add power without stopping.';
    },
    update(state) {
      if (finished || state.mode !== 'playing' || state.paused) return null;
      if (!touchdown) {
        if (!state.onGround || state.landingAirport !== mission.airport.id || !state.touchdown) return null;
        touchdown = { sink: state.touchdown.sink, time: state.time, flaps: state.flapSetting };
      }
      if (state.onGround) {
        if (liftoff !== undefined) return finish(state, 'The airplane touched down again before climbing away.');
        if (state.groundSpeed <= .5) return finish(state, 'The airplane stopped before taking off again.');
        if (runwayAt(state.x, state.z) !== mission.airport) return finish(state, 'The airplane left the runway before takeoff.');
        configured ||= takeoffFlaps(state.flapSetting) && state.flapSetting > touchdown.flaps;
      } else {
        liftoff ??= state.time;
        if (state.time - liftoff >= 2 && state.y >= mission.airport.elevation + GROUND_CLEARANCE + 8) {
          return finish(state, configured ? 'Touch-and-go complete.' : 'You took off again. Reset the flaps while rolling to complete the maneuver.', true);
        }
      }
      return null;
    },
  };
}

function crossesGate(from, to, gate, offset) {
  const nx = Math.sin(gate.heading), nz = -Math.cos(gate.heading);
  const a = (from.x - gate.x) * nx + (from.z - gate.z) * nz - offset;
  const b = (to.x - gate.x) * nx + (to.z - gate.z) * nz - offset;
  if (a >= 0 || b < 0) return false;
  const fraction = -a / (b - a);
  const x = from.x + (to.x - from.x) * fraction - gate.x;
  const z = from.z + (to.z - from.z) * fraction - gate.z;
  const y = from.y + (to.y - from.y) * fraction - gate.y;
  return Math.hypot(x * -nz + z * nx, y) <= gate.radius;
}

function createObstacleCourse(mission) {
  let cleared = 0, plane = 0, prior, landingsAtLastHoop, completed = false;
  function finish(state, detail) {
    const timeBonus = !completed || state.time > 220 ? 0 : state.time <= 180 ? 10 : 5;
    return score(state, [
      { label: 'Hoops flown in order', points: cleared * hoopPoints, max: obstacleGates.length * hoopPoints },
      { label: 'Cloudrest landing', points: completed ? landingPoints : 0, max: landingPoints },
      { label: 'Time bonus', points: timeBonus, max: 10 },
    ], detail, completed);
  }
  return {
    mission,
    fail(state) { return finish(state, state.reason); },
    get cleared() { return cleared; },
    get gate() { return obstacleGates[cleared]; },
    get progress() { return `TASKS ${cleared + Number(completed)} / ${obstacleGates.length + 1}`; },
    get tip() {
      const gate = obstacleGates[cleared];
      if (gate) return `Hoop ${cleared + 1} · ${gate.label}.`;
      return completed ? 'Obstacle Course complete.' : 'Task 7 · Land on the Cloudrest runway to finish.';
    },
    update(state) {
      if (completed || state.mode !== 'playing' || state.paused) return null;
      if (cleared === obstacleGates.length) {
        if (!state.onGround || !(state.landings > landingsAtLastHoop) || state.landingAirport !== mission.airport.id) return null;
        completed = true;
        return finish(state, 'All six hoops cleared and safely back on the Cloudrest runway.');
      }
      const from = prior;
      prior = { x: state.x, y: state.y, z: state.z };
      if (!from || state.onGround) { plane = 0; return null; }
      const gate = obstacleGates[cleared], planes = gate.planes ?? [0];
      if (plane && state.x <= gate.x + planes[0]) plane = 0;
      while (plane < planes.length && crossesGate(from, state, gate, planes[plane])) plane++;
      if (plane < planes.length) return null;
      plane = 0;
      if (++cleared === obstacleGates.length) landingsAtLastHoop = state.landings;
      return null;
    },
  };
}

export const createChallengeRun = mission => mission.id === 'touch-and-go' ? createTouchAndGo(mission) : createObstacleCourse(mission);
