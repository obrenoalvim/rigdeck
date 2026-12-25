import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, adjustInterval, intervalAt, intervalOptions, intervalSegments } from '../public/widgets/interval-core.js';
import { elapsed, pause, start, reset } from '../public/widgets/time-core.js';

const SEC = 1000;
const padrao = { prep: 10, work: 40, rest: 20, sets: 8 };

test('opções ausentes ou estragadas voltam ao padrão, campo a campo', () => {
  assert.deepStrictEqual(intervalOptions(undefined), DEFAULTS);
  assert.deepStrictEqual(intervalOptions(null), DEFAULTS);
  assert.deepStrictEqual(intervalOptions({ prep: '30', work: 4, rest: 601, sets: 2.5 }), padrao);
  assert.deepStrictEqual(intervalOptions({ prep: 0, work: 5, rest: 0, sets: 1 }), { prep: 0, work: 5, rest: 0, sets: 1 });
});

test('ajuste de opção fica dentro dos limites', () => {
  assert.equal(adjustInterval(padrao, 'work', 5).work, 45);
  assert.equal(adjustInterval({ ...padrao, work: 5 }, 'work', -5).work, 5);
  assert.equal(adjustInterval({ ...padrao, sets: 50 }, 'sets', 1).sets, 50);
  assert.equal(adjustInterval({ ...padrao, prep: 0 }, 'prep', -5).prep, 0);
});

test('preparo 0 não cria fase de preparo', () => {
  const cfg = { prep: 0, work: 30, rest: 10, sets: 2 };
  assert.deepStrictEqual(intervalAt(0, cfg), { phase: 'work', set: 1, index: 0, remainingMs: 30 * SEC });
  assert.deepStrictEqual(intervalAt(30 * SEC, cfg), { phase: 'rest', set: 1, index: 1, remainingMs: 10 * SEC });
});

test('descanso 0 emenda as séries sem fase de descanso', () => {
  const cfg = { prep: 5, work: 30, rest: 0, sets: 2 };
  assert.deepStrictEqual(intervalSegments(cfg).map((s) => s.phase), ['prep', 'work', 'work']);
  assert.deepStrictEqual(intervalAt(35 * SEC, cfg), { phase: 'work', set: 2, index: 2, remainingMs: 30 * SEC });
});

test('fases e séries nas fronteiras do treino padrão', () => {
  assert.deepStrictEqual(intervalAt(0, padrao), { phase: 'prep', set: 1, index: 0, remainingMs: 10 * SEC });
  assert.deepStrictEqual(intervalAt(10 * SEC, padrao), { phase: 'work', set: 1, index: 1, remainingMs: 40 * SEC });
  assert.deepStrictEqual(intervalAt(50 * SEC, padrao), { phase: 'rest', set: 1, index: 2, remainingMs: 20 * SEC });
  assert.deepStrictEqual(intervalAt(70 * SEC, padrao), { phase: 'work', set: 2, index: 3, remainingMs: 40 * SEC });
  assert.deepStrictEqual(intervalAt(429 * SEC + 999, padrao).phase, 'rest');
});

test('última série não tem descanso depois e o fim mostra pronto', () => {
  assert.deepStrictEqual(intervalAt(430 * SEC, padrao), { phase: 'work', set: 8, index: 15, remainingMs: 40 * SEC });
  assert.deepStrictEqual(intervalAt(469 * SEC + 999, padrao).phase, 'work');
  assert.deepStrictEqual(intervalAt(470 * SEC, padrao), { phase: 'done', set: 8, index: 16, remainingMs: 0 });
  assert.deepStrictEqual(intervalAt(9999 * SEC, padrao), { phase: 'done', set: 8, index: 16, remainingMs: 0 });
});

test('pausa e continuação não contam o tempo parado', () => {
  let s = start(reset(), 0);
  s = pause(s, 15 * SEC);
  s = start(s, 100 * SEC);
  assert.deepStrictEqual(intervalAt(elapsed(s, 105 * SEC), padrao), { phase: 'work', set: 1, index: 1, remainingMs: 30 * SEC });
  s = pause(s, 105 * SEC);
  assert.deepStrictEqual(intervalAt(elapsed(s, 900 * SEC), padrao), { phase: 'work', set: 1, index: 1, remainingMs: 30 * SEC });
});
