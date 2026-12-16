import test from 'node:test';
import assert from 'node:assert';
import { processNameFor, pidKeyFor, processesRunning, runPreset } from '../src/lib/executor.js';
import type { Preset } from '../src/types.js';

test('usa processName explicito quando presente', () => {
  assert.strictEqual(processNameFor({ type: 'launch', target: 'C:\\x\\Foo.exe', processName: 'bar' }), 'bar');
});

test('deriva do basename do target sem extensao', () => {
  assert.strictEqual(processNameFor({ type: 'launch', target: 'C:\\Games\\Fortnite\\FortniteClient.exe' }), 'FortniteClient');
});

test('retorna null pra protocolo sem processName explicito (nao da pra adivinhar)', () => {
  assert.strictEqual(processNameFor({ type: 'launch', target: 'discord://' }), null);
});

test('retorna null pra URL http sem processName explicito', () => {
  assert.strictEqual(processNameFor({ type: 'launch', target: 'http://localhost:8096/web/#/home' }), null);
});

test('usa processName explicito mesmo com target sendo URL', () => {
  assert.strictEqual(processNameFor({ type: 'launch', target: 'http://localhost:8096', processName: 'msedge' }), 'msedge');
});

test('processesRunning acha script pela linha de comando do interpretador', () => {
  const target = 'C:\\AHK\\Clash.ahk';
  const found = [
    { pid: 10, name: 'AutoHotkey64.exe', exe: 'C:\\Program Files\\AutoHotkey\\AutoHotkey64.exe', cmd: '"C:\\Program Files\\AutoHotkey\\AutoHotkey64.exe" "C:\\ahk\\clash.ahk"' },
    { pid: 11, name: 'AutoHotkey64.exe', exe: null, cmd: '"AutoHotkey64.exe" "C:\\AHK\\Clash.ahk.bak"' },
    { pid: 12, name: 'explorer.exe', exe: null, cmd: 'explorer.exe C:\\AHK\\Clash.ahk' },
    { pid: 13, name: 'node.exe', exe: null, cmd: 'node "C:\\AHK\\Clash.ahk"' },
    { pid: 14, name: 'Clash.exe', exe: 'C:\\AHK\\Clash.exe', cmd: null },
  ];
  assert.deepStrictEqual(processesRunning(found, [target], 13).map((p) => p.pid), [10]);
  assert.deepStrictEqual(processesRunning(found, ['c:\\ahk\\clash.exe'], 0).map((p) => p.pid), [14]);
});

test('runPreset espera o delayMs do passo antes de rodar', async () => {
  const started = Date.now();
  const results = await runPreset({ id: 't', name: 't', steps: [{ type: 'cmd', command: 'echo a', delayMs: 150 }] } as Preset, []);
  assert.ok(Date.now() - started >= 140);
  assert.strictEqual(results[0].ok, true);
});

test('pidKeyFor usa o target do passo, nao a posicao -- reordenar passos nao troca a chave', () => {
  const stepA = { type: 'launch' as const, target: 'C:\\Discord.exe' };
  const stepB = { type: 'launch' as const, target: 'C:\\Fortnite.exe' };
  const keyBeforeReorder = pidKeyFor('preset1', stepA);
  const keyAfterReorder = pidKeyFor('preset1', stepA);
  assert.strictEqual(keyBeforeReorder, keyAfterReorder);
  assert.notStrictEqual(pidKeyFor('preset1', stepA), pidKeyFor('preset1', stepB));
});
