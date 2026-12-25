import test from 'node:test';
import assert from 'node:assert';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { joinParts, humidityText, windText, tempText, feelsText, nowText, todayText, tomorrowText, shortDaysText, rainChanceText, rainAlertText, otherZoneText, shouldRetryWeather } from '../public/widgets/weather-core.js';

test('clima que falhou é pedido de novo só depois de 30 s', () => {
  assert.strictEqual(shouldRetryWeather(null, 1000, 30999), false);
  assert.strictEqual(shouldRetryWeather(null, 1000, 31000), true);
  assert.strictEqual(shouldRetryWeather({ city: 'Recife' }, 1000, 60000), false);
  assert.strictEqual(shouldRetryWeather(undefined, undefined, 60000), false);
});

test('temperatura, sensação e agora omitem campo nulo', () => {
  assert.strictEqual(tempText(0), '0°');
  assert.strictEqual(tempText(null), null);
  assert.strictEqual(feelsText(24), 'Sensação: 24°');
  assert.strictEqual(feelsText(null), null);
  assert.strictEqual(nowText({ temp: 22, code: 0, isDay: true }), '22° ☀️');
  assert.strictEqual(nowText({ temp: null, code: 0, isDay: true }), '☀️');
  assert.strictEqual(nowText({ temp: null, code: null, isDay: true }), '');
});

test('tomorrowText e shortDaysText omitem dia sem temperatura', () => {
  const today = { max: 31, min: 18 };
  const next = { max: 30, min: 17, code: 63 };
  const empty = { max: null, min: null, code: 63 };
  assert.strictEqual(tomorrowText(next), 'Amanhã: 30° / 17° 🌧️');
  assert.strictEqual(tomorrowText({ ...next, code: null }), 'Amanhã: 30° / 17°');
  assert.strictEqual(tomorrowText(empty), null);
  assert.strictEqual(shortDaysText(today, next), 'Hoje 31/18° · Amanhã 30/17° 🌧️');
  assert.strictEqual(shortDaysText(today, empty), 'Hoje 31/18°');
  assert.strictEqual(shortDaysText({ max: null, min: null }, empty), '');
});

test('rainAlertText usa a primeira hora com 50% ou mais', () => {
  const hours = [
    { time: '15:00', rain: 10 },
    { time: '16:00', rain: 49 },
    { time: '17:00', rain: 70 },
    { time: '18:00', rain: 90 },
  ];
  assert.strictEqual(rainAlertText(hours), 'Chuva por volta das 17:00 (70%)');
});

test('rainAlertText sem hora de 50% ou mais, ou com chance nula, não mostra nada', () => {
  assert.strictEqual(rainAlertText([{ time: '15:00', rain: 49 }]), null);
  assert.strictEqual(rainAlertText([{ time: '15:00', rain: null }]), null);
  assert.strictEqual(rainAlertText([]), null);
});

test('rainChanceText só aparece a partir de 10%', () => {
  assert.strictEqual(rainChanceText(9), null);
  assert.strictEqual(rainChanceText(10), '💧 10%');
  assert.strictEqual(rainChanceText(null), null);
});

test('humidityText e windText ignoram valor ausente ou inválido', () => {
  assert.strictEqual(humidityText(62), 'Umidade 62%');
  assert.strictEqual(windText(14), 'Vento 14 km/h');
  assert.strictEqual(humidityText(null), null);
  assert.strictEqual(windText(Number.NaN), null);
});

test('todayText exige máxima e mínima', () => {
  assert.strictEqual(todayText({ max: 31, min: 18 }), 'Hoje: 31° / 18°');
  assert.strictEqual(todayText({ max: null, min: 18 }), null);
  assert.strictEqual(todayText(undefined), null);
});

test('joinParts junta só o que existe', () => {
  assert.strictEqual(joinParts('Umidade 62%', null, 'Vento 14 km/h'), 'Umidade 62% · Vento 14 km/h');
  assert.strictEqual(joinParts(null, null), '');
});

test('otherZoneText some no mesmo fuso do aparelho e aparece em fuso diferente', () => {
  const now = new Date('2026-12-10T10:40:00Z');
  const device = -now.getTimezoneOffset() * 60;
  assert.strictEqual(otherZoneText(device, now), null);
  assert.strictEqual(otherZoneText(null, now), null);
  assert.match(otherZoneText(device + 3600, now), /^Agora lá: \d{2}:40$/);
});
