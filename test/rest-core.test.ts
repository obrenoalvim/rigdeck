import test from 'node:test';
import assert from 'node:assert/strict';
import './pt-locale.js';
import { REST_KEY, REST_STEP_PX, restBlockedBy, restDateText, restMinutesOf, restOffset, restRearmsOn, restTrackText, restWeatherCity, writeRestMinutes } from '../public/rest-core.js';

test('mudança em outra aba só rearma o descanso com a tela fechada', () => {
  assert.equal(restRearmsOn('outra-chave', false), false);
  assert.equal(restRearmsOn(REST_KEY, true), false);
  assert.equal(restRearmsOn(REST_KEY, false), true);
});

test('a faixa só aparece quando há música tocando', () => {
  assert.equal(restTrackText({ playing: true, title: 'Faixa', artist: 'Banda' }), 'Faixa · Banda');
  assert.equal(restTrackText({ playing: true, title: 'Faixa' }), 'Faixa');
  assert.equal(restTrackText({ playing: false, title: 'Faixa', artist: 'Banda' }), '');
  assert.equal(restTrackText(null), '');
});

test('a cidade do clima vem de qualquer widget do deck, mesmo dentro de pasta', () => {
  const presets = [
    { kind: 'folder', id: 'pasta' },
    { widget: { type: 'weather', options: { city: '' } } },
    { parentId: 'pasta', widget: { type: 'weather', options: { city: 'Recife' } } },
  ];
  assert.equal(restWeatherCity(presets), 'Recife');
  assert.equal(restWeatherCity([{ widget: { type: 'clock' } }]), '');
});

function fakeStorage(value: string | null | 'throw') {
  const map = new Map<string, string>();
  if (value !== null && value !== 'throw') map.set(REST_KEY, value);
  return {
    getItem(key: string) {
      if (value === 'throw') throw new Error('indisponível');
      return map.get(key) ?? null;
    },
    setItem(key: string, v: string) {
      map.set(key, v);
    },
    removeItem(key: string) {
      map.delete(key);
    },
    get size() {
      return map.size;
    },
  };
}

test('sem preferência, valor inválido ou storage quebrado, a tela de descanso fica desligada', () => {
  assert.equal(restMinutesOf(fakeStorage(null) as Storage), 0);
  assert.equal(restMinutesOf(fakeStorage('7') as Storage), 0);
  assert.equal(restMinutesOf(fakeStorage('throw') as Storage), 0);
  assert.equal(restMinutesOf(fakeStorage('15') as Storage), 15);
});

test('gravar 0 apaga a chave e gravar um minuto válido a mantém', () => {
  const storage = fakeStorage('5');
  writeRestMinutes(storage as Storage, 0);
  assert.equal(storage.size, 0);
  writeRestMinutes(storage as Storage, 30);
  assert.equal(restMinutesOf(storage as Storage), 30);
});

test('não entra com painel aberto, arraste, Pomodoro, Timer, Treino ou Touchpad na tela', () => {
  const livre = { overlayOpen: false, dragging: false, widgetTypes: new Set(['clock', 'weather', 'music']) };
  assert.equal(restBlockedBy(livre), false);
  assert.equal(restBlockedBy({ ...livre, overlayOpen: true }), true);
  assert.equal(restBlockedBy({ ...livre, dragging: true }), true);
  for (const type of ['timer', 'pomodoro', 'interval', 'touchpad']) {
    assert.equal(restBlockedBy({ ...livre, widgetTypes: new Set([type]) }), true, type);
  }
});

test('deslocamento nunca passa da folga da tela, em tela grande, pequena ou sem folga', () => {
  for (const room of [
    { x: 300, y: 400 },
    { x: 10, y: 5 },
    { x: 0, y: 0 },
    { x: -80, y: -20 },
  ]) {
    for (let minute = 0; minute < 40; minute++) {
      const { x, y } = restOffset(minute, room);
      assert.ok(Math.abs(x) <= Math.max(0, room.x), `x ${x} em ${JSON.stringify(room)}`);
      assert.ok(Math.abs(y) <= Math.max(0, room.y), `y ${y} em ${JSON.stringify(room)}`);
      assert.ok(Math.abs(x) <= REST_STEP_PX && Math.abs(y) <= REST_STEP_PX);
    }
  }
});

test('o conteúdo muda de lugar a cada minuto quando há folga', () => {
  const room = { x: 300, y: 300 };
  const positions = new Set<string>();
  for (let minute = 0; minute < 9; minute++) {
    const { x, y } = restOffset(minute, room);
    positions.add(`${x},${y}`);
  }
  assert.equal(positions.size, 9);
  assert.deepEqual(restOffset(0, room), restOffset(9, room));
});

test('a data sai por extenso em português, com dia da semana e mês', () => {
  const text = restDateText(new Date(2026, 11, 24, 12));
  assert.equal(text, 'quinta-feira, 24 de dezembro');
});
