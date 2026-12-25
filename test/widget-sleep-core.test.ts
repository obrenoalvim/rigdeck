import test from 'node:test';
import assert from 'node:assert/strict';
import { sleepLeft, sleepMinutesLeft, sleepMinutesOf } from '../public/widgets/sleep-timer-core.js';

test('campo de minutos aceita de 1 a 720 e rejeita o resto', () => {
  assert.equal(sleepMinutesOf(1), 1);
  assert.equal(sleepMinutesOf('720'), 720);
  assert.equal(sleepMinutesOf(0), null);
  assert.equal(sleepMinutesOf(721), null);
  assert.equal(sleepMinutesOf(30.5), null);
  assert.equal(sleepMinutesOf(''), null);
  assert.equal(sleepMinutesOf('abc'), null);
});

test('tempo que falta usa o que o servidor disse e o relógio do aparelho desde que chegou', () => {
  const view = { action: 'lock', dueIn: 60_000, warning: false };
  assert.equal(sleepLeft(view, 1_000, 31_000), 30_000);
  assert.equal(sleepLeft(view, 1_000, 90_000), 0);
  assert.equal(sleepMinutesLeft(60_001), 2);
});
