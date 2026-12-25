import { dateLocale, t } from '../i18n.js';

export function weatherInfo(code, isDay = true) {
  if (code === 0) return { emoji: isDay ? '☀️' : '🌙', label: t('céu limpo') };
  if (code >= 1 && code <= 2) return { emoji: isDay ? '🌤️' : '☁️', label: t('poucas nuvens') };
  if (code === 3) return { emoji: '☁️', label: t('nublado') };
  if (code === 45 || code === 48) return { emoji: '🌫️', label: t('neblina') };
  if (code >= 51 && code <= 57) return { emoji: '🌦️', label: t('garoa') };
  if (code >= 61 && code <= 67) return { emoji: '🌧️', label: t('chuva') };
  if (code >= 71 && code <= 77) return { emoji: '🌨️', label: t('neve') };
  if (code >= 80 && code <= 82) return { emoji: '🌧️', label: t('pancadas') };
  if (code >= 95 && code <= 99) return { emoji: '⛈️', label: t('tempestade') };
  return { emoji: '☁️', label: t('tempo') };
}

const UNITS = ['B/s', 'KB/s', 'MB/s'];

export function formatBps(bps) {
  let value = bps;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) return `${Math.round(value)} B/s`;
  const fixed = value.toFixed(1);
  return `${dateLocale() === 'en-US' ? fixed : fixed.replace('.', ',')} ${UNITS[unit]}`;
}
