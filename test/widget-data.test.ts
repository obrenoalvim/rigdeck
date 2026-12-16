import test from 'node:test';
import assert from 'node:assert';
import { parseWlan, rates } from '../src/lib/network.js';
import { shapeForecast, parseCity } from '../src/lib/weather.js';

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

test('shapeForecast pega 12 horas a partir da primeira >= now e arredonda', () => {
  const times = Array.from({ length: 15 }, (_, i) => `2026-12-10T${String(9 + i).padStart(2, '0')}:00`);
  const json = {
    current: { temperature_2m: 21.6, weather_code: 3, is_day: 1 },
    hourly: {
      time: times,
      temperature_2m: times.map((_, i) => 20.4 + i),
      weather_code: times.map((_, i) => i),
    },
    daily: {
      temperature_2m_max: [25.2, 30.7],
      temperature_2m_min: [15.1, 18.4],
      weather_code: [1, 61],
    },
  };
  const out = shapeForecast(json, new Date('2026-12-10T11:00:00-03:00'));
  assert.deepStrictEqual(out.current, { temp: 22, code: 3, isDay: true });
  assert.strictEqual(out.hours.length, 12);
  assert.deepStrictEqual(out.hours[0], { time: '11:00', temp: 22, code: 2 });
  assert.deepStrictEqual(out.hours[11], { time: '22:00', temp: 33, code: 13 });
  assert.deepStrictEqual(out.tomorrow, { max: 31, min: 18, code: 61 });
});

test('parseCity lê coordenadas e ignora nome puro', () => {
  assert.deepStrictEqual(parseCity('Barreiras@-12.15,-45.00'), { name: 'Barreiras', latitude: -12.15, longitude: -45 });
  assert.strictEqual(parseCity('Barreiras'), null);
});
