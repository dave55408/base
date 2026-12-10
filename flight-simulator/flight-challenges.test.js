import test from 'node:test';
import assert from 'node:assert/strict';
import { trimForSpeed } from './aerodynamics.js';
import { AIRPORT, FlightModel, GROUND_CLEARANCE, terrainHeight } from './flight.js';
import { createChallengeRun, flightChallenges, obstacleGates } from './flight-challenges.js';

const [touchAndGo, obstacleCourse] = flightChallenges;
const rolling = {
  mode: 'playing', paused: false, onGround: true, groundSpeed: 26,
  x: AIRPORT.x, z: AIRPORT.z + 340, y: 22.3, time: 24, distance: 700,
  landingAirport: AIRPORT.id, touchdown: { sink: 1.2 }, flapSetting: -30,
};

test('touch-and-go scores a landing, flap reset while rolling, and sustained takeoff', () => {
  const run = createChallengeRun(touchAndGo);
  assert.equal(run.update({ ...rolling, onGround: false }), null);
  assert.equal(run.update(rolling), null);
  assert.equal(run.update({ ...rolling, flapSetting: -15, time: 26 }), null);
  assert.equal(run.update({ ...rolling, flapSetting: -15, time: 30, onGround: false }), null);
  const result = run.update({ ...rolling, flapSetting: -15, time: 33, onGround: false, y: 33 });
  assert.equal(result.completed, true);
  assert.equal(result.score, 100);
});

test('a stop or a lift-off without reconfiguring does not complete the maneuver', () => {
  const stopped = createChallengeRun(touchAndGo);
  stopped.update(rolling);
  const stopResult = stopped.update({ ...rolling, groundSpeed: 0, flapSetting: -15 });
  assert.equal(stopResult.completed, false);
  assert.equal(stopResult.rows.find(row => row.max === 40).points, 0);
  const noFlaps = createChallengeRun(touchAndGo);
  noFlaps.update(rolling);
  noFlaps.update({ ...rolling, time: 30, onGround: false });
  const flapResult = noFlaps.update({ ...rolling, time: 34, onGround: false, y: 35 });
  assert.equal(flapResult.completed, false);
  assert.equal(flapResult.rows.find(row => row.max === 15).points, 0);
});

test('the course requires directional hoops, both hangar doors, and a new Cloudrest landing', () => {
  const run = createChallengeRun(obstacleCourse);
  const cross = (gate, offset, y = gate.y) => run.update({
    ...rolling, onGround: false, landings: 1, time: 105, y,
    x: gate.x + Math.sin(gate.heading) * offset, z: gate.z - Math.cos(gate.heading) * offset,
  });
  assert.equal(run.update({ ...rolling, landings: 1 }), null);
  cross(obstacleGates[1], -40);
  cross(obstacleGates[1], 40);
  cross(obstacleGates[0], 40);
  cross(obstacleGates[0], -40);
  assert.equal(run.cleared, 0);
  cross(obstacleGates[0], 40, obstacleGates[0].y + 80);
  assert.equal(run.cleared, 0);
  let result;
  for (const gate of obstacleGates) {
    cross(gate, -40);
    if (gate.planes) {
      cross(gate, 3);
      assert.equal(run.cleared, 3);
    }
    result = cross(gate, 40);
  }
  assert.equal(run.cleared, 6);
  assert.equal(result, null);
  assert.equal(run.progress, 'TASKS 6 / 7');
  assert.match(run.tip, /Land on the Cloudrest runway/);
  assert.equal(run.update({ ...rolling, landings: 1 }), null);
  assert.equal(run.update({ ...rolling, landings: 2, landingAirport: 'ridgeview' }), null);
  assert.equal(run.update({ ...rolling, landings: 2, onGround: false }), null);
  result = run.update({ ...rolling, landings: 3, time: 160 });
  assert.equal(result.completed, true);
  assert.equal(result.score, 100);
  assert.deepEqual(result.rows[1], { label: 'Cloudrest landing', points: 18, max: 18 });
  assert.equal(run.progress, 'TASKS 7 / 7');
  assert.equal(run.update({ ...rolling, landings: 4 }), null);
});

test('the Obstacle Course starts clear of terrain, reaches the first hoop, and keeps hoop openings above ground', () => {
  const { airport, approach } = obstacleCourse;
  const x = airport.x + approach.eastOffset, y = airport.elevation + approach.altitude, z = airport.z + approach.zOffset;
  const model = new FlightModel();
  model.start();
  model.setState({
    ...trimForSpeed(approach.speed, { altitude: y, height: y - terrainHeight(x, z) }),
    x, y, z, heading: approach.heading, phase: 'airborne', wasAirborne: true,
  });
  const run = createChallengeRun(obstacleCourse);
  for (let step = 0; step < 1200; step++) {
    model.update(.01);
    run.update(model.state);
  }
  assert.equal(model.state.mode, 'playing');
  assert.equal(model.state.onGround, false);
  assert(model.state.y - terrainHeight(model.state.x, model.state.z) > 25);
  assert.equal(run.cleared, 1);

  for (const gate of obstacleGates) {
    for (let i = -4; i <= 4; i++) {
      const offset = gate.radius * i / 4;
      const ground = terrainHeight(gate.x + Math.cos(gate.heading) * offset, gate.z + Math.sin(gate.heading) * offset);
      const openingBottom = gate.y - Math.sqrt(gate.radius ** 2 - offset ** 2);
      assert(openingBottom > ground, gate.label + ' should be above ground');
    }
    assert(gate.y - terrainHeight(gate.x, gate.z) > GROUND_CLEARANCE);
  }
});
