import test from 'node:test';
import assert from 'node:assert';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { formatClock, elapsed, start, pause, reset, remaining, pomodoroAt, POMODORO } from '../public/widgets/time-core.js';

const MIN = 60000;

test('formatClock formata mm:ss, décimos e h:mm:ss', () => {
  assert.strictEqual(formatClock(0), '00:00');
  assert.strictEqual(formatClock(65400), '01:05');
  assert.strictEqual(formatClock(65400, { tenths: true }), '01:05,4');
  assert.strictEqual(formatClock(3725000), '1:02:05');
});

test('elapsed soma tempo corrido apos start e pause', () => {
  let s = reset();
  s = start(s, 1000);
  s = pause(s, 4000);
  s = start(s, 10000);
  assert.strictEqual(elapsed(s, 12000), 5000);
});

test('start em estado rodando e pause parado devolvem o mesmo estado', () => {
  const running = start(reset(), 1000);
  assert.strictEqual(start(running, 2000), running);
  const paused = pause(reset(), 1000);
  assert.strictEqual(pause(paused, 2000), paused);
});

test('remaining zera e nao fica negativo', () => {
  const s = start(reset(), 0);
  assert.strictEqual(remaining(5000, s, 9000), 0);
  assert.strictEqual(remaining(5000, s, 2000), 3000);
});

test('pomodoroAt segue foco, pausa curta e pausa longa', () => {
  assert.deepStrictEqual(pomodoroAt(0), { phase: 'focus', index: 0, remainingMs: POMODORO.focus });
  assert.strictEqual(pomodoroAt(25 * MIN).phase, 'short');
  assert.strictEqual(pomodoroAt((4 * 25 + 3 * 5) * MIN).phase, 'long');
});
