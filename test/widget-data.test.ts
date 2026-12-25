import test from 'node:test';
import assert from 'node:assert';
import { parseWlan, rates } from '../src/lib/network.js';
import { shapeForecast, parseCity, getWeather } from '../src/lib/weather.js';

test('parseWlan le SSID e sinal em ingles e ignora BSSID', () => {
  const text = [
    '    Name                   : Wi-Fi',
    '    SSID                   : MinhaRede',
    '    BSSID                  : aa:bb:cc:dd:ee:ff',
    '    Signal                 : 87%',
  ].join('\n');
  assert.deepStrictEqual(parseWlan(text), { ssid: 'MinhaRede', signal: 87 });
});

test('parseWlan le sinal em portugues', () => {
  const text = ['    SSID                   : Casa', '    BSSID                  : 11:22:33:44:55:66', '    Sinal                  : 65%'].join('\n');
  assert.deepStrictEqual(parseWlan(text), { ssid: 'Casa', signal: 65 });
});

test('parseWlan com SSID vazia nao pega a linha seguinte', () => {
  const text = ['    SSID                   :', '    BSSID                  : aa:bb:cc:dd:ee:ff', '    Signal                 : 40%'].join('\r\n');
  assert.deepStrictEqual(parseWlan(text), { ssid: null, signal: 40 });
});

test('parseWlan sem dados retorna nulls', () => {
  assert.deepStrictEqual(parseWlan(''), { ssid: null, signal: null });
  assert.deepStrictEqual(parseWlan('    BSSID                  : aa:bb:cc:dd:ee:ff'), { ssid: null, signal: null });
});

test('rates sem amostra anterior retorna zero', () => {
  assert.deepStrictEqual(rates(null, { rx: 1000, tx: 500, at: 0 }), { downBps: 0, upBps: 0 });
});

test('rates calcula bytes por segundo', () => {
  const prev = { rx: 1000, tx: 500, at: 0 };
  const cur = { rx: 3000, tx: 1500, at: 2000 };
  assert.deepStrictEqual(rates(prev, cur), { downBps: 1000, upBps: 500 });
});

test('rates com contador que voltou retorna zero', () => {
  const prev = { rx: 5000, tx: 5000, at: 0 };
  const cur = { rx: 100, tx: 6000, at: 1000 };
  assert.deepStrictEqual(rates(prev, cur), { downBps: 0, upBps: 0 });
});

const forecastJson = (times: string[]) => ({
  utc_offset_seconds: -10800,
  current: { temperature_2m: 21.6, apparent_temperature: 23.7, weather_code: 3, is_day: 1, relative_humidity_2m: 62.4, wind_speed_10m: 13.6 },
  hourly: {
    time: times,
    temperature_2m: times.map((_, i) => 20.4 + i),
    weather_code: times.map((_, i) => i),
    precipitation_probability: times.map((_, i) => (i === 4 ? 70 : null)),
    is_day: times.map(() => 1),
  },
  daily: {
    temperature_2m_max: [25.2, 30.7],
    temperature_2m_min: [15.1, 18.4],
    weather_code: [1, 61],
  },
});

test('shapeForecast pega 12 horas a partir da primeira >= now e arredonda', () => {
  const times = Array.from({ length: 15 }, (_, i) => `2026-12-10T${String(9 + i).padStart(2, '0')}:00`);
  const out = shapeForecast(forecastJson(times), new Date('2026-12-10T11:00:00-03:00'));
  assert.deepStrictEqual(out.current, { temp: 22, feels: 24, code: 3, isDay: true, humidity: 62, wind: 14 });
  assert.strictEqual(out.hours.length, 12);
  assert.deepStrictEqual(out.hours[0], { time: '11:00', temp: 22, code: 2, rain: null, isDay: true });
  assert.deepStrictEqual(out.hours[2], { time: '13:00', temp: 24, code: 4, rain: 70, isDay: true });
  assert.deepStrictEqual(out.hours[11], { time: '22:00', temp: 33, code: 13, rain: null, isDay: true });
  assert.deepStrictEqual(out.today, { max: 25, min: 15 });
  assert.deepStrictEqual(out.tomorrow, { max: 31, min: 18, code: 61 });
});

test('shapeForecast sem nenhuma hora futura devolve faixa vazia, sem quebrar', () => {
  const times = ['2026-12-10T09:00', '2026-12-10T10:00'];
  const out = shapeForecast(forecastJson(times), new Date('2026-12-10T11:00:00-03:00'));
  assert.deepStrictEqual(out.hours, []);
  assert.deepStrictEqual(out.today, { max: 25, min: 15 });
});

test('shapeForecast devolve null para umidade, vento e chuva que o serviço não manda', () => {
  const times = ['2026-12-10T11:00', '2026-12-10T12:00'];
  const json = forecastJson(times);
  json.current.relative_humidity_2m = null as unknown as number;
  json.current.wind_speed_10m = Number.NaN;
  json.daily.temperature_2m_max = [] as unknown as number[];
  const out = shapeForecast(json, new Date('2026-12-10T11:00:00-03:00'));
  assert.strictEqual(out.current.humidity, null);
  assert.strictEqual(out.current.wind, null);
  assert.deepStrictEqual(out.today, { max: null, min: 15 });
  assert.strictEqual(out.hours[0].rain, null);
});

