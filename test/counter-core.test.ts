import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VALUE, MIN_VALUE, addCount, counterFace, normalizeName, normalizeStep, normalizeValue, withChanges } from '../public/widgets/counter-core.js';

test('somar e subtrair usa o passo escolhido', () => {
  assert.equal(addCount(0, 1, 1), 1);
  assert.equal(addCount(10, 5, 1), 15);
  assert.equal(addCount(10, 10, -1), 0);
  assert.equal(addCount(0, 1, -1), -1);
});

test('valor respeita os limites de -999999 a 999999', () => {
  assert.equal(addCount(MAX_VALUE, 10, 1), MAX_VALUE);
  assert.equal(addCount(MIN_VALUE, 5, -1), MIN_VALUE);
  assert.equal(addCount(999995, 10, 1), MAX_VALUE);
  assert.equal(normalizeValue(MAX_VALUE + 1), 0);
  assert.equal(normalizeValue(MIN_VALUE - 1), 0);
});

test('valor inválido vira 0', () => {
  for (const value of [undefined, null, '', 'abc', 2.5, NaN, Infinity]) assert.equal(normalizeValue(value), 0);
  assert.equal(normalizeValue('42'), 42);
  assert.equal(normalizeValue(-7), -7);
});

test('passo inválido cai no 1', () => {
  for (const value of [undefined, null, 0, 2, 3, 7, 100, 'abc']) assert.equal(normalizeStep(value), 1);
  assert.equal(normalizeStep(5), 5);
  assert.equal(normalizeStep('10'), 10);
});

test('nome é cortado em 24 caracteres sem espaço nas pontas', () => {
  assert.equal(normalizeName('a'.repeat(23) + ' bbb'), 'a'.repeat(23));
  assert.equal(normalizeName('x'.repeat(40)).length, 24);
  assert.equal(normalizeName('  Mortes  '), 'Mortes');
  assert.equal(normalizeName('😀'.repeat(30)), '😀'.repeat(24));
});

test('nome vazio vira Contador', () => {
  assert.equal(normalizeName(''), 'Contador');
  assert.equal(normalizeName('   '), 'Contador');
  assert.equal(normalizeName(undefined), 'Contador');
});

test('withChanges mescla e normaliza as opções salvas', () => {
  assert.deepEqual(withChanges({ value: 3, step: 5, name: 'Vitórias' }, { value: 8 }), { value: 8, step: 5, name: 'Vitórias' });
  assert.deepEqual(withChanges({ value: 'x', step: 7, name: '' }, {}), { value: 0, step: 1, name: 'Contador' });
});

test('counterFace mostra valor inválido como 0', () => {
  assert.deepEqual(counterFace({ value: 'lixo', step: 2, name: 'Mortes' }), { value: 0, step: 1, name: 'Mortes', text: '0' });
  assert.deepEqual(counterFace(undefined), { value: 0, step: 1, name: 'Contador', text: '0' });
  assert.equal(counterFace({ value: -12, step: 10, name: 'Rodadas' }).text, '-12');
});
