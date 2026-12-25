import { t } from '../i18n.js';

export const DEFAULT_GOAL = 8;
export const MAX_GOAL = 20;
export const MAX_COUNT = 99;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function dayKey(now) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function normalizeGoal(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_GOAL ? n : DEFAULT_GOAL;
}

export function countOn(options, today) {
  if (options?.day !== today) return 0;
  const n = Number(options.count);
  return Number.isInteger(n) ? clamp(n, 0, MAX_COUNT) : 0;
}

export function addCups(count, delta) {
  return clamp(count + delta, 0, MAX_COUNT);
}

export function progressPercent(count, goal) {
  return clamp(Math.round((count / goal) * 100), 0, 100);
}

export function waterFace(options, today) {
  const goal = normalizeGoal(options?.goal);
  const count = countOn(options, today);
  return {
    count,
    goal,
    value: String(count),
    sub: t('de {total}', { total: goal }),
    percent: progressPercent(count, goal),
    reached: count >= goal,
  };
}
