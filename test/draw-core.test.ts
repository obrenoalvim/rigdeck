import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ITEMS, MAX_ITEM_LENGTH, canDraw, drawFace, normalizeItems, normalizeMode, normalizeOptions, normalizeSides, pick, remember, rollOf, withChanges } from '../public/widgets/draw-core.js';

const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++];
};

test('modo inválido cai em cara ou coroa', () => {
  assert.equal(normalizeMode('dice'), 'dice');
  assert.equal(normalizeMode('xyz'), 'coin');
  assert.equal(normalizeMode(undefined), 'coin');
});

test('lados fora da lista caem no dado de 6', () => {
  assert.equal(normalizeSides(20), 20);
  assert.equal(normalizeSides('100'), 100);
  for (const value of [0, 7, 3, undefined, 'abc']) assert.equal(normalizeSides(value), 6);
});

test('itens são aparados, sem vazios, cortados e limitados', () => {
  assert.deepEqual(normalizeItems('  Ana \n\n Bruno \n   \nCarla'), ['Ana', 'Bruno', 'Carla']);
  assert.deepEqual(normalizeItems(['  Ana ', '', 'Bruno']), ['Ana', 'Bruno']);
  assert.equal(normalizeItems('x'.repeat(60))[0].length, MAX_ITEM_LENGTH);
  assert.equal(Array.from(normalizeItems('😀'.repeat(50))[0]).length, MAX_ITEM_LENGTH);
  const many = Array.from({ length: 40 }, (_, i) => `n${i}`).join('\n');
  assert.equal(normalizeItems(many).length, MAX_ITEMS);
  assert.deepEqual(normalizeItems(undefined), []);
});

test('opções inválidas são normalizadas e withChanges mescla', () => {
  assert.deepEqual(normalizeOptions({ mode: 'nope', sides: 9, items: 'a\nb' }), { mode: 'coin', sides: 6, items: ['a', 'b'] });
  assert.deepEqual(withChanges({ mode: 'coin', sides: 8, items: [] }, { mode: 'dice' }), { mode: 'dice', sides: 8, items: [] });
});

test('pick fica entre 0 e max menos 1, com os limites', () => {
  assert.equal(pick(6, sequence(0)), 0);
  assert.equal(pick(6, sequence(5)), 5);
  assert.equal(pick(2, sequence(1)), 1);
  assert.equal(pick(1, sequence(4000000000)), 0);
});

test('pick rejeita o resto para não favorecer nenhum lado', () => {
  const limit = 2 ** 32 - (2 ** 32 % 3);
  assert.equal(pick(3, sequence(limit, limit + 1, 6)), 0);
  assert.equal(pick(3, sequence(limit, 5)), 2);
});

test('cara ou coroa e dado usam o sorteio', () => {
  assert.equal(rollOf(normalizeOptions({ mode: 'coin' }), sequence(0)), 'Cara');
  assert.equal(rollOf(normalizeOptions({ mode: 'coin' }), sequence(1)), 'Coroa');
  assert.equal(rollOf(normalizeOptions({ mode: 'dice', sides: 20 }), sequence(0)), '1');
  assert.equal(rollOf(normalizeOptions({ mode: 'dice', sides: 20 }), sequence(19)), '20');
});

test('lista sorteia um nome', () => {
  const options = normalizeOptions({ mode: 'list', items: ['Ana', 'Bruno', 'Carla'] });
  assert.equal(rollOf(options, sequence(2)), 'Carla');
  assert.equal(canDraw(options), true);
});

test('lista com menos de 2 nomes não sorteia', () => {
  assert.equal(canDraw(normalizeOptions({ mode: 'list', items: ['Ana'] })), false);
  assert.equal(canDraw(normalizeOptions({ mode: 'list', items: [] })), false);
  assert.equal(canDraw(normalizeOptions({ mode: 'coin' })), true);
});

test('histórico guarda os 5 últimos, mais recente primeiro', () => {
  let history: string[] = [];
  for (const r of ['1', '2', '3', '4', '5', '6']) history = remember(history, r);
  assert.deepEqual(history, ['6', '5', '4', '3', '2']);
});

test('texto da tecla mostra o modo antes do primeiro sorteio e o último resultado depois', () => {
  assert.deepEqual(drawFace(normalizeOptions({ mode: 'coin' }), undefined), { icon: '🪙', value: 'Cara ou coroa', sub: 'Toque para sortear' });
  assert.deepEqual(drawFace(normalizeOptions({ mode: 'dice', sides: 12 }), undefined), { icon: '🎲', value: 'Dado de 12 lados', sub: 'Toque para sortear' });
  assert.deepEqual(drawFace(normalizeOptions({ mode: 'list' }), 'Bruno'), { icon: '📋', value: 'Bruno', sub: 'Sorteio de lista' });
});
