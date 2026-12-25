import test from 'node:test';
import assert from 'node:assert';
import './pt-locale.js';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { weatherInfo, formatBps } from '../public/widgets/weather-codes.js';

test('weatherInfo: céu limpo de dia e de noite', () => {
  assert.deepStrictEqual(weatherInfo(0), { emoji: '☀️', label: 'céu limpo' });
  assert.deepStrictEqual(weatherInfo(0, false), { emoji: '🌙', label: 'céu limpo' });
});

test('weatherInfo: chuva, tempestade e código desconhecido', () => {
  assert.strictEqual(weatherInfo(63).label, 'chuva');
  assert.strictEqual(weatherInfo(95).emoji, '⛈️');
  assert.deepStrictEqual(weatherInfo(999), { emoji: '☁️', label: 'tempo' });
});

test('formatBps: unidades em base 1024 com vírgula', () => {
  assert.strictEqual(formatBps(0), '0 B/s');
  assert.strictEqual(formatBps(512), '512 B/s');
  assert.strictEqual(formatBps(12595), '12,3 KB/s');
  assert.strictEqual(formatBps(4718592), '4,5 MB/s');
});
