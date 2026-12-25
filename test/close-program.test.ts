import test from 'node:test';
import assert from 'node:assert/strict';
import { closeProgram, processNameFor, runPreset } from '../src/lib/executor.js';
import type { OpenApp } from '../src/lib/apps.js';
import type { Preset, PresetStep, StepResult } from '../src/types.js';

const app = (processName: string, pid: number, hwnds: number[]): OpenApp => ({
  pid,
  processName,
  displayName: processName,
  exePath: null,
  titles: [],
  hwnds,
});

function fakeClose(falha: number[] = []): { chamadas: number[]; close: (hwnd: number) => Promise<StepResult> } {
  const chamadas: number[] = [];
  return {
    chamadas,
    close: async (hwnd) => {
      chamadas.push(hwnd);
      return falha.includes(hwnd) ? { ok: false, error: 'janela ja nao existe mais' } : { ok: true };
    },
  };
}

const passo = (overrides: Partial<PresetStep>): PresetStep => ({ type: 'close', ...overrides });

test('pede para todas as janelas de todos os processos com o mesmo nome fecharem', async () => {
  const { chamadas, close } = fakeClose();
  const apps = [app('Chrome', 10, [1, 2]), app('chrome', 11, [3]), app('Spotify', 12, [4])];
  const result = await closeProgram(passo({ processName: 'chrome.exe' }), apps, 99, close);
  assert.deepStrictEqual(result, { ok: true, closed: 3 });
  assert.deepStrictEqual(chamadas, [1, 2, 3]);
});

test('usa o nome do arquivo quando so ha target terminado em .exe', async () => {
  const { chamadas, close } = fakeClose();
  const apps = [app('Spotify', 12, [4])];
  const result = await closeProgram(passo({ target: 'C:\\Program Files\\Spotify\\Spotify.exe' }), apps, 99, close);
  assert.deepStrictEqual(result, { ok: true, closed: 1 });
  assert.deepStrictEqual(chamadas, [4]);
});

test('espaço sobrando no nome ou no caminho não impede achar o programa', () => {
  assert.strictEqual(processNameFor(passo({ processName: 'chrome.exe ' })), 'chrome');
  assert.strictEqual(processNameFor(passo({ processName: ' Spotify ' })), 'Spotify');
  assert.strictEqual(processNameFor(passo({ target: 'C:\\Jogos\\Jogo.exe ' })), 'Jogo');
  assert.strictEqual(processNameFor(passo({ processName: '   ', target: 'C:\\Jogos\\Jogo.exe' })), 'Jogo');
  assert.strictEqual(processNameFor(passo({ processName: '   ' })), null);
});

test('programa que nao esta aberto conta como sucesso sem fechar nada', async () => {
  const { chamadas, close } = fakeClose();
  const result = await closeProgram(passo({ processName: 'chrome' }), [app('Spotify', 12, [4])], 99, close);
  assert.deepStrictEqual(result, { ok: true, closed: 0 });
  assert.deepStrictEqual(chamadas, []);
});

test('recusa processo protegido do Windows sem fechar nenhuma janela', async () => {
  const { chamadas, close } = fakeClose();
  const result = await closeProgram(passo({ processName: 'explorer' }), [app('explorer', 5, [7])], 99, close);
  assert.strictEqual(result.ok, false);
  assert.deepStrictEqual(chamadas, []);
});

test('recusa o proprio processo do servidor', async () => {
  const { chamadas, close } = fakeClose();
  const result = await closeProgram(passo({ processName: 'node' }), [app('node', 99, [8])], 99, close);
  assert.strictEqual(result.ok, false);
  assert.deepStrictEqual(chamadas, []);
});

test('informa falha quando uma janela nao fecha, sem esconder as outras', async () => {
  const { chamadas, close } = fakeClose([2]);
  const result = await closeProgram(passo({ processName: 'chrome' }), [app('chrome', 10, [1, 2, 3])], 99, close);
  assert.deepStrictEqual(result, { ok: false, error: 'janela ja nao existe mais', closed: 2 });
  assert.deepStrictEqual(chamadas, [1, 2, 3]);
});

test('erro ao listar programas marca o passo como falho e segue a sequencia', async () => {
  const preset = { id: 'f', name: 'f', steps: [passo({ processName: 'chrome' }), { type: 'cmd', command: 'echo a' }] } as Preset;
  const results = await runPreset(preset, [], undefined, async () => {
    throw new Error('falha ao listar janelas');
  });
  assert.deepStrictEqual(results.map((r) => r.ok), [false, true]);
  assert.strictEqual(results[0].error, 'falha ao listar janelas');
});

test('passo sem programa definido falha sem fechar nada', async () => {
  const { chamadas, close } = fakeClose();
  const result = await closeProgram(passo({ target: 'https://exemplo.com' }), [app('chrome', 10, [1])], 99, close);
  assert.strictEqual(result.ok, false);
  assert.deepStrictEqual(chamadas, []);
});
