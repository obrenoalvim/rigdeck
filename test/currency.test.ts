import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readQuote } from '../src/lib/currency.ts';

test('readQuote pega a última data e a penúltima, mesmo fora de ordem', () => {
  const json = { rates: { '2026-12-21': { BRL: 5.6755 }, '2026-12-18': { BRL: 5.6756 } } };
  assert.deepEqual(readQuote(json, 'BRL'), { rate: 5.6755, previous: 5.6756, date: '2026-12-21' });
});

test('readQuote deixa previous nulo com uma data só', () => {
  assert.deepEqual(readQuote({ rates: { '2026-12-21': { BRL: 5.6755 } } }, 'BRL'), {
    rate: 5.6755,
    previous: null,
    date: '2026-12-21',
  });
});

test('readQuote ignora valores e chaves inválidos', () => {
  const json = { rates: { '2026-12-20': { BRL: 'x' }, '2026-12-19': { BRL: -1 }, 'nota': { BRL: 9 }, '2026-12-18': { BRL: 5.6756 } } };
  assert.deepEqual(readQuote(json, 'BRL'), { rate: 5.6756, previous: null, date: '2026-12-18' });
});

test('readQuote devolve null para resposta inválida', () => {
  assert.equal(readQuote(null, 'BRL'), null);
  assert.equal(readQuote('x', 'BRL'), null);
  assert.equal(readQuote({}, 'BRL'), null);
  assert.equal(readQuote({ rates: null }, 'BRL'), null);
  assert.equal(readQuote({ rates: { '2026-12-21': { EUR: 1 } } }, 'BRL'), null);
});
