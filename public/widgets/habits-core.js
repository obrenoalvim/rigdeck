import { dateLocale, t } from '../i18n.js';
import { dayKey } from './water-core.js';

export const MAX_HABITS = 10;
export const MAX_NAME = 40;
export const MAX_DAYS = 60;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const parse = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export function dayShift(day, delta) {
  const date = parse(day);
  date.setDate(date.getDate() + delta);
  return dayKey(date);
}

export function dayName(day) {
  const date = parse(day);
  const weekday = new Intl.DateTimeFormat(dateLocale(), { weekday: 'long' }).format(date);
  const letter = new Intl.DateTimeFormat(dateLocale(), { weekday: 'narrow' }).format(date);
  const short = new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit' }).format(date);
  return { letter, label: `${weekday.slice(0, 3)} ${short}` };
}

export function recentDays(today, count = 7) {
  return Array.from({ length: count }, (_, i) => dayShift(today, i - count + 1));
}

export function normalizeName(value) {
  return String(value ?? '').trim().slice(0, MAX_NAME).trim();
}

function normalizeDone(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((day) => typeof day === 'string' && DAY.test(day)))].sort();
}

export function normalizeHabits(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((habit) => typeof habit?.id === 'string' && normalizeName(habit.name))
    .slice(0, MAX_HABITS)
    .map((habit) => ({ id: habit.id, name: normalizeName(habit.name), done: normalizeDone(habit.done) }));
}

export function addHabit(habits, name, id) {
  const clean = normalizeName(name);
  if (!clean || habits.length >= MAX_HABITS || habits.some((habit) => habit.id === id)) return habits;
  return [...habits, { id, name: clean, done: [] }];
}

export function removeHabit(habits, id) {
  return habits.filter((habit) => habit.id !== id);
}

export function restoreHabit(habits, habit, index) {
  if (habits.length >= MAX_HABITS || habits.some((h) => h.id === habit.id)) return habits;
  return [...habits.slice(0, index), habit, ...habits.slice(index)];
}

export function toggle(habit, day, now) {
  const done = habit.done.includes(day) ? habit.done.filter((d) => d !== day) : [...habit.done, day];
  const oldest = dayShift(now, 1 - MAX_DAYS);
  return { ...habit, done: done.filter((d) => d >= oldest).sort() };
}

export function setDay(habits, id, day, done, now) {
  return habits.map((habit) => (habit.id === id && habit.done.includes(day) !== done ? toggle(habit, day, now) : habit));
}

export function streak(habit, today) {
  let day = habit.done.includes(today) ? today : dayShift(today, -1);
  let count = 0;
  while (habit.done.includes(day)) {
    count += 1;
    day = dayShift(day, -1);
  }
  return count;
}

export function streakText(count) {
  if (count === 0) return t('sem sequência');
  if (count === 1) return t('1 dia');
  return t('{total} dias seguidos', { total: count });
}

export function today(habits, day) {
  return { done: habits.filter((habit) => habit.done.includes(day)).length, total: habits.length };
}

export function habitsFace(habits, day) {
  if (!habits.length) return { value: t('Toque para criar'), sub: t('Hábitos'), reached: false };
  const counts = today(habits, day);
  if (counts.done === counts.total) return { value: t('Tudo feito'), sub: t('Hábitos'), reached: true };
  return { value: `${counts.done}/${counts.total}`, sub: t('Hábitos'), reached: false };
}
