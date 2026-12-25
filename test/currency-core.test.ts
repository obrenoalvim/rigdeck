import { test } from 'node:test';
import assert from 'node:assert/strict';
import './pt-locale.js';
import { changeOf, formatRate, quoteDateText, quoteFace } from '../public/widgets/currency-core.js';

test('formatRate usa 2 casas a partir de 1 e 4 abaixo, em pt-BR', () => {
  assert.equal(formatRate(5.6756), '5,68');
  assert.equal(formatRate(1), '1,00');
  assert.equal(formatRate(0.1834), '0,1834');
});

test('changeOf arredonda antes de escolher a seta', () => {
  assert.deepEqual(changeOf(5.6756, 5.67), { arrow: '↑', text: '0,10%' });
  assert.deepEqual(changeOf(5.67, 5.6756), { arrow: '↓', text: '0,10%' });
  assert.deepEqual(changeOf(5.6755, 5.6756), { arrow: '', text: '0,00%' });
  assert.equal(changeOf(5.6756, null), null);
});

test('quoteFace mostra valor, par e variação, ou "..." sem dado', () => {
  assert.deepEqual(quoteFace({ rate: 5.6755, previous: 5.6756, date: '2026-12-21' }, 'USD', 'BRL'), {
    value: '5,68',
    pair: 'USD/BRL',
    change: '0,00%',
  });
  assert.deepEqual(quoteFace({ rate: 5.6756, previous: 5.67, date: '2026-12-21' }, 'USD', 'BRL'), {
    value: '5,68',
    pair: 'USD/BRL',
    change: '↑ 0,10%',
  });
  assert.deepEqual(quoteFace(null, 'EUR', 'BRL'), { value: '...', pair: 'EUR/BRL', change: '' });
});

test('quoteDateText mostra dia/mês da cotação', () => {
  assert.equal(quoteDateText('2026-12-21'), 'Cotação de 21/12');
  assert.equal(quoteDateText(null), '');
});
