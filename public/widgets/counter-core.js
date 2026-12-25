import { t } from '../i18n.js';

export const MIN_VALUE = -999999;
export const MAX_VALUE = 999999;
export const STEPS = [1, 5, 10];
export const MAX_NAME = 24;
export const DEFAULT_NAME = 'Contador';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function normalizeValue(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= MIN_VALUE && n <= MAX_VALUE ? n : 0;
}

export function normalizeStep(value) {
  const n = Number(value);
  return STEPS.includes(n) ? n : 1;
}

export function normalizeName(value) {
  const name = Array.from(String(value ?? '').trim()).slice(0, MAX_NAME).join('').trim();
  return name || DEFAULT_NAME;
}

export function addCount(value, step, direction) {
  return clamp(value + direction * normalizeStep(step), MIN_VALUE, MAX_VALUE);
}

export function withChanges(options, changes) {
  const merged = { ...options, ...changes };
  return { value: normalizeValue(merged.value), step: normalizeStep(merged.step), name: normalizeName(merged.name) };
}

export function counterFace(options) {
  const { value, step, name } = withChanges(options, {});
  return { value, step, name: name === DEFAULT_NAME ? t('Contador') : name, text: String(value) };
}
