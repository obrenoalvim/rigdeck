import test from 'node:test';
import assert from 'node:assert';
import './pt-locale.js';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { formatClock, elapsed, start, pause, reset, remaining, pomodoroAt, pomodoroTimes, isPomodoroValue } from '../public/widgets/time-core.js';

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

test('pomodoroAt com tempos padrão segue foco, pausa curta e pausa longa', () => {
  assert.deepStrictEqual(pomodoroAt(0), { phase: 'focus', index: 0, remainingMs: 25 * MIN });
  assert.strictEqual(pomodoroAt(25 * MIN).phase, 'short');
  assert.strictEqual(pomodoroAt((4 * 25 + 3 * 5) * MIN).phase, 'long');
});

test('pomodoroAt respeita tempos próprios nas fronteiras com 2 focos', () => {
  const times = pomodoroTimes({ focus: 50, short: 10, long: 30, cycle: 2 });
  assert.deepStrictEqual(pomodoroAt(0, times), { phase: 'focus', index: 0, remainingMs: 50 * MIN });
  assert.deepStrictEqual(pomodoroAt(50 * MIN, times), { phase: 'short', index: 0, remainingMs: 10 * MIN });
  assert.deepStrictEqual(pomodoroAt(60 * MIN, times), { phase: 'focus', index: 1, remainingMs: 50 * MIN });
  assert.deepStrictEqual(pomodoroAt(110 * MIN, times), { phase: 'long', index: 1, remainingMs: 30 * MIN });
  assert.deepStrictEqual(pomodoroAt(140 * MIN, times), { phase: 'focus', index: 0, remainingMs: 50 * MIN });
});

test('pomodoroAt respeita 8 focos antes da pausa longa', () => {
  const times = pomodoroTimes({ cycle: 8 });
  assert.deepStrictEqual(pomodoroAt(210 * MIN, times), { phase: 'focus', index: 7, remainingMs: 25 * MIN });
  assert.deepStrictEqual(pomodoroAt(235 * MIN, times), { phase: 'long', index: 7, remainingMs: 15 * MIN });
});

test('pomodoroTimes sem opções ou com dado estragado usa o padrão 25/5/15 e 4', () => {
  const padrao = { focus: 25 * MIN, short: 5 * MIN, long: 15 * MIN, cycle: 4 };
  assert.deepStrictEqual(pomodoroTimes(), padrao);
  assert.deepStrictEqual(pomodoroTimes(null), padrao);
  assert.deepStrictEqual(pomodoroTimes({ focus: '30', short: 0, long: 121, cycle: 9 }), padrao);
  assert.deepStrictEqual(pomodoroTimes({ focus: 30.5, short: NaN, long: null, cycle: 1.5 }), padrao);
});

test('pomodoroTimes aceita as bordas de cada limite', () => {
  assert.deepStrictEqual(pomodoroTimes({ focus: 1, short: 60, long: 120, cycle: 2 }), { focus: MIN, short: 60 * MIN, long: 120 * MIN, cycle: 2 });
  assert.deepStrictEqual(pomodoroTimes({ focus: 120, short: 1, long: 1, cycle: 8 }), { focus: 120 * MIN, short: MIN, long: MIN, cycle: 8 });
});

test('isPomodoroValue barra valores fora dos limites de cada campo', () => {
  assert.strictEqual(isPomodoroValue('focus', 0), false);
  assert.strictEqual(isPomodoroValue('focus', 121), false);
  assert.strictEqual(isPomodoroValue('short', 61), false);
  assert.strictEqual(isPomodoroValue('cycle', 1), false);
  assert.strictEqual(isPomodoroValue('cycle', 9), false);
  assert.strictEqual(isPomodoroValue('cycle', 2), true);
  assert.strictEqual(isPomodoroValue('long', '15'), false);
});
