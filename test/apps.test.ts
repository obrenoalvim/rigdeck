import test from 'node:test';
import assert from 'node:assert';
import { groupApps, canKill, type WindowRow } from '../src/lib/apps.js';

const row = (overrides: Partial<WindowRow>): WindowRow => ({
  hwnd: 1,
  pid: 100,
  title: 'janela',
  processName: 'Spotify',
  exePath: null,
  ...overrides,
});

test('agrupa duas janelas do mesmo pid em um app', () => {
  const apps = groupApps(
    [row({ hwnd: 1, title: 'A' }), row({ hwnd: 2, title: 'B' })],
    1
  );
  assert.strictEqual(apps.length, 1);
  assert.deepStrictEqual(apps[0].titles, ['A', 'B']);
  assert.deepStrictEqual(apps[0].hwnds, [1, 2]);
});

test('descarta selfPid e processos ocultos', () => {
  const apps = groupApps(
    [
      row({ pid: 50, processName: 'RigDeck' }),
      row({ pid: 60, processName: 'TextInputHost' }),
      row({ pid: 70, processName: 'Spotify' }),
    ],
    50
  );
  assert.deepStrictEqual(apps.map((a) => a.processName), ['Spotify']);
});

test('ordena por processName sem diferenciar maiusculas', () => {
  const apps = groupApps(
    [
      row({ pid: 1, processName: 'zeta' }),
      row({ pid: 2, processName: 'Alpha' }),
      row({ pid: 3, processName: 'beta' }),
    ],
    0
  );
  assert.deepStrictEqual(apps.map((a) => a.processName), ['Alpha', 'beta', 'zeta']);
});

test('canKill bloqueia explorer e selfPid, libera Spotify', () => {
  const app = (processName: string, pid: number) => ({ pid, processName, displayName: processName, exePath: null, titles: [], hwnds: [] });
  assert.strictEqual(canKill(app('explorer', 10), 1), false);
  assert.strictEqual(canKill(app('Spotify', 1), 1), false);
  assert.strictEqual(canKill(app('Spotify', 10), 1), true);
});
