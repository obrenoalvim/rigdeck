import { t } from '../i18n.js';
import { bodyText } from '../api.js';
import { hostOf, sinceText } from './uptime-core.js';

export const POLL_MS = 60_000;
export const MANUAL_MS = 30_000;
export const ROTATE_MS = 10_000;
const HEADLINES = 5;

export function headlineIndex(count, now, reduced) {
  const pool = Math.min(count, HEADLINES);
  if (pool <= 1 || reduced) return 0;
  return Math.floor(now / ROTATE_MS) % pool;
}

export function onLocalClock(view, now) {
  if (!view) return null;
  const shift = now - view.now;
  const at = (time) => (time === null ? null : time + shift);
  return {
    ...view,
    goodAt: at(view.goodAt),
    errorAt: at(view.errorAt),
    items: view.items.map((item) => ({ ...item, date: at(item.date) })),
  };
}

export function ageOf(date, now) {
  return date === null ? '' : sinceText(date, now);
}

export function headlineOf(view, now, reduced) {
  const items = view?.items ?? [];
  if (!items.length) return null;
  const item = items[headlineIndex(items.length, now, reduced)];
  return { title: item.title, ago: ageOf(item.date, now) };
}

export function statusText(view, now) {
  if (!view) return '';
  if (view.error) {
    const kept = view.goodAt === null ? t('Ainda não há notícias salvas.') : t('Mostrando as notícias buscadas {quando}.', { quando: sinceText(view.goodAt, now) });
    return t('Não deu para atualizar ({erro}). {ultimo}', { erro: bodyText(view), ultimo: kept });
  }
  return view.goodAt === null ? '' : t('Atualizado {quando}', { quando: sinceText(view.goodAt, now) });
}

export function feedNameOf(options, title, address) {
  return options?.name || title || hostOf(address);
}

export function manualReady(lastAt, now) {
  return lastAt === null || now - lastAt >= MANUAL_MS;
}
