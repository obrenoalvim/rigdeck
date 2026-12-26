import { KeyedError } from './messages.js';
export interface Forecast {
  city: string;
  utcOffset: number;
  current: { temp: number | null; feels: number | null; code: number; isDay: boolean; humidity: number | null; wind: number | null };
  today: { max: number | null; min: number | null };
  hours: Array<{ time: string; temp: number | null; code: number; rain: number | null; isDay: boolean | null }>;
  tomorrow: { max: number | null; min: number | null; code: number };
}

interface OpenMeteoForecast {
  utc_offset_seconds: number;
  current: {
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    is_day: number;
    relative_humidity_2m: number | null;
    wind_speed_10m: number | null;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    weather_code: number[];
    precipitation_probability?: Array<number | null>;
    is_day?: Array<number | null>;
  };
  daily: { temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[] };
}

interface Geo {
  name: string;
  latitude: number;
  longitude: number;
}

interface CachedForecast {
  at: number;
  name: string;
  json: OpenMeteoForecast;
}

const FORECAST_TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 10_000;
const HOURS_SHOWN = 12;
const CITIES_CACHED = 50;

const geoCache = new Map<string, Geo>();
const forecastCache = new Map<string, CachedForecast>();

const num = (v: number | null | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);

function remember<T>(cache: Map<string, T>, key: string, value: T): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size <= CITIES_CACHED) return;
  const oldest = cache.keys().next().value;
  if (oldest !== undefined) cache.delete(oldest);
}

export function shapeForecast(json: OpenMeteoForecast, now: Date): Omit<Forecast, 'city'> {
  const { time, temperature_2m, weather_code, precipitation_probability, is_day } = json.hourly;
  const instantOf = (t: string) => Date.parse(`${t}Z`) - json.utc_offset_seconds * 1000;
  const start = time.findIndex((t) => instantOf(t) >= now.getTime());
  const hours = start < 0 ? [] : time.slice(start, start + HOURS_SHOWN).map((t, i) => ({
    time: `${t.slice(11, 13)}:00`,
    temp: num(temperature_2m[start + i]),
    code: weather_code[start + i],
    rain: num(precipitation_probability?.[start + i]),
    isDay: is_day?.[start + i] == null ? null : is_day[start + i] === 1,
  }));
  return {
    utcOffset: json.utc_offset_seconds,
    current: {
      temp: num(json.current.temperature_2m),
      feels: num(json.current.apparent_temperature),
      code: json.current.weather_code,
      isDay: json.current.is_day === 1,
      humidity: num(json.current.relative_humidity_2m),
      wind: num(json.current.wind_speed_10m),
    },
    today: { max: num(json.daily.temperature_2m_max[0]), min: num(json.daily.temperature_2m_min[0]) },
    hours,
    tomorrow: {
      max: num(json.daily.temperature_2m_max[1]),
      min: num(json.daily.temperature_2m_min[1]),
      code: json.daily.weather_code[1],
    },
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new KeyedError('HTTP {codigo}', { codigo: res.status });
  return (await res.json()) as T;
}

export function parseCity(city: string): Geo | null {
  const m = /^(.+)@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(city);
  return m ? { name: m[1], latitude: Number(m[2]), longitude: Number(m[3]) } : null;
}

export async function searchCities(query: string): Promise<Array<{ label: string; value: string }>> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=pt&format=json`;
  const json = await fetchJson<{ results?: Array<Geo & { admin1?: string; country?: string }> }>(url);
  return (json.results ?? []).map((r) => ({
    label: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
    value: `${r.name}@${r.latitude.toFixed(4)},${r.longitude.toFixed(4)}`,
  }));
}

async function geocode(city: string): Promise<Geo> {
  const exact = parseCity(city);
  if (exact) return exact;
  const key = city.toLowerCase();
  const cached = geoCache.get(key);
  if (cached) return cached;
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=pt&format=json`;
  const json = await fetchJson<{ results?: Geo[] }>(url);
  const geo = json.results?.[0];
  if (!geo) throw new Error('cidade nao encontrada');
  remember(geoCache, key, geo);
  return geo;
}

export async function getWeather(city: string): Promise<Forecast> {
  const key = city.toLowerCase();
  const cached = forecastCache.get(key);
  if (cached && Date.now() - cached.at < FORECAST_TTL_MS) return { city: cached.name, ...shapeForecast(cached.json, new Date()) };
  const geo = await geocode(city);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,is_day' +
    '&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=2';
  const json = await fetchJson<OpenMeteoForecast>(url);
  remember(forecastCache, key, { at: Date.now(), name: geo.name, json });
  return { city: geo.name, ...shapeForecast(json, new Date()) };
}
