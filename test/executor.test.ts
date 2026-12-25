import test from 'node:test';
import assert from 'node:assert';
import { processNameFor, pidKeyFor, processesRunning, runPreset, sendKey, sendText, powerAction, killPreset, nameFallbackAllowed, protectedKillError, sameProcess, type PsRunner } from '../src/lib/executor.js';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import type { Preset } from '../src/types.js';

test('fallback por nome nao mata explorer nem o proprio servidor', () => {
  const explorer = { pid: 500, name: 'explorer.exe', exe: 'C:\\Windows\\explorer.exe', cmd: null };
  assert.strictEqual(nameFallbackAllowed('C:\\Windows\\explorer.exe', [explorer], 1), false);
  const servidor = { pid: 77, name: 'node.exe', exe: 'C:\\nodejs\\node.exe', cmd: 'node dist/server.js' };
  assert.strictEqual(nameFallbackAllowed('C:\\nodejs\\node.exe', [servidor], 77), false);
  assert.strictEqual(nameFallbackAllowed('C:\\Games\\jogo.exe', [], 77), true);
});

test('nome de processo protegido do Windows e recusado, com ou sem .exe', () => {
  assert.ok(protectedKillError('explorer.exe'));
  assert.ok(protectedKillError('Explorer'));
  assert.strictEqual(protectedKillError('chrome'), null);
});

test('segurar pra fechar nunca roda taskkill no executavel do proprio servidor', async (t) => {
  const chamadas: string[][] = [];
  const falso = t.mock.method(childProcess, 'execFile', (_file: string, args: string[], done: (e: null, o: string, s: string) => void) => {
    chamadas.push(args);
    done(null, '', '');
  });
  syncBuiltinESMExports();
  t.after(() => {
    falso.mock.restore();
    syncBuiltinESMExports();
  });
  const fechar = (passo: { target: string; processName?: string }) =>
    killPreset({ id: 'n', name: 'n', steps: [{ type: 'launch', ...passo }] } as Preset);

  await fechar({ target: 'C:\\x\\rigdeck-teste-inexistente.exe' });
  assert.deepStrictEqual(chamadas, [['/F', '/IM', 'rigdeck-teste-inexistente.exe']]);

  const proprio = process.execPath.split('\\').pop()!;
  for (const passo of [{ target: `C:\\outro\\${proprio}` }, { target: 'C:\\x\\app.exe', processName: proprio.toUpperCase() }, { target: 'x', processName: 'nod*' }]) {
    const [resultado] = await fechar(passo);
    assert.strictEqual(resultado.ok, false);
  }
  assert.strictEqual(chamadas.length, 1);
});

test('PID guardado so vale se nome e hora de inicio forem os mesmos', () => {
  const salvo = { name: 'jogo', started: '133700000000000000' };
  assert.strictEqual(sameProcess(salvo, { name: 'Jogo', started: '133700000000000000' }), true);
  assert.strictEqual(sameProcess(salvo, { name: 'jogo', started: '133700000000000001' }), false);
  assert.strictEqual(sameProcess(salvo, { name: 'outro', started: '133700000000000000' }), false);
  assert.strictEqual(sameProcess(salvo, {}), false);
  assert.strictEqual(sameProcess(salvo, null), false);
});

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

test('sendText passa o texto e o Enter pro script como parametros, sem montar linha de comando', async () => {
  const chamadas: unknown[][] = [];
  const fake: PsRunner = async (lane, script, args, timeoutMs, label) => {
    chamadas.push([lane, script, args, timeoutMs, label]);
    return { ok: true };
  };
  const result = await sendText('Olá\nmundo', true, fake);
  assert.deepStrictEqual(result, { ok: true });
  assert.deepStrictEqual(chamadas, [['fast', 'send-text.ps1', { Text: 'Olá\nmundo', Enter: true }, 30000, 'send-text.ps1']]);
});

test('sendKey tira o .exe da janela alvo antes de chamar o script', async () => {
  const chamadas: unknown[] = [];
  const fake: PsRunner = async (_lane, _script, args) => {
    chamadas.push(args);
    return { ok: true };
  };
  await sendKey('ctrl+m', 'Spotify.EXE', fake);
  assert.deepStrictEqual(chamadas, [{ Key: 'ctrl+m', ProcessName: 'Spotify' }]);
});

test('powerAction passa a acao pro script power.ps1 na fila rapida', async () => {
  const chamadas: unknown[][] = [];
  const fake: PsRunner = async (lane, script, args, timeoutMs, label) => {
    chamadas.push([lane, script, args, timeoutMs, label]);
    return { ok: true };
  };
  const result = await powerAction('display-off', fake);
  assert.deepStrictEqual(result, { ok: true });
  assert.deepStrictEqual(chamadas, [['fast', 'power.ps1', { Action: 'display-off' }, 15000, 'power.ps1']]);
});

test('killPreset ignora passo de energia, sem chamar nenhum script', async () => {
  const results = await killPreset({ id: 'p', name: 'p', steps: [{ type: 'power', action: 'shutdown' }] } as Preset);
  assert.deepStrictEqual(results, []);
});

