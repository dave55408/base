import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightScorecard } from './flight-scorecard.js';
import { createChallengeRun, flightChallenges, obstacleGates } from './flight-challenges.js';

const makeStorage = () => ({
  getItem(key) { return this[key] ?? null; },
  setItem(key, value) { this[key] = value; },
});
const result = (score, completed = true) => ({
  score, completed, rows: [{ label: 'Flight skill', points: score, max: 100 }],
});

test('completed games retain the best score and its skill breakdown across sessions', () => {
  const storage = makeStorage();
  const scorecard = createFlightScorecard(storage);
  scorecard.record('touch-and-go', result(70));
  scorecard.record('touch-and-go', result(90));
  scorecard.record('touch-and-go', result(80));
  storage.setItem('alpine-flight-scorecard-v1:mail:60', JSON.stringify({ score: 60, rows: result(60).rows }));
  scorecard.record('supplies', result(60, false));
  const reopened = createFlightScorecard(storage);
  assert.deepEqual(reopened.bestFor('touch-and-go'), result(90));
  assert.deepEqual(reopened.bestFor('mail'), result(60));
  assert.equal(reopened.bestFor('supplies'), null);
});

test('the scorecard saves the best partial obstacle course result until the course is completed', () => {
  const storage = makeStorage();
  const scorecard = createFlightScorecard(storage);
  const mission = flightChallenges.find(mission => mission.id === 'obstacle-course');
  const run = createChallengeRun(mission);
  const { x, y, z } = obstacleGates[0];
  const state = { mode: 'playing', onGround: false, x, y, z: z + 40, time: 12, distance: 400 };
  const crash = { ...state, mode: 'crashed' };

  scorecard.record(mission.id, createChallengeRun(mission).fail(crash));
  assert.equal(scorecard.bestFor(mission.id), null);

  run.update(state);
  run.update({ ...state, z: z - 40 });
  scorecard.record(mission.id, run.fail(crash));
  const reopened = createFlightScorecard(storage);
  assert.deepEqual(reopened.bestFor(mission.id), {
    score: 12,
    completed: false,
    rows: [
      { label: 'Hoops flown in order', points: 12, max: 72 },
      { label: 'Cloudrest landing', points: 0, max: 18 },
      { label: 'Time bonus', points: 0, max: 10 },
    ],
  });
  reopened.record(mission.id, result(24, false));
  reopened.record(mission.id, result(12, false));
  assert.deepEqual(reopened.bestFor(mission.id), result(24, false));

  reopened.record(mission.id, result(90));
  reopened.record(mission.id, result(72, false));
  assert.deepEqual(createFlightScorecard(storage).bestFor(mission.id), result(90));
});

test('an unreadable saved score does not hide a valid score', () => {
  const storage = makeStorage();
  const scorecard = createFlightScorecard(storage);
  storage.setItem('alpine-flight-scorecard-v1:home:100', '{');
  scorecard.record('home', result(80));
  assert.equal(createFlightScorecard(storage).bestFor('home').score, 80);
});

test('scores remain available in the current session when storage is disabled', () => {
  const storage = { setItem() { throw new Error('Storage is disabled'); } };
  const scorecard = createFlightScorecard(storage);
  scorecard.record('supplies', result(100));
  assert.equal(scorecard.bestFor('supplies').score, 100);
});
