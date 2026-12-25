import { dateLocale, t } from '../i18n.js';

export const CURRENCIES = ['USD', 'EUR', 'BRL', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'MXN'];
export const CURRENCY_TTL_MS = 3 * 60 * 60 * 1000;

const numberFormat = (decimals) => new Intl.NumberFormat(dateLocale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export function formatRate(rate) {
  return numberFormat(rate >= 1 ? 2 : 4).format(rate);
}

export function changeOf(rate, previous) {
  if (!previous) return null;
  const pct = Math.round(((rate - previous) / previous) * 10000) / 100;
  const arrow = pct > 0 ? '↑' : pct < 0 ? '↓' : '';
  return { arrow, text: `${numberFormat(2).format(Math.abs(pct))}%` };
}

export function quoteFace(quote, from, to) {
  const pair = `${from}/${to}`;
  if (!quote) return { value: '...', pair, change: '' };
  const change = changeOf(quote.rate, quote.previous);
  const changeText = change ? [change.arrow, change.text].filter(Boolean).join(' ') : '';
  return { value: formatRate(quote.rate), pair, change: changeText };
}

export function quoteDateText(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!m) return '';
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return t('Cotação de {data}', { data: new Intl.DateTimeFormat(dateLocale(), { day: '2-digit', month: '2-digit' }).format(day) });
}
