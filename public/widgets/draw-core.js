import { t } from '../i18n.js';

export const MODES = ['coin', 'dice', 'list'];
export const SIDES = [4, 6, 8, 10, 12, 20, 100];
export const MAX_ITEMS = 30;
export const MAX_ITEM_LENGTH = 40;
export const MIN_ITEMS = 2;
export const HISTORY_SIZE = 5;
export const MODE_ICONS = { coin: '🪙', dice: '🎲', list: '📋' };

const RANGE = 2 ** 32;

export const modeLabel = (mode) => ({ coin: t('Cara ou coroa'), dice: t('Dado'), list: t('Sorteio de lista') })[mode];

export function secureUint32() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

export function normalizeMode(value) {
  return MODES.includes(value) ? value : 'coin';
}

export function normalizeSides(value) {
  const n = Number(value);
  return SIDES.includes(n) ? n : 6;
}

export function normalizeItems(value) {
  const lines = Array.isArray(value) ? value : String(value ?? '').split('\n');
  return lines
    .map((line) => Array.from(String(line).trim()).slice(0, MAX_ITEM_LENGTH).join('').trim())
    .filter(Boolean)
    .slice(0, MAX_ITEMS);
}

export function normalizeOptions(options) {
  return {
    mode: normalizeMode(options?.mode),
    sides: normalizeSides(options?.sides),
    items: normalizeItems(options?.items),
  };
}

export function withChanges(options, changes) {
  return normalizeOptions({ ...normalizeOptions(options), ...changes });
}

export function pick(max, random) {
  const limit = RANGE - (RANGE % max);
  for (;;) {
    const value = random();
    if (value < limit) return value % max;
  }
}

export function canDraw(options) {
  return options.mode !== 'list' || options.items.length >= MIN_ITEMS;
}

export function rollOf(options, random) {
  if (options.mode === 'coin') return pick(2, random) === 0 ? t('Cara') : t('Coroa');
  if (options.mode === 'dice') return String(pick(options.sides, random) + 1);
  return options.items[pick(options.items.length, random)];
}

export function candidatesOf(options) {
  if (options.mode === 'coin') return [t('Cara'), t('Coroa')];
  if (options.mode === 'dice') return Array.from({ length: options.sides }, (_, i) => String(i + 1));
  return options.items;
}

export function remember(history, result) {
  return [result, ...history].slice(0, HISTORY_SIZE);
}

export function modeText(options) {
  if (options.mode === 'dice') return t('Dado de {lados} lados', { lados: options.sides });
  return modeLabel(options.mode);
}

export function drawFace(options, last) {
  return { icon: MODE_ICONS[options.mode], value: last ?? modeText(options), sub: last === undefined ? t('Toque para sortear') : modeText(options) };
}
