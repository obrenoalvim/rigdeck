import { t } from '../i18n.js';
import { weatherInfo } from './weather-codes.js';

const RAIN_SHOWN_MIN = 10;
const RAIN_ALERT_MIN = 50;
const WEATHER_RETRY_MS = 30000;

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

export function shouldRetryWeather(weather, askedAt, now) {
  return weather === null && now - askedAt >= WEATHER_RETRY_MS;
}

export function joinParts(...parts) {
  const shown = parts.filter(Boolean);
  return shown.length ? shown.join(' · ') : '';
}

export function humidityText(humidity) {
  return isNumber(humidity) ? t('Umidade {valor}%', { valor: humidity }) : null;
}

export function windText(wind) {
  return isNumber(wind) ? t('Vento {valor} km/h', { valor: wind }) : null;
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

export function todayText(today) {
  return hasRange(today) ? t('Hoje: {max}° / {min}°', { max: today.max, min: today.min }) : null;
}

export function tomorrowText(next) {
  if (!hasRange(next)) return null;
  return [t('Amanhã: {max}° / {min}°', { max: next.max, min: next.min }), emojiText(next.code)].filter(Boolean).join(' ');
}

export function shortDaysText(today, next) {
  const short = (label, day) => (hasRange(day) ? `${label} ${day.max}/${day.min}°` : null);
  const tomorrow = [short(t('Amanhã'), next), hasRange(next) && emojiText(next.code)].filter(Boolean).join(' ');
  return joinParts(short(t('Hoje'), today), tomorrow);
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
