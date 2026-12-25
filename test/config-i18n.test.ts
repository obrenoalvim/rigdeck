import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../public/i18n-en.js';
import { setDictionary } from '../public/i18n.js';
import { describePreset } from '../public/config/catalog.js';
import { daysText, lastRunText, nextRunText } from '../public/agenda-core.js';

function inEnglish(run: () => void) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (key: string) => (key === 'rigdeck.lang' ? 'en' : null) }, configurable: true });
  setDictionary(en);
  try {
    run();
  } finally {
    setDictionary({});
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
}

const SEG_5_JAN_2026 = new Date(2026, 0, 5, 10, 0);

test('resumo do passo sai em inglês', () => {
  inEnglish(() => {
    assert.equal(describePreset({ kind: 'launcher', steps: [{ type: 'key', key: 'F11' }] }), 'Key: F11 (full screen)');
    assert.equal(describePreset({ kind: 'launcher', steps: [{ type: 'power', action: 'lock' }] }), 'Power: Lock the PC');
    assert.equal(describePreset({ kind: 'launcher', steps: [{ type: 'cmd' }, { type: 'cmd' }] }), 'Multi action (2 steps)');
    assert.equal(describePreset({ kind: 'widget', widget: { type: 'uptime' } }), 'Widget: Site status');
    assert.equal(
      describePreset({ kind: 'launcher', steps: [{ type: 'audio', target: 'master', volume: 60, muted: false, deviceId: 'f', deviceName: 'Fone' }] }),
      'PC sound: 60%, with sound, Fone'
    );
  });
});

test('dias do horário saem em inglês, com o Intl', () => {
  inEnglish(() => {
    assert.equal(daysText([0, 1, 2, 3, 4, 5, 6]), 'every day');
    assert.equal(daysText([1, 2, 3, 4, 5]), 'Mon to Fri');
    assert.equal(daysText([0, 6]), 'Sat and Sun');
    assert.equal(daysText([5, 1, 3]), 'Mon, Wed and Fri');
    assert.equal(daysText([3]), 'Wed');
  });
});

test('próxima execução e última execução saem em inglês', () => {
  inEnglish(() => {
    assert.equal(nextRunText({ time: '14:30', days: [1] }, SEG_5_JAN_2026), 'today at 14:30');
    assert.equal(nextRunText({ time: '09:00', days: [2] }, SEG_5_JAN_2026), 'tomorrow at 09:00');
    assert.equal(nextRunText({ time: '09:00', days: [1] }, new Date(2026, 0, 10, 10, 0)), 'Mon at 09:00');
    assert.equal(lastRunText({ at: new Date(2026, 0, 5, 14, 30).getTime(), ok: true }, SEG_5_JAN_2026), 'Ran today at 14:30');
    assert.equal(
      lastRunText({ at: new Date(2026, 0, 4, 9, 0).getTime(), ok: false, error: 'janela sumiu' }, SEG_5_JAN_2026),
      'Failed yesterday at 09:00: janela sumiu'
    );
  });
});
