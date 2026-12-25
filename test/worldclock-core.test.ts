import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ZONES, cityView, diffText, normalizeZones, worldRows } from '../public/widgets/worldclock-core.js';

const SAO_PAULO = 'America/Sao_Paulo';
const NOW = new Date('2026-12-24T02:00:00Z');
const SIX = ['America/New_York', 'Europe/London', 'Asia/Tokyo', 'Europe/Paris', 'Asia/Dubai', 'Australia/Sydney'];

test('diferença com fuso de meia hora', () => {
  assert.equal(cityView(NOW, 'Asia/Kolkata', SAO_PAULO).diff, '+8h30');
  assert.equal(diffText(-330), '-5h30');
  assert.equal(diffText(180), '+3h');
  assert.equal(diffText(0), 'mesma hora');
});

test('ontem e amanhã na virada do dia, em relação ao aparelho', () => {
  assert.equal(cityView(NOW, SAO_PAULO, 'Asia/Tokyo').day, 'ontem');
  assert.equal(cityView(NOW, 'Asia/Tokyo', SAO_PAULO).day, 'amanhã');
  assert.equal(cityView(NOW, 'Asia/Tokyo', 'Asia/Tokyo').day, '');
});

test('horário de verão de Nova York muda a hora e a diferença', () => {
  const inverno = cityView(new Date('2026-01-15T12:00:00Z'), 'America/New_York', SAO_PAULO);
  const verao = cityView(new Date('2026-07-15T12:00:00Z'), 'America/New_York', SAO_PAULO);
  assert.equal(inverno.time, '07:00');
  assert.equal(inverno.diff, '-2h');
  assert.equal(verao.time, '08:00');
  assert.equal(verao.diff, '-1h');
});

test('fuso inválido é ignorado e nunca chega à tela', () => {
  assert.equal(cityView(NOW, 'Mars/Olympus', SAO_PAULO), null);
  assert.deepEqual(normalizeZones(['Mars/Olympus', 'Asia/Tokyo']), ['Asia/Tokyo']);
  assert.deepEqual(normalizeZones(['Mars/Olympus']), DEFAULT_ZONES);
  assert.deepEqual(normalizeZones('Asia/Tokyo'), DEFAULT_ZONES);
});

test('padrão é Nova York, Londres e Tóquio, e cidade repetida conta uma vez', () => {
  assert.deepEqual(normalizeZones(undefined), ['America/New_York', 'Europe/London', 'Asia/Tokyo']);
  assert.deepEqual(normalizeZones(['Asia/Tokyo', 'Asia/Tokyo']), ['Asia/Tokyo']);
});

test('limite de 4 cidades, e 2 no tamanho pequeno', () => {
  assert.equal(normalizeZones(SIX).length, 4);
  assert.equal(worldRows({ zones: SIX }, NOW, '2x2', SAO_PAULO).length, 4);
  assert.equal(worldRows({ zones: SIX }, NOW, '2x1', SAO_PAULO).length, 4);
  assert.deepEqual(worldRows({ zones: SIX }, NOW, '1x1', SAO_PAULO).map((row) => row.name), ['Nova York', 'Londres']);
});
