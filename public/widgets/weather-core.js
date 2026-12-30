import { t } from '../i18n.js';
import { weatherInfo } from './weather-codes.js';

const RAIN_SHOWN_MIN = 10;
const RAIN_ALERT_MIN = 50;
const WEATHER_RETRY_MS = 30000;

export const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

export function shouldRetryWeather(weather, askedAt, now) {
  return weather === null && now - askedAt >= WEATHER_RETRY_MS;
}

export function tempText(temp) {
  return isNumber(temp) ? `${temp}°` : null;
}

export function feelsText(feels) {
  return isNumber(feels) ? t('Sensação: {valor}°', { valor: feels }) : null;
}

function emojiText(code, isDay) {
  return isNumber(code) ? weatherInfo(code, isDay).emoji : null;
}

export function nowText(current) {
  return [tempText(current.temp), emojiText(current.code, current.isDay)].filter(Boolean).join(' ');
}

const hasRange = (day) => isNumber(day?.max) && isNumber(day?.min);

export function rangeText(day) {
  return hasRange(day) ? `${day.max}° / ${day.min}°` : null;
}

export function tileHour(time) {
  return `${Number(time.slice(-5, -3))}h`;
}

export function rainChanceText(rain) {
  return isNumber(rain) && rain >= RAIN_SHOWN_MIN ? `💧 ${rain}%` : null;
}

export function rainAlertText(hours) {
  const hit = hours.find((h) => isNumber(h.rain) && h.rain >= RAIN_ALERT_MIN);
  return hit ? t('Chuva por volta das {hora} ({chuva}%)', { hora: hit.time, chuva: hit.rain }) : null;
}

const clockPart = (n) => String(n).padStart(2, '0');

export function otherZoneText(utcOffset, now = new Date()) {
  if (!isNumber(utcOffset) || utcOffset === -now.getTimezoneOffset() * 60) return null;
  const local = new Date(now.getTime() + utcOffset * 1000);
  return t('Agora lá: {hora}', { hora: `${clockPart(local.getUTCHours())}:${clockPart(local.getUTCMinutes())}` });
}
