import { bodyText } from './api.js';
import { dateLocale, t } from './i18n.js';

const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];
const DAY_MS = 86400000;

function sameDays(a, b) {
  return a.length === b.length && a.every((d, i) => d === b[i]);
}

function weekdayShort(day) {
  return new Intl.DateTimeFormat(dateLocale(), { weekday: 'short' }).format(new Date(2024, 0, 7 + day)).replace('.', '');
}

function joinList(items) {
  if (items.length <= 1) return items.join('');
  return t('{inicio} e {fim}', { inicio: items.slice(0, -1).join(', '), fim: items[items.length - 1] });
}

export function daysText(days) {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return t('todos os dias');
  if (sameDays(sorted, WEEKDAYS)) return t('seg a sex');
  if (sameDays(sorted, WEEKEND)) return t('sáb e dom');
  return joinList(sorted.map(weekdayShort));
}

export function nextRunAt(schedule, now) {
  const [hours, minutes] = schedule.time.split(':').map(Number);
  for (let offset = 0; offset <= 7; offset++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hours, minutes);
    if (at > now && schedule.days.includes(at.getDay())) return at;
  }
  return null;
}

function dayOffset(at, now) {
  return Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / DAY_MS);
}

function clockOf(date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function nextRunText(schedule, now) {
  const at = nextRunAt(schedule, now);
  if (!at) return '';
  const offset = dayOffset(at, now);
  if (offset === 0) return t('hoje às {hora}', { hora: schedule.time });
  if (offset === 1) return t('amanhã às {hora}', { hora: schedule.time });
  return t('{dia} às {hora}', { dia: weekdayShort(at.getDay()), hora: schedule.time });
}

export function lastRunText(run, now) {
  const at = new Date(run.at);
  const offset = dayOffset(at, now);
  const day = offset === 0 ? t('hoje') : offset === -1 ? t('ontem') : weekdayShort(at.getDay());
  const when = t('{dia} às {hora}', { dia: day, hora: clockOf(at) });
  if (run.ok) return t('Rodou {quando}', { quando: when });
  return run.error ? t('Falhou {quando}: {erro}', { quando: when, erro: bodyText(run) }) : t('Falhou {quando}', { quando: when });
}

export function upcomingSchedules(presets, now) {
  return presets
    .filter((preset) => preset.schedule)
    .map((preset) => ({ preset, at: nextRunAt(preset.schedule, now) }))
    .filter((item) => item.at)
    .sort((a, b) => a.at - b.at);
}
