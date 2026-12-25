import { dateLocale, t } from '../i18n.js';

export const MAX_CITIES = 4;
export const CITIES = [
  'America/Sao_Paulo',
  'America/New_York',
  'America/Los_Angeles',
  'America/Chicago',
  'America/Mexico_City',
  'America/Bogota',
  'America/Argentina/Buenos_Aires',
  'Europe/Lisbon',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Africa/Lagos',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Shanghai',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Australia/Sydney',
  'Pacific/Auckland',
  'Pacific/Honolulu',
];
export const DEFAULT_ZONES = ['America/New_York', 'Europe/London', 'Asia/Tokyo'];

export function cityName(zone) {
  const names = {
    'America/Sao_Paulo': t('São Paulo'),
    'America/New_York': t('Nova York'),
    'America/Los_Angeles': t('Los Angeles'),
    'America/Chicago': t('Chicago'),
    'America/Mexico_City': t('Cidade do México'),
    'America/Bogota': t('Bogotá'),
    'America/Argentina/Buenos_Aires': t('Buenos Aires'),
    'Europe/Lisbon': t('Lisboa'),
    'Europe/London': t('Londres'),
    'Europe/Paris': t('Paris'),
    'Europe/Berlin': t('Berlim'),
    'Europe/Moscow': t('Moscou'),
    'Africa/Cairo': t('Cairo'),
    'Africa/Johannesburg': t('Joanesburgo'),
    'Africa/Lagos': t('Lagos'),
    'Asia/Dubai': t('Dubai'),
    'Asia/Kolkata': t('Nova Délhi'),
    'Asia/Shanghai': t('Pequim'),
    'Asia/Singapore': t('Singapura'),
    'Asia/Hong_Kong': t('Hong Kong'),
    'Asia/Tokyo': t('Tóquio'),
    'Asia/Seoul': t('Seul'),
    'Australia/Sydney': t('Sydney'),
    'Pacific/Auckland': t('Auckland'),
    'Pacific/Honolulu': t('Honolulu'),
  };
  return names[zone];
}

const pad = (n) => String(n).padStart(2, '0');

export function normalizeZones(value) {
  const zones = Array.isArray(value) ? [...new Set(value.filter((zone) => CITIES.includes(zone)))].slice(0, MAX_CITIES) : [];
  return zones.length ? zones : [...DEFAULT_ZONES];
}

export function diffText(minutes) {
  if (minutes === 0) return t('mesma hora');
  const abs = Math.abs(minutes);
  const m = abs % 60;
  return `${minutes > 0 ? '+' : '-'}${Math.floor(abs / 60)}h${m || ''}`;
}

function wallOf(now, zone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(now);
  return Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
}

const utcOf = (w) => Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
const dayOf = (w) => Date.UTC(w.year, w.month - 1, w.day);

export function cityView(now, zone, local) {
  if (!CITIES.includes(zone)) return null;
  const wall = wallOf(now, zone);
  const here = wallOf(now, local);
  const dayShift = Math.round((dayOf(wall) - dayOf(here)) / 864e5);
  return {
    zone,
    name: cityName(zone),
    time: `${pad(wall.hour)}:${pad(wall.minute)}`,
    date: new Intl.DateTimeFormat(dateLocale(), { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' }).format(now),
    day: dayShift === -1 ? t('ontem') : dayShift === 1 ? t('amanhã') : '',
    diff: diffText(Math.round((utcOf(wall) - utcOf(here)) / 60000)),
  };
}

export function worldRows(options, now, size, local) {
  const limit = size === '1x1' ? 2 : MAX_CITIES;
  return normalizeZones(options?.zones).slice(0, limit).map((zone) => cityView(now, zone, local));
}