test('shapeForecast devolve null, e não 0, para temperatura nula', () => {
  const json = forecastJson(['2026-12-10T11:00']);
  const empty = null as unknown as number;
  json.current.temperature_2m = empty;
  json.current.apparent_temperature = empty;
  json.hourly.temperature_2m = [empty];
  json.daily.temperature_2m_max = [25, empty];
  json.daily.temperature_2m_min = [15, empty];
  const out = shapeForecast(json, new Date('2026-12-10T11:00:00-03:00'));
  assert.strictEqual(out.current.temp, null);
  assert.strictEqual(out.current.feels, null);
  assert.strictEqual(out.hours[0].temp, null);
  assert.strictEqual(out.tomorrow.max, null);
  assert.strictEqual(out.tomorrow.min, null);
});

test('shapeForecast usa o fuso que o serviço devolve: cidade a leste (Tóquio, +9h)', () => {
  const times = Array.from({ length: 15 }, (_, i) => `2026-12-10T${String(9 + i).padStart(2, '0')}:00`);
  const json = { ...forecastJson(times), utc_offset_seconds: 32400 };
  const out = shapeForecast(json, new Date('2026-12-10T01:30:00Z'));
  assert.strictEqual(out.utcOffset, 32400);
  assert.strictEqual(out.hours[0].time, '11:00');
});

test('shapeForecast usa o fuso que o serviço devolve: cidade a oeste (Nova York, -5h)', () => {
  const times = Array.from({ length: 15 }, (_, i) => `2026-12-10T${String(9 + i).padStart(2, '0')}:00`);
  const json = { ...forecastJson(times), utc_offset_seconds: -18000 };
  const out = shapeForecast(json, new Date('2026-12-10T15:30:00Z'));
  assert.strictEqual(out.hours[0].time, '11:00');
});

test('shapeForecast com desvio de meia hora (Calcutá, +5h30)', () => {
  const times = Array.from({ length: 15 }, (_, i) => `2026-12-10T${String(9 + i).padStart(2, '0')}:00`);
  const json = { ...forecastJson(times), utc_offset_seconds: 19800 };
  const out = shapeForecast(json, new Date('2026-12-10T05:45:00Z'));
  assert.strictEqual(out.hours[0].time, '12:00');
});

test('shapeForecast na virada do dia na cidade, com hora de hoje já passada', () => {
  const json = { ...forecastJson(['2026-12-10T23:00', '2026-12-11T00:00', '2026-12-11T01:00']), utc_offset_seconds: 32400 };
  const out = shapeForecast(json, new Date('2026-12-10T14:30:00Z'));
  assert.deepStrictEqual(out.hours.map((h) => h.time), ['00:00', '01:00']);
});

test('shapeForecast sem is_day deixa isDay nulo, para o painel usar a regra antiga', () => {
  const times = ['2026-12-10T11:00'];
  const json = { ...forecastJson(times), hourly: { ...forecastJson(times).hourly, is_day: undefined } };
  const out = shapeForecast(json, new Date('2026-12-10T11:00:00-03:00'));
  assert.strictEqual(out.hours[0].isDay, null);
});

const fakeService = (times: string[]) => async (input: string | URL | Request) => {
  const geocoding = String(input).includes('geocoding-api');
  return Response.json(geocoding ? { results: [{ name: 'Cidade', latitude: 1, longitude: 2 }] } : forecastJson(times));
};

test('getWeather dentro dos 10 minutos usa o cache sem devolver hora que já passou', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:55:00-03:00') });
  const fetched = t.mock.method(globalThis, 'fetch', fakeService(['2026-12-10T11:00', '2026-12-10T12:00']));
  const first = await getWeather('Relógio@1,2');
  assert.deepStrictEqual(first.hours.map((h) => h.time), ['11:00', '12:00']);
  t.mock.timers.tick(9 * 60 * 1000);
  const second = await getWeather('Relógio@1,2');
  assert.deepStrictEqual(second.hours.map((h) => h.time), ['12:00']);
  assert.strictEqual(fetched.mock.callCount(), 1);
});

test('getWeather com muitas cidades descarta a mais antiga dos dois caches', async (t) => {
  const fetched = t.mock.method(globalThis, 'fetch', fakeService(['2026-12-10T11:00']));
  for (let i = 0; i <= 50; i++) await getWeather(`Cidade ${i}`);
  const filled = fetched.mock.callCount();
  await getWeather('Cidade 50');
  assert.strictEqual(fetched.mock.callCount(), filled);
  await getWeather('Cidade 0');
  assert.strictEqual(fetched.mock.callCount(), filled + 2);
});

test('parseCity lê coordenadas e ignora nome puro', () => {
  assert.deepStrictEqual(parseCity('Barreiras@-12.15,-45.00'), { name: 'Barreiras', latitude: -12.15, longitude: -45 });
  assert.strictEqual(parseCity('Barreiras'), null);
});
