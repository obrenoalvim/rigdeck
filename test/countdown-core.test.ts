import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countdownText, daysUntil } from '../public/widgets/countdown-core.js';

const now = new Date(2026, 11, 22, 23, 50);

test('daysUntil conta dias do calendário local', () => {
  assert.equal(daysUntil('2026-12-25', now), 3);
  assert.equal(daysUntil('2026-12-22', now), 0);
  assert.equal(daysUntil('2026-12-20', now), -2);
});

test('daysUntil cruza o horário de verão sem errar o dia', () => {
  assert.equal(daysUntil('2026-03-29', new Date(2026, 2, 28, 12)), 1);
  assert.equal(daysUntil('2026-10-18', new Date(2026, 9, 17, 12)), 1);
});

test('daysUntil devolve null para data inválida', () => {
  assert.equal(daysUntil('2027-02-30', now), null);
  assert.equal(daysUntil('25/12/2026', now), null);
  assert.equal(daysUntil(undefined, now), null);
});

test('countdownText escolhe número, unidade e singular', () => {
  assert.deepEqual(countdownText(3), { value: '3', sub: 'dias' });
  assert.deepEqual(countdownText(1), { value: '1', sub: 'dia' });
  assert.deepEqual(countdownText(0), { value: 'Hoje', sub: '' });
  assert.deepEqual(countdownText(-2), { value: '2', sub: 'dias atrás' });
  assert.deepEqual(countdownText(-1), { value: '1', sub: 'dia atrás' });
  assert.deepEqual(countdownText(null), { value: '--', sub: 'escolha a data' });
});
