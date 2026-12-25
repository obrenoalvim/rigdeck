import test from 'node:test';
import assert from 'node:assert/strict';
import './pt-locale.js';
import { daysText, lastRunText, nextRunAt, nextRunText, upcomingSchedules } from '../public/agenda-core.js';

const at = (day: number, h: number, m: number) => new Date(2026, 11, day, h, m);
const MONDAY = 21;
const TUESDAY = 22;
const WEDNESDAY = 23;
const SATURDAY = 26;

test('daysText resume os dias por extenso curto', () => {
  assert.equal(daysText([0, 1, 2, 3, 4, 5, 6]), 'todos os dias');
  assert.equal(daysText([1, 2, 3, 4, 5]), 'seg a sex');
  assert.equal(daysText([0, 6]), 'sáb e dom');
  assert.equal(daysText([5, 1, 3]), 'seg, qua e sex');
  assert.equal(daysText([3]), 'qua');
});

test('nextRunAt pega hoje se o horário ainda não passou', () => {
  assert.deepEqual(nextRunAt({ time: '14:30', days: [1] }, at(MONDAY, 10, 0)), at(MONDAY, 14, 30));
  assert.equal(nextRunText({ time: '14:30', days: [1] }, at(MONDAY, 10, 0)), 'hoje às 14:30');
});

test('horário que já passou hoje vai para o próximo dia marcado', () => {
  assert.deepEqual(nextRunAt({ time: '09:00', days: [1, 3] }, at(MONDAY, 10, 0)), at(WEDNESDAY, 9, 0));
  assert.equal(nextRunText({ time: '09:00', days: [1] }, at(MONDAY, 10, 0)), 'seg às 09:00');
});

test('amanhã aparece como amanhã', () => {
  assert.equal(nextRunText({ time: '09:00', days: [2] }, at(MONDAY, 10, 0)), 'amanhã às 09:00');
});

test('virada de semana acha o dia certo na segunda seguinte', () => {
  assert.deepEqual(nextRunAt({ time: '09:00', days: [1] }, at(SATURDAY, 10, 0)), at(28, 9, 0));
  assert.equal(nextRunText({ time: '09:00', days: [1] }, at(SATURDAY, 10, 0)), 'seg às 09:00');
});

test('um só dia por semana volta sempre na mesma semana', () => {
  assert.equal(daysText([5]), 'sex');
  assert.equal(nextRunText({ time: '08:00', days: [5] }, at(TUESDAY, 9, 0)), 'sex às 08:00');
});

test('lastRunText diz quando rodou e o motivo da falha', () => {
  const now = at(MONDAY, 15, 0);
  assert.equal(lastRunText({ at: at(MONDAY, 14, 30).getTime(), ok: true }, now), 'Rodou hoje às 14:30');
  assert.equal(lastRunText({ at: at(20, 9, 0).getTime(), ok: false, error: 'janela sumiu' }, now), 'Falhou ontem às 09:00: janela sumiu');
  assert.equal(lastRunText({ at: at(19, 9, 0).getTime(), ok: true }, now), 'Rodou sáb às 09:00');
  assert.equal(lastRunText({ at: at(MONDAY, 14, 30).getTime(), ok: false }, now), 'Falhou hoje às 14:30');
});

test('upcomingSchedules ordena pelo próximo a rodar e deixa de fora quem não tem horário', () => {
  const presets = [
    { id: 'segunda', name: 'Segunda', schedule: { time: '09:00', days: [1] } },
    { id: 'semhorario', name: 'Sem horário' },
    { id: 'hoje', name: 'Hoje', schedule: { time: '14:30', days: [1] } },
    { id: 'amanha', name: 'Amanhã', schedule: { time: '09:00', days: [2] } },
  ];
  const ids = upcomingSchedules(presets, at(MONDAY, 10, 0)).map((item) => item.preset.id);
  assert.deepEqual(ids, ['hoje', 'amanha', 'segunda']);
});
