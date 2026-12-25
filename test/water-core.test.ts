import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GOAL, MAX_COUNT, MAX_GOAL, addCups, countOn, dayKey, normalizeGoal, progressPercent, waterFace } from '../public/widgets/water-core.js';

test('contagem de outro dia vale zero', () => {
  const options = { goal: 8, count: 5, day: '2026-12-21' };
  assert.equal(countOn(options, '2026-12-22'), 0);
  assert.deepEqual(waterFace(options, '2026-12-22'), { count: 0, goal: 8, value: '0', sub: 'de 8', percent: 0, reached: false });
  assert.equal(countOn(options, '2026-12-21'), 5);
});

test('contagem respeita os limites 0 e 99', () => {
  const today = '2026-12-22';
  assert.equal(addCups(0, -1), 0);
  assert.equal(addCups(99, 1), MAX_COUNT);
  assert.equal(addCups(50, 1), 51);
  assert.equal(countOn({ count: -3, day: today }, today), 0);
  assert.equal(countOn({ count: 500, day: today }, today), MAX_COUNT);
  assert.equal(countOn({ count: 2.5, day: today }, today), 0);
});

test('meta inválida cai no padrão', () => {
  assert.equal(DEFAULT_GOAL, 8);
  for (const value of [undefined, null, '', 'abc', 0, -2, 2.5, MAX_GOAL + 1]) assert.equal(normalizeGoal(value), DEFAULT_GOAL);
  assert.equal(normalizeGoal(1), 1);
  assert.equal(normalizeGoal(MAX_GOAL), MAX_GOAL);
  assert.equal(normalizeGoal('12'), 12);
});

test('progresso fica entre 0 e 100%', () => {
  assert.equal(progressPercent(0, 8), 0);
  assert.equal(progressPercent(4, 8), 50);
  assert.equal(progressPercent(12, 8), 100);
  assert.equal(progressPercent(99, 1), 100);
});

test('rosto marca a meta batida', () => {
  const today = '2026-12-22';
  assert.equal(waterFace({ goal: 8, count: 7, day: today }, today).reached, false);
  assert.equal(waterFace({ goal: 8, count: 8, day: today }, today).reached, true);
  assert.deepEqual(waterFace({ goal: 8, count: 8, day: today }, today).sub, 'de 8');
});

test('dayKey usa a data local no formato AAAA-MM-DD', () => {
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(dayKey(new Date(2026, 11, 22, 0, 1)), '2026-12-22');
});
