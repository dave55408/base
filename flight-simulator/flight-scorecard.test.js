import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightScorecard } from './flight-scorecard.js';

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
  scorecard.record('mail', { ...result(60), completed: undefined });
  scorecard.record('obstacle-course', result(45, false));
  const reopened = createFlightScorecard(storage);
  assert.deepEqual(reopened.bestFor('touch-and-go'), { score: 90, rows: result(90).rows });
  assert.equal(reopened.bestFor('mail').score, 60);
  assert.equal(reopened.bestFor('obstacle-course'), null);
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
