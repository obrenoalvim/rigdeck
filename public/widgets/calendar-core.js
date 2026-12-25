import { dateLocale, t } from '../i18n.js';
import { daysUntil } from './countdown-core.js';

const weekdayName = (date) => date.toLocaleDateString(dateLocale(), { weekday: 'long' });
const monthName = (date) => date.toLocaleDateString(dateLocale(), { month: 'long' });
export const weekdayNames = () => Array.from({ length: 7 }, (_, i) => weekdayName(new Date(2024, 0, 7 + i)));
export const monthNames = () => Array.from({ length: 12 }, (_, i) => monthName(new Date(2024, i, 1)));

const FIXED = [
  { month: 1, day: 1, name: () => t('Confraternização Universal'), short: () => t('Ano Novo') },
  { month: 4, day: 21, name: () => t('Tiradentes'), short: () => t('Tiradentes') },
  { month: 5, day: 1, name: () => t('Dia do Trabalho'), short: () => t('Trabalho') },
  { month: 9, day: 7, name: () => t('Independência'), short: () => t('Independência') },
  { month: 10, day: 12, name: () => t('Nossa Senhora Aparecida'), short: () => t('Aparecida') },
  { month: 11, day: 2, name: () => t('Finados'), short: () => t('Finados') },
  { month: 11, day: 15, name: () => t('Proclamação da República'), short: () => t('Proclamação') },
  { month: 11, day: 20, name: () => t('Consciência Negra'), short: () => t('Consciência Negra'), since: 2024 },
  { month: 12, day: 25, name: () => t('Natal'), short: () => t('Natal') },
];

const pad = (n) => String(n).padStart(2, '0');

export function dateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function easterOf(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

export function holidaysOf(year) {
  const easter = easterOf(year);
  const dated = FIXED.filter((h) => year >= (h.since ?? 0)).map((h) => ({ date: new Date(year, h.month - 1, h.day), name: h.name(), short: h.short() }));
  dated.push({ date: new Date(year, easter.getMonth(), easter.getDate() - 2), name: t('Sexta-feira Santa'), short: t('Sexta Santa') });
  return dated.map((h) => ({ key: dateKey(h.date), name: h.name, short: h.short })).sort((a, b) => a.key.localeCompare(b.key));
}

export function holidaysOfMonth(year, month) {
  const prefix = dateKey(new Date(year, month, 1)).slice(0, 7);
  return holidaysOf(year).filter((h) => h.key.startsWith(prefix));
}

export function monthWeeks(year, month) {
  const cells = Array.from({ length: new Date(year, month, 1).getDay() }, () => null);
  const days = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= days; day++) cells.push(new Date(year, month, day));
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function nextHoliday(now) {
  for (const year of [now.getFullYear(), now.getFullYear() + 1]) {
    const next = holidaysOf(year).find((h) => daysUntil(h.key, now) >= 0);
    if (next) return { ...next, days: daysUntil(next.key, now) };
  }
  return null;
}

export function nextHolidayText(next) {
  if (!next) return '';
  const when = next.days === 0 ? t('hoje') : next.days === 1 ? t('em 1 dia') : t('em {dias} dias', { dias: next.days });
  return t('Próximo feriado: {feriado}, {quando}', { feriado: next.name, quando: when });
}

export function calendarFace(now) {
  const key = dateKey(now);
  const holiday = holidaysOf(now.getFullYear()).find((h) => h.key === key);
  const second = holiday ? holiday.short : monthName(now).slice(0, 3);
  return { value: String(now.getDate()), sub: `${weekdayName(now).slice(0, 3)}, ${second}` };
}
