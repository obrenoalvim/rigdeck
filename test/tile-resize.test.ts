import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketFor } from '../public/tile-resize.js';

const m = { tileW: 150, tileH: 130, gap: 16, maxRows: 4 };

test('bucketFor encaixa no tamanho mais perto e nunca devolve 1x2', () => {
  assert.equal(bucketFor(150, 130, m), '1x1');
  assert.equal(bucketFor(240, 130, m), '2x1');
  assert.equal(bucketFor(316, 276, m), '2x2');
  assert.equal(bucketFor(150, 276, m), '2x2');
});

test('bucketFor não passa de uma linha quando a página só tem uma', () => {
  assert.equal(bucketFor(316, 276, { ...m, maxRows: 1 }), '2x1');
});
