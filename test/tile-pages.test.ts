import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotCost, packPages, usedExtent } from '../public/tile-pages.js';

const indexes = (pages: { index: number }[][]) => pages.map((page) => page.map((item) => item.index));

test('slotCost: 2x2 ocupa a página toda em pé e meia página deitado', () => {
  assert.equal(slotCost('1x1', true), 1);
  assert.equal(slotCost('2x1', false), 2);
  assert.equal(slotCost('2x2', true), 4);
  assert.equal(slotCost('2x2', false), 2);
});

test('packPages abre página nova quando o próximo tile não cabe', () => {
  assert.deepEqual(indexes(packPages(['1x1', '1x1', '1x1', '1x1', '1x1'], 4, 1)), [[0, 1, 2, 3], [4]]);
  assert.deepEqual(indexes(packPages([], 4, 1)), []);
});

test('packPages encaixa como o CSS denso, preenche buracos de páginas anteriores e não deixa 2x2 vazar', () => {
  const pages = packPages(['1x1', '1x1', '1x1', '1x1', '1x1', '2x2'], 5, 2);
  assert.deepEqual(indexes(pages), [[0, 1, 2, 3, 4], [5]]);
  assert.deepEqual(indexes(packPages(['1x1', '2x1', '1x1'], 2, 2)), [[0, 1, 2]]);
  assert.deepEqual(indexes(packPages(['1x1', '2x2', '1x1'], 2, 2)), [[0, 2], [1]]);
  assert.deepEqual(indexes(packPages(['2x1', '1x1', '1x1', '1x1', '2x1', '1x1'], 6, 1)), [[0, 1, 2, 3, 5], [4]]);
});

test('packPages reduz o tile quando a página é menor que ele', () => {
  assert.deepEqual(packPages(['2x2'], 4, 1), [[{ index: 0, w: 2, h: 1, r: 0, c: 0 }]]);
  assert.deepEqual(packPages(['2x1'], 1, 3), [[{ index: 0, w: 1, h: 1, r: 0, c: 0 }]]);
});

test('usedExtent mede só as linhas e colunas ocupadas', () => {
  assert.deepEqual(usedExtent(packPages(['2x1', '1x1', '1x1'], 12, 6)[0]), { cols: 4, rows: 1 });
  assert.deepEqual(usedExtent(packPages(['1x1', '1x1', '1x1'], 2, 3)[0]), { cols: 2, rows: 2 });
});
