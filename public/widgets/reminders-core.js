import { t } from '../i18n.js';
import { dayKey } from './water-core.js';
import { dayShift } from './habits-core.js';

export const MAX_REMINDERS = 20;
export const MAX_TEXT = 120;
export const LATE_MS = 60 * 60_000;

export const REPEATS = ['once', 'daily'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const parse = (day, time) => {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
};

const isPending = (reminder, now) => reminder.repeat === 'daily' || parse(reminder.date, reminder.time) > now;

export const isFull = (reminders, now) => reminders.filter((r) => isPending(r, now)).length >= MAX_REMINDERS;

export function repeatLabel(repeat) {
  return repeat === 'once' ? t('Uma vez') : t('Todo dia');
}

export function normalizeText(value) {
  return String(value ?? '').trim().slice(0, MAX_TEXT).trim();
}

export function normalizeReminders(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((r) => typeof r?.id === 'string' && normalizeText(r.text) && TIME.test(r.time) && REPEATS.includes(r.repeat) && DAY.test(r.date))
    .map((r) => ({ id: r.id, text: normalizeText(r.text), time: r.time, repeat: r.repeat, date: r.date }));
}

export function addReminder(reminders, draft, id, now) {
  const text = normalizeText(draft.text);
  if (!text || !TIME.test(draft.time) || !REPEATS.includes(draft.repeat) || isFull(reminders, now)) return reminders;
  const today = dayKey(now);
  const date = parse(today, draft.time) > now ? today : dayShift(today, 1);
  return [...reminders, { id, text, time: draft.time, repeat: draft.repeat, date }];
}

export function restoreReminder(reminders, reminder, index, now) {
  if (isFull(reminders, now) || reminders.some((r) => r.id === reminder.id)) return reminders;
  return [...reminders.slice(0, index), reminder, ...reminders.slice(index)];
}

export function nextAt(reminder, now) {
  if (reminder.repeat === 'once') return parse(reminder.date, reminder.time);
  const today = dayKey(now);
  const at = parse(today, reminder.time);
  return at >= now ? at : parse(dayShift(today, 1), reminder.time);
}

export function upcomingOf(reminders, now) {
  return reminders
    .filter((r) => isPending(r, now))
    .sort((a, b) => nextAt(a, now) - nextAt(b, now))
    .slice(0, MAX_REMINDERS);
}

export function storedOf(reminders, now) {
  return reminders.filter((r) => r.repeat === 'daily' || now - parse(r.date, r.time) <= LATE_MS);
}

export function whenText(reminder, now) {
  const same = dayKey(nextAt(reminder, now)) === dayKey(now);
  return same ? t('hoje às {hora}', { hora: reminder.time }) : t('amanhã às {hora}', { hora: reminder.time });
}

export function remindersFace(reminders, now) {
  const [next] = upcomingOf(reminders, now);
  if (!next) return { value: t('Sem lembretes'), sub: t('Lembretes') };
  const tomorrow = dayKey(nextAt(next, now)) !== dayKey(now);
  return { value: tomorrow ? t('amanhã {hora}', { hora: next.time }) : next.time, sub: next.text };
}

export function dueAt(reminder, now) {
  const today = dayKey(now);
  const latest = parse(today, reminder.time) <= now ? today : dayShift(today, -1);
  const day = reminder.repeat === 'once' ? reminder.date : latest;
  const at = parse(day, reminder.time);
  return at <= now && day >= reminder.date ? at : null;
}

export function alertKeyOf(reminder, now, lastKey) {
  const at = dueAt(reminder, now);
  if (!at || now - at > LATE_MS) return null;
  const key = `${dayKey(at)} ${reminder.time}`;
  return key === lastKey ? null : key;
}
