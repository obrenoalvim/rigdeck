import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_REMINDERS, MAX_TEXT, addReminder, alertKeyOf, isFull, nextAt, normalizeReminders, normalizeText, remindersFace, restoreReminder, storedOf, upcomingOf, whenText } from '../public/widgets/reminders-core.js';

const at = (day: number, h: number, m: number) => new Date(2026, 11, day, h, m);
const NOW = at(23, 10, 0);
const daily = (id: string, time: string, text = 'Tomar água', date = '2026-12-20') => ({ id, text, time, repeat: 'daily', date });
const once = (id: string, time: string, date: string, text = 'Ligar') => ({ id, text, time, repeat: 'once', date });

test('texto é aparado e limitado a 120 caracteres', () => {
  assert.equal(normalizeText('  oi  '), 'oi');
  assert.equal(normalizeText('a'.repeat(MAX_TEXT + 10)).length, MAX_TEXT);
  assert.equal(normalizeText('   '), '');
});

test('próxima ocorrência de todo dia é hoje se o horário não passou, senão amanhã', () => {
  assert.deepEqual(nextAt(daily('a', '14:30'), NOW), at(23, 14, 30));
  assert.deepEqual(nextAt(daily('a', '09:00'), NOW), at(24, 9, 0));
});

test('hoje e amanhã aparecem no texto e no botão', () => {
  assert.equal(whenText(daily('a', '14:30'), NOW), 'hoje às 14:30');
  assert.equal(whenText(daily('a', '08:00'), NOW), 'amanhã às 08:00');
  assert.deepEqual(remindersFace([daily('a', '08:00', 'Remédio')], NOW), { value: 'amanhã 08:00', sub: 'Remédio' });
  assert.deepEqual(remindersFace([daily('a', '14:30', 'Remédio')], NOW), { value: '14:30', sub: 'Remédio' });
  assert.deepEqual(remindersFace([], NOW), { value: 'Sem lembretes', sub: 'Lembretes' });
});

test('uma vez com hora que já passou hoje vale para amanhã', () => {
  const later = addReminder([], { text: 'Ligar', time: '08:00', repeat: 'once' }, 'a', NOW);
  assert.deepEqual(later, [once('a', '08:00', '2026-12-24')]);
  const today = addReminder([], { text: 'Ligar', time: '14:30', repeat: 'once' }, 'b', NOW);
  assert.deepEqual(today, [once('b', '14:30', '2026-12-23')]);
});

test('adição recusa texto vazio, hora inválida e passa do limite', () => {
  const list = [daily('a', '10:00')];
  assert.equal(addReminder(list, { text: ' ', time: '10:00', repeat: 'daily' }, 'b', NOW), list);
  assert.equal(addReminder(list, { text: 'Oi', time: '25:00', repeat: 'daily' }, 'b', NOW), list);
  const full = Array.from({ length: MAX_REMINDERS }, (_, i) => daily(`${i}`, '10:00'));
  assert.equal(addReminder(full, { text: 'Oi', time: '10:00', repeat: 'daily' }, 'x', NOW), full);
});

test('lembretes são mostrados do próximo para o último, e os de uma vez já passados somem', () => {
  const list = [daily('a', '18:00'), once('b', '09:00', '2026-12-23'), daily('c', '11:00'), once('d', '08:00', '2026-12-24')];
  assert.deepEqual(upcomingOf(list, NOW).map((r) => r.id), ['c', 'a', 'd']);
});

test('restaurar devolve o lembrete no índice, sem duplicar nem passar do limite', () => {
  const list = [daily('a', '10:00'), daily('c', '12:00')];
  assert.deepEqual(restoreReminder(list, daily('b', '11:00'), 1, NOW).map((r) => r.id), ['a', 'b', 'c']);
  assert.equal(restoreReminder(list, daily('a', '10:00'), 0, NOW), list);
});

test('uma vez já tocado não conta no limite de 20', () => {
  const expired = Array.from({ length: MAX_REMINDERS }, (_, i) => once(`${i}`, '09:30', '2026-12-23'));
  assert.equal(isFull(expired, NOW), false);
  assert.equal(addReminder(expired, { text: 'Oi', time: '11:00', repeat: 'once' }, 'x', NOW).length, MAX_REMINDERS + 1);
  assert.equal(restoreReminder(expired, daily('y', '11:00'), 0, NOW).length, MAX_REMINDERS + 1);
});

test('todo dia criado com horário já passado só avisa a partir de amanhã', () => {
  const [reminder] = addReminder([], { text: 'Remédio', time: '09:30', repeat: 'daily' }, 'a', NOW);
  assert.equal(alertKeyOf(reminder, NOW, null), null);
  assert.equal(alertKeyOf(reminder, at(24, 9, 30), null), '2026-12-24 09:30');
});

test('limpeza mantém o uma vez por 1 hora depois da hora, oculto na lista', () => {
  const stored = storedOf([once('a', '09:00', '2026-12-23'), once('b', '08:59', '2026-12-23')], NOW);
  assert.deepEqual(stored.map((r) => r.id), ['a']);
  assert.deepEqual(upcomingOf(stored, NOW), []);
  assert.equal(alertKeyOf(stored[0], NOW, null), '2026-12-23 09:00');
});

test('aviso sai na hora e uma vez só por ocorrência', () => {
  const reminder = daily('a', '10:00');
  assert.equal(alertKeyOf(reminder, at(23, 10, 0), null), '2026-12-23 10:00');
  assert.equal(alertKeyOf(reminder, at(23, 10, 5), '2026-12-23 10:00'), null);
  assert.equal(alertKeyOf(reminder, at(24, 10, 0), '2026-12-23 10:00'), '2026-12-24 10:00');
});

test('aparelho que volta até 1 hora depois ainda avisa', () => {
  assert.equal(alertKeyOf(daily('a', '09:30'), at(23, 10, 30), null), '2026-12-23 09:30');
  assert.equal(alertKeyOf(once('b', '09:00', '2026-12-23'), at(23, 10, 0), null), '2026-12-23 09:00');
});

test('aparelho que volta depois de 1 hora não avisa', () => {
  assert.equal(alertKeyOf(daily('a', '08:59'), at(23, 10, 0), null), null);
  assert.equal(alertKeyOf(once('b', '08:00', '2026-12-23'), at(23, 10, 0), null), null);
});

test('lembrete de amanhã não avisa antes da hora', () => {
  assert.equal(alertKeyOf(once('a', '08:00', '2026-12-24'), NOW, null), null);
});

test('dado estragado é ignorado na leitura', () => {
  const list = normalizeReminders([
    daily('ok', '10:00', 'Certo'),
    { id: 'hora', text: 'Errado', time: '7:00', repeat: 'daily' },
    { id: 'repete', text: 'Errado', time: '10:00', repeat: 'weekly' },
    { id: 'data', text: 'Errado', time: '10:00', repeat: 'once', date: 'amanhã' },
    { id: 'vazio', text: '  ', time: '10:00', repeat: 'daily' },
    { text: 'sem id', time: '10:00', repeat: 'daily' },
    null,
  ]);
  assert.deepEqual(list, [daily('ok', '10:00', 'Certo')]);
  assert.deepEqual(normalizeReminders('lixo'), []);
});
