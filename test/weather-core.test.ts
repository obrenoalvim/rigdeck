import test from 'node:test';
import assert from 'node:assert';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { tempText, feelsText, nowText, rangeText, tileHour, rainChanceText, rainAlertText, otherZoneText, shouldRetryWeather } from '../public/widgets/weather-core.js';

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

test('rangeText exige máxima e mínima', () => {
  assert.strictEqual(rangeText({ max: 31, min: 18 }), '31° / 18°');
  assert.strictEqual(rangeText({ max: 0, min: -4 }), '0° / -4°');
  assert.strictEqual(rangeText({ max: null, min: 18 }), null);
  assert.strictEqual(rangeText(undefined), null);
});

test('tileHour encurta a hora para caber no botão', () => {
  assert.strictEqual(tileHour('15:00'), '15h');
  assert.strictEqual(tileHour('00:00'), '0h');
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

test('otherZoneText some no mesmo fuso do aparelho e aparece em fuso diferente', () => {
  const now = new Date('2026-12-10T10:40:00Z');
  const device = -now.getTimezoneOffset() * 60;
  assert.strictEqual(otherZoneText(device, now), null);
  assert.strictEqual(otherZoneText(null, now), null);
  assert.match(otherZoneText(device + 3600, now), /^Agora lá: \d{2}:40$/);
});