function fakeAudio(falha: string | null = null) {
  const chamadas: string[] = [];
  return {
    chamadas,
    setDevice: async (id: string, flow: 'render' | 'capture') => {
      chamadas.push(`device ${id} ${flow}`);
      if (falha === id) throw new Error('dispositivo desconhecido');
    },
    setVolume: async (params: { target: string; volume?: number | null; muted?: boolean | null }) => {
      chamadas.push(`volume ${params.target} ${params.volume} ${params.muted}`);
      return { ok: true };
    },
  };
}

test('passo de som troca o dispositivo antes de aplicar volume e mudo', async () => {
  const audio = fakeAudio();
  const preset = { id: 's', name: 's', steps: [{ type: 'audio', target: 'master', deviceId: 'fone', volume: 60, muted: false }] } as Preset;
  const results = await runPreset(preset, [], undefined, undefined, audio);
  assert.deepStrictEqual(results, [{ step: 'som: master', stepKey: 'som: {alvo}', stepVars: { alvo: 'master' }, ok: true }]);
  assert.deepStrictEqual(audio.chamadas, ['device fone render', 'volume master 60 false']);
});

test('passo de som do microfone troca a entrada e so mexe no volume quando ha volume', async () => {
  const audio = fakeAudio();
  const preset = { id: 's', name: 's', steps: [{ type: 'audio', target: 'mic', deviceId: 'mic1' }, { type: 'audio', target: 'mic', muted: true }] } as Preset;
  await runPreset(preset, [], undefined, undefined, audio);
  assert.deepStrictEqual(audio.chamadas, ['device mic1 capture', 'volume mic undefined true']);
});

test('falha ao trocar dispositivo vira erro so naquele passo e a sequencia continua', async () => {
  const audio = fakeAudio('fone-desligado');
  const preset = {
    id: 's',
    name: 's',
    steps: [
      { type: 'audio', target: 'master', deviceId: 'fone-desligado', volume: 60 },
      { type: 'audio', target: 'master', volume: 30 },
    ],
  } as Preset;
  const results = await runPreset(preset, [], undefined, undefined, audio);
  assert.deepStrictEqual(results.map((r) => r.ok), [false, true]);
  assert.strictEqual(results[0].error, 'dispositivo desconhecido');
  assert.deepStrictEqual(audio.chamadas, ['device fone-desligado render', 'volume master 30 undefined']);
});

test('killPreset ignora passo de som, sem chamar nenhum script', async () => {
  const results = await killPreset({ id: 'a', name: 'a', steps: [{ type: 'audio', target: 'master', volume: 50 }] } as Preset);
  assert.deepStrictEqual(results, []);
});

test('passo trocar de perfil ativa o perfil e os passos seguintes continuam rodando', async () => {
  const audio = fakeAudio();
  const trocas: string[] = [];
  const preset = { id: 'p', name: 'p', steps: [{ type: 'profile', profileId: 'abcdef12' }, { type: 'audio', target: 'master', volume: 40 }] } as Preset;
  const results = await runPreset(preset, [], undefined, undefined, audio, (id) => {
    trocas.push(id);
    return true;
  });
  assert.deepStrictEqual(trocas, ['abcdef12']);
  assert.deepStrictEqual(results, [{ step: 'trocar de perfil', stepKey: 'trocar de perfil', stepVars: {}, ok: true }, { step: 'som: master', stepKey: 'som: {alvo}', stepVars: { alvo: 'master' }, ok: true }]);
  assert.deepStrictEqual(audio.chamadas, ['volume master 40 undefined']);
});

test('perfil apagado vira erro so naquele passo e a sequencia continua', async () => {
  const audio = fakeAudio();
  const preset = { id: 'p', name: 'p', steps: [{ type: 'profile', profileId: 'deadbeef' }, { type: 'audio', target: 'master', volume: 40 }] } as Preset;
  const results = await runPreset(preset, [], undefined, undefined, audio, () => false);
  assert.deepStrictEqual(results.map((r) => r.ok), [false, true]);
  assert.strictEqual(results[0].error, 'perfil apagado, nada foi trocado');
  assert.deepStrictEqual(audio.chamadas, ['volume master 40 undefined']);
});

test('killPreset ignora passo de trocar de perfil', async () => {
  const results = await killPreset({ id: 'p', name: 'p', steps: [{ type: 'profile', profileId: 'abcdef12' }] } as Preset);
  assert.deepStrictEqual(results, []);
});

test('pidKeyFor usa o target do passo, nao a posicao -- reordenar passos nao troca a chave', () => {
  const stepA = { type: 'launch' as const, target: 'C:\\Discord.exe' };
  const stepB = { type: 'launch' as const, target: 'C:\\Fortnite.exe' };
  const keyBeforeReorder = pidKeyFor('preset1', stepA);
  const keyAfterReorder = pidKeyFor('preset1', stepA);
  assert.strictEqual(keyBeforeReorder, keyAfterReorder);
  assert.notStrictEqual(pidKeyFor('preset1', stepA), pidKeyFor('preset1', stepB));
});
