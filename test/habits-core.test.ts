import { test } from 'node:test';
import assert from 'node:assert/strict';
import './pt-locale.js';
import { MAX_DAYS, MAX_HABITS, MAX_NAME, addHabit, dayName, dayShift, habitsFace, normalizeHabits, recentDays, restoreHabit, streak, streakText, toggle, today } from '../public/widgets/habits-core.js';

const habit = (done: string[]) => ({ id: 'a', name: 'Ler', done });

test('sequência conta hoje e os dias anteriores seguidos', () => {
  assert.equal(streak(habit(['2026-12-20', '2026-12-21', '2026-12-22']), '2026-12-22'), 3);
});

test('sequência sem hoje marcado começa ontem', () => {
  assert.equal(streak(habit(['2026-12-20', '2026-12-21']), '2026-12-22'), 2);
  assert.equal(streak(habit(['2026-12-20']), '2026-12-22'), 0);
});

test('sequência para no primeiro buraco', () => {
  assert.equal(streak(habit(['2026-12-18', '2026-12-20', '2026-12-21', '2026-12-22']), '2026-12-22'), 3);
});

test('sequência atravessa a virada do mês e do ano', () => {
  assert.equal(streak(habit(['2026-12-30', '2026-12-31', '2027-01-01']), '2027-01-01'), 3);
  assert.equal(streak(habit(['2026-12-30', '2026-12-31']), '2027-01-01'), 2);
});

test('toggle marca e desmarca um dia sem repetir', () => {
  const marked = toggle(habit(['2026-12-21']), '2026-12-22', '2026-12-22');
  assert.deepEqual(marked.done, ['2026-12-21', '2026-12-22']);
  assert.deepEqual(toggle(marked, '2026-12-21', '2026-12-22').done, ['2026-12-22']);
  assert.deepEqual(toggle(habit([]), '2026-12-22', '2026-12-22').done, ['2026-12-22']);
});

test('toggle guarda só os últimos 60 dias', () => {
  assert.equal(dayShift('2026-12-22', 1 - MAX_DAYS), '2026-10-24');
  assert.deepEqual(toggle(habit(['2026-10-23', '2026-10-24']), '2026-12-22', '2026-12-22').done, ['2026-10-24', '2026-12-22']);
  assert.deepEqual(toggle(habit(['2026-10-23', '2026-10-24']), '2026-12-16', '2026-12-22').done, ['2026-10-24', '2026-12-16']);
});

test('desfazer devolve o hábito no lugar sem passar do limite nem repetir', () => {
  const list = [
    { id: 'a', name: 'Ler', done: [] },
    { id: 'c', name: 'Treinar', done: [] },
  ];
  const removed = { id: 'b', name: 'Andar', done: [] };
  assert.deepEqual(restoreHabit(list, removed, 1).map((h) => h.id), ['a', 'b', 'c']);
  assert.equal(restoreHabit(list, list[0], 0), list);
  const full = Array.from({ length: MAX_HABITS }, (_, i) => ({ id: String(i), name: 'h', done: [] }));
  assert.equal(restoreHabit(full, removed, 1), full);
});

test('today conta feitos e total', () => {
  const habits = [
    { id: 'a', name: 'Ler', done: ['2026-12-22'] },
    { id: 'b', name: 'Treinar', done: [] },
  ];
  assert.deepEqual(today(habits, '2026-12-22'), { done: 1, total: 2 });
  assert.deepEqual(today([], '2026-12-22'), { done: 0, total: 0 });
});

test('rosto mostra progresso, tudo feito e estado vazio', () => {
  const habits = [
    { id: 'a', name: 'Ler', done: ['2026-12-22'] },
    { id: 'b', name: 'Treinar', done: [] },
  ];
  assert.deepEqual(habitsFace(habits, '2026-12-22'), { value: '1/2', sub: 'Hábitos', reached: false });
  assert.deepEqual(habitsFace([{ ...habits[0] }], '2026-12-22'), { value: 'Tudo feito', sub: 'Hábitos', reached: true });
  assert.deepEqual(habitsFace([], '2026-12-22'), { value: 'Toque para criar', sub: 'Hábitos', reached: false });
});

test('textos de sequência e de dia', () => {
  assert.equal(streakText(0), 'sem sequência');
  assert.equal(streakText(1), '1 dia');
  assert.equal(streakText(5), '5 dias seguidos');
  assert.deepEqual(dayName('2026-12-21'), { letter: 'S', label: 'seg 21/12' });
  assert.deepEqual(recentDays('2026-12-22', 3), ['2026-12-20', '2026-12-21', '2026-12-22']);
});

test('nome é aparado e cortado em 40 caracteres', () => {
  const [item] = addHabit([], `  ${'a'.repeat(50)}  `, 'x');
  assert.equal(item.name, 'a'.repeat(MAX_NAME));
  assert.equal(addHabit([], '   ', 'x').length, 0);
});

test('limite de 10 hábitos devolve a mesma lista', () => {
  const full = Array.from({ length: MAX_HABITS }, (_, i) => ({ id: String(i), name: 'h', done: [] }));
  assert.equal(addHabit(full, 'nova', 'x'), full);
  assert.equal(addHabit(full.slice(1), 'nova', 'x').length, MAX_HABITS);
});

test('dado estragado é descartado sem quebrar', () => {
  assert.deepEqual(normalizeHabits(undefined), []);
  assert.deepEqual(normalizeHabits('lixo'), []);
  assert.deepEqual(normalizeHabits([null, 3, { name: 'sem id' }, { id: 'x' }, { id: 'y', name: '  ' }]), []);
  assert.deepEqual(normalizeHabits([{ id: 'a', name: 'Ler', done: ['2026-12-22', 'lixo', 2026, '2026-12-22', '2026-1-5'] }]), [
    { id: 'a', name: 'Ler', done: ['2026-12-22'] },
  ]);
  assert.deepEqual(normalizeHabits([{ id: 'a', name: 'Ler', done: 'x' }])[0].done, []);
  const many = Array.from({ length: 15 }, (_, i) => ({ id: String(i), name: 'h', done: [] }));
  assert.equal(normalizeHabits(many).length, MAX_HABITS);
});
