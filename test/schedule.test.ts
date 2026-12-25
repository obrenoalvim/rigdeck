import test from 'node:test';
import assert from 'node:assert/strict';
import { dueNow, hasPowerStep, isValidSchedule, scheduleRunOf, withoutBadSchedule } from '../src/lib/schedule.js';
import type { Preset } from '../src/types.js';

const at = (day: number, h: number, m: number, s = 0) => new Date(2026, 11, day, h, m, s);
const MONDAY = 21;
const TUESDAY = 22;

const launcher = (id: string, schedule: Preset['schedule'], extra: Partial<Preset> = {}): Preset => ({
  id,
  name: id,
  kind: 'launcher',
  steps: [{ type: 'launch', target: 'C:\\Trabalho\\app.exe' }],
  schedule,
  ...extra,
});

test('dia certo roda no horário marcado, dia errado não', () => {
  assert.equal(at(MONDAY, 9, 0).getDay(), 1);
  const presets = [launcher('a', { time: '09:00', days: [1] })];
  assert.deepEqual(dueNow(presets, at(MONDAY, 9, 0, 5), new Map()).map((p) => p.id), ['a']);
  assert.deepEqual(dueNow(presets, at(TUESDAY, 9, 0, 5), new Map()), []);
});

test('roda no máximo uma vez por minuto agendado', () => {
  const presets = [launcher('a', { time: '09:00', days: [1] })];
  const last = new Map<string, number>();
  assert.equal(dueNow(presets, at(MONDAY, 9, 0, 5), last).length, 1);
  assert.equal(dueNow(presets, at(MONDAY, 9, 0, 20), last).length, 0);
  assert.equal(dueNow(presets, at(MONDAY, 9, 0, 45), last).length, 0);
});

test('scheduleRunOf: sucesso, passo com falha, falha sem motivo e exceção', () => {
  assert.deepStrictEqual(scheduleRunOf([{ ok: true }, { ok: true }], 1000), { at: 1000, ok: true });
  assert.deepStrictEqual(scheduleRunOf([{ ok: true }, { ok: false, error: 'janela sumiu' }], 1000), { at: 1000, ok: false, error: 'janela sumiu' });
  assert.deepStrictEqual(scheduleRunOf([{ ok: false }], 1000), { at: 1000, ok: false });
  assert.deepStrictEqual(scheduleRunOf(new Error('estourou'), 1000), { at: 1000, ok: false, error: 'estourou' });
  assert.equal(scheduleRunOf([{ ok: false, error: 'x'.repeat(300) }], 1000).error?.length, 200);
});

test('não roda atrasado: servidor desligado na hora ou tick após 60 segundos', () => {
  const presets = [launcher('a', { time: '09:00', days: [1] })];
  assert.deepEqual(dueNow(presets, at(MONDAY, 9, 5, 0), new Map()), []);
  assert.deepEqual(dueNow(presets, at(MONDAY, 9, 1, 0), new Map()), []);
  assert.deepEqual(dueNow(presets, at(MONDAY, 8, 59, 59), new Map()), []);
});

test('virada de meia-noite usa o dia do horário, não o do tick', () => {
  const presets = [launcher('a', { time: '23:59', days: [1] })];
  assert.equal(dueNow(presets, at(MONDAY, 23, 59, 20), new Map()).length, 1);
  assert.deepEqual(dueNow(presets, at(TUESDAY, 0, 0, 10), new Map()), []);
  const sameTimeTuesday = [launcher('b', { time: '23:59', days: [2] })];
  assert.deepEqual(dueNow(sameTimeTuesday, at(TUESDAY, 0, 0, 10), new Map()), []);
});

test('botão com Energia nunca entra, mesmo com horário no arquivo', () => {
  const presets = [launcher('a', { time: '09:00', days: [1] }, { steps: [{ type: 'power', action: 'lock' }] })];
  assert.deepEqual(dueNow(presets, at(MONDAY, 9, 0, 5), new Map()), []);
});

test('Energia na ação alternada também impede o horário', () => {
  const extra: Partial<Preset> = { altSteps: [{ type: 'power', action: 'shutdown' }] };
  const preset = launcher('a', { time: '09:00', days: [1] }, extra);
  assert.equal(hasPowerStep(preset), true);
  assert.deepEqual(dueNow([preset], at(MONDAY, 9, 0, 5), new Map()), []);
  assert.equal(withoutBadSchedule(preset).schedule, undefined);
});

test('pasta, pasta do disco, widget e botão sem passos nunca rodam', () => {
  const schedule = { time: '09:00', days: [1] };
  const presets: Preset[] = [
    { id: 'pasta', name: 'P', kind: 'folder', schedule, steps: [{ type: 'launch', target: 'x' }] },
    { id: 'disco', name: 'D', kind: 'fs-folder', path: 'C:\\', schedule },
    { id: 'widget', name: 'W', kind: 'widget', widget: { type: 'clock' }, schedule },
    { id: 'vazio', name: 'V', kind: 'launcher', schedule, steps: [] },
    { id: 'sem', name: 'S', kind: 'launcher', schedule: null, steps: [{ type: 'launch', target: 'x' }] },
  ];
  assert.deepEqual(dueNow(presets, at(MONDAY, 9, 0, 5), new Map()), []);
});

test('isValidSchedule aceita horário HH:MM e dias únicos de 0 a 6', () => {
  assert.equal(isValidSchedule({ time: '09:00', days: [1, 2, 3, 4, 5] }), true);
  assert.equal(isValidSchedule({ time: '9:00', days: [1] }), false);
  assert.equal(isValidSchedule({ time: '24:00', days: [1] }), false);
  assert.equal(isValidSchedule({ time: '09:00', days: [] }), false);
  assert.equal(isValidSchedule({ time: '09:00', days: [7] }), false);
  assert.equal(isValidSchedule({ time: '09:00', days: [1, 1] }), false);
  assert.equal(isValidSchedule(null), false);
});
