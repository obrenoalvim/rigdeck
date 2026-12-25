import test from 'node:test';
import assert from 'node:assert';
import { groupApps, canKill, pickFocusWindow, focusWindow, type OpenApp, type WindowRow } from '../src/lib/apps.js';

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

const notas: OpenApp = { pid: 1, processName: 'notepad', displayName: 'Bloco de notas', exePath: null, titles: ['A', 'B'], hwnds: [10, 20] };

test('pickFocusWindow usa a primeira janela sem hwnd e recusa hwnd de outro app', () => {
  assert.strictEqual(pickFocusWindow(notas), 10);
  assert.strictEqual(pickFocusWindow(notas, 20), 20);
  assert.strictEqual(pickFocusWindow(notas, 99), null);
});

test('focusWindow devolve o ok que o script informou', async () => {
  const chamadas: [string, Record<string, number>][] = [];
  const run = async (script: string, args: Record<string, number>) => {
    chamadas.push([script, args]);
    return JSON.stringify({ ok: chamadas.length === 2 });
  };
  assert.strictEqual(await focusWindow(10, run), false);
  assert.strictEqual(await focusWindow(20, run), true);
  assert.deepStrictEqual(chamadas, [
    ['focus-window.ps1', { Hwnd: 10 }],
    ['focus-window.ps1', { Hwnd: 20 }],
  ]);
});
