import { test } from 'node:test';
import assert from 'node:assert/strict';
import './pt-locale.js';
import { calendarFace, dateKey, easterOf, holidaysOf, monthWeeks, nextHoliday, nextHolidayText } from '../public/widgets/calendar-core.js';

const keys = (year: number) => holidaysOf(year).map((h) => h.key);
const filled = (year: number, month: number) => monthWeeks(year, month).flat().filter((d) => d !== null).length;

test('Páscoa pelo cálculo gregoriano', () => {
  assert.equal(dateKey(easterOf(2024)), '2024-03-31');
  assert.equal(dateKey(easterOf(2025)), '2025-04-20');
  assert.equal(dateKey(easterOf(2026)), '2026-04-05');
  assert.equal(dateKey(easterOf(2027)), '2027-03-28');
});

test('feriados do ano incluem Sexta-feira Santa e Consciência Negra só a partir de 2024', () => {
  assert.ok(keys(2026).includes('2026-04-03'));
  assert.ok(keys(2026).includes('2026-11-20'));
  assert.ok(!keys(2023).includes('2023-11-20'));
  assert.equal(holidaysOf(2026).length, 10);
  assert.equal(holidaysOf(2023).length, 9);
});

test('fevereiro tem 28 dias em 2026 e 29 em 2028', () => {
  assert.equal(filled(2026, 1), 28);
  assert.equal(filled(2028, 1), 29);
});

test('grade começa no domingo, com 7 colunas por semana', () => {
  const sundayStart = monthWeeks(2026, 1);
  assert.ok(sundayStart.every((week) => week.length === 7));
  assert.notEqual(sundayStart[0][0], null);
  const saturdayStart = monthWeeks(2026, 7);
  assert.equal(saturdayStart[0][0], null);
  assert.notEqual(saturdayStart[0][6], null);
});

test('próximo feriado em 26/12 é Confraternização Universal, em 6 dias', () => {
  assert.deepEqual(nextHoliday(new Date(2026, 11, 26, 9)), { key: '2027-01-01', name: 'Confraternização Universal', short: 'Ano Novo', days: 6 });
  assert.equal(nextHolidayText(nextHoliday(new Date(2026, 11, 26, 9))), 'Próximo feriado: Confraternização Universal, em 6 dias');
});

test('dias até cruzam a virada de horário de verão sem errar', () => {
  assert.equal(nextHoliday(new Date(2026, 2, 28, 12))?.days, 6);
});

test('dia de feriado mostra o nome curto no lugar do mês', () => {
  assert.deepEqual(calendarFace(new Date(2026, 11, 25, 10)), { value: '25', sub: 'sex, Natal' });
  assert.deepEqual(calendarFace(new Date(2026, 11, 23, 10)), { value: '23', sub: 'qua, dez' });
});
