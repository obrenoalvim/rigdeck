import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shiftedOrder, keepOrder } from '../public/config/order.js';

test('shiftedOrder troca com o vizinho anterior e o seguinte', () => {
  assert.deepStrictEqual(shiftedOrder(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepStrictEqual(shiftedOrder(['a', 'b', 'c'], 'b', 1), ['a', 'c', 'b']);
});

test('shiftedOrder devolve null nos limites e para id inexistente', () => {
  assert.strictEqual(shiftedOrder(['a', 'b', 'c'], 'a', -1), null);
  assert.strictEqual(shiftedOrder(['a', 'b', 'c'], 'c', 1), null);
  assert.strictEqual(shiftedOrder(['a'], 'x', 1), null);
});

test('shiftedOrder não altera o array original', () => {
  const ids = ['a', 'b', 'c'];
  shiftedOrder(ids, 'b', 1);
  assert.deepStrictEqual(ids, ['a', 'b', 'c']);
});

test('keepOrder devolve o item restaurado ao começo da ordem salva', () => {
  assert.deepStrictEqual(keepOrder(['a', 'b', 'c'], ['b', 'c', 'a']), ['a', 'b', 'c']);
});

test('keepOrder devolve o item restaurado ao meio da ordem salva', () => {
  assert.deepStrictEqual(keepOrder(['a', 'b', 'c'], ['a', 'c', 'b']), ['a', 'b', 'c']);
});

test('keepOrder ignora irmão apagado no intervalo', () => {
  assert.deepStrictEqual(keepOrder(['a', 'b', 'c'], ['a', 'c']), ['a', 'c']);
});

test('keepOrder põe irmão novo no fim', () => {
  assert.deepStrictEqual(keepOrder(['a', 'b', 'c'], ['a', 'c', 'n', 'b']), ['a', 'b', 'c', 'n']);
});
