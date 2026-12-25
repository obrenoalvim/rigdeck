import { dateLocale, t } from '../i18n.js';

export function clockText(now, zone = '', { seconds = false, long = false } = {}) {
  const timeZone = zone || undefined;
  const time = new Intl.DateTimeFormat(dateLocale(), { timeZone, hour: '2-digit', minute: '2-digit', ...(seconds && { second: '2-digit' }) }).format(now);
  const style = long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' };
  const date = new Intl.DateTimeFormat(dateLocale(), { timeZone, ...style }).format(now).replace(/\./g, '');
  return { time, date };
}

export const zoneName = (zone) => (zone ? zone.split('/').pop().replace(/_/g, ' ') : t('Hora local'));
