export interface Forecast {
  city: string;
  current: { temp: number; code: number; isDay: boolean };
  hours: Array<{ time: string; temp: number; code: number }>;
  tomorrow: { max: number; min: number; code: number };
}

interface OpenMeteoForecast {
  current: { temperature_2m: number; weather_code: number; is_day: number };
  hourly: { time: string[]; temperature_2m: number[]; weather_code: number[] };
  daily: { temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[] };
}

interface Geo {
  name: string;
  latitude: number;
  longitude: number;
}

const SAO_PAULO_OFFSET = '-03:00';
const FORECAST_TTL_MS = 10 * 60 * 1000;
const HOURS_SHOWN = 12;

const geoCache = new Map<string, Geo>();
const forecastCache = new Map<string, { at: number; forecast: Forecast }>();

export function shapeForecast(json: OpenMeteoForecast, now: Date): Omit<Forecast, 'city'> {
  const { time, temperature_2m, weather_code } = json.hourly;
  const start = time.findIndex((t) => Date.parse(`${t}${SAO_PAULO_OFFSET}`) >= now.getTime());
  const hours = time.slice(start, start + HOURS_SHOWN).map((t, i) => ({
    time: `${t.slice(11, 13)}:00`,
    temp: Math.round(temperature_2m[start + i]),
    code: weather_code[start + i],
  }));
  return {
    current: {
      temp: Math.round(json.current.temperature_2m),
      code: json.current.weather_code,
      isDay: json.current.is_day === 1,
    },
    hours,
    tomorrow: {
      max: Math.round(json.daily.temperature_2m_max[1]),
      min: Math.round(json.daily.temperature_2m_min[1]),
      code: json.daily.weather_code[1],
    },
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
  geoCache.set(key, geo);
  return geo;
}

export async function getWeather(city: string): Promise<Forecast> {
  const key = city.toLowerCase();
  const cached = forecastCache.get(key);
  if (cached && Date.now() - cached.at < FORECAST_TTL_MS) return cached.forecast;
  const geo = await geocode(city);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}` +
    '&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code' +
    '&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=America%2FSao_Paulo&forecast_days=2';
  const json = await fetchJson<OpenMeteoForecast>(url);
  const forecast: Forecast = { city: geo.name, ...shapeForecast(json, new Date()) };
  forecastCache.set(key, { at: Date.now(), forecast });
  return forecast;
}
