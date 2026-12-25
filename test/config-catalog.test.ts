import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, CATEGORIES, searchActions, describePreset, normalize } from '../public/config/catalog.js';
import { savable } from '../public/config/drafts.js';

test('toda ação tem id único e categoria listada em CATEGORIES', () => {
  const ids = ACTIONS.map((action) => action.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  for (const action of ACTIONS) {
    assert.ok(CATEGORIES.includes(action.category));
  }
});

test('create() de toda ação sem needs retorna objeto com nome não vazio e kind, e chamadas geram objetos diferentes', () => {
  for (const action of ACTIONS) {
    if (action.needs) continue;
    const first = action.create();
    const second = action.create();
    assert.ok(first.name);
    assert.ok(first.kind);
    assert.notEqual(first, second);
  }
});

test('ação program cria launcher com target e kind esperados', () => {
  const program = ACTIONS.find((action) => action.id === 'program');
  const preset = program.create({ name: 'Steam', target: 'C:\\Steam\\steam.exe', processName: 'steam' });
  assert.strictEqual(preset.kind, 'launcher');
  assert.strictEqual(preset.steps[0].target, 'C:\\Steam\\steam.exe');
});

test('ação Trocar de perfil cria launcher com passo sem perfil escolhido, descrito como Trocar de perfil', () => {
  const troca = ACTIONS.find((action) => action.id === 'profile');
  const preset = troca.create();
  assert.deepStrictEqual(preset.steps, [{ type: 'profile', profileId: '' }]);
  assert.strictEqual(describePreset(preset), 'Trocar de perfil');
});

test('ação Hora do Jogo cria fechar vazio, som 60% e abrir o programa, nessa ordem', () => {
  const hora = ACTIONS.find((action) => action.id === 'game-time');
  const preset = hora.create({ name: 'Elden Ring', target: 'C:\\Jogos\\eldenring.exe', processName: 'eldenring' });
  assert.deepStrictEqual(preset.steps, [
    { type: 'close', target: '', processName: '' },
    { type: 'audio', target: 'master', volume: 60 },
    { type: 'launch', target: 'C:\\Jogos\\eldenring.exe', processName: 'eldenring', monitor: 0, fullscreen: false },
  ]);
});

test('savable tira só o passo de fechar vazio da Hora do Jogo e mantém os outros dois na ordem', () => {
  const hora = ACTIONS.find((action) => action.id === 'game-time');
  const preset = hora.create({ name: 'Elden Ring', target: 'C:\\Jogos\\eldenring.exe', processName: '' });
  assert.deepStrictEqual(savable(preset).steps.map((step) => step.type), ['audio', 'launch']);
});

test('ação disk-folder cria fs-folder com nome da última pasta do caminho', () => {
  const diskFolder = ACTIONS.find((action) => action.id === 'disk-folder');
  const preset = diskFolder.create('C:\\Jogos\\Clash\\');
  assert.strictEqual(preset.name, 'Clash');
  assert.strictEqual(preset.kind, 'fs-folder');
});

test('ação Site no ar pede o endereço antes de criar e é nomeada por describePreset', () => {
  const site = ACTIONS.find((action) => action.id === 'widget-uptime');
  assert.strictEqual(site.needs, 'site');
  const preset = site.create({ address: 'https://exemplo.com' });
  assert.deepStrictEqual(preset.widget, { type: 'uptime', options: { address: 'https://exemplo.com' } });
  assert.strictEqual(describePreset(preset), 'Widget: Site no ar');
});

test('searchActions retorna as 4 ações do OBS, inclui widget-music para musica e tudo para busca vazia', () => {
  const obs = searchActions('obs');
  assert.strictEqual(obs.length, 4);
  assert.ok(obs.every((action) => action.category === 'OBS'));
  const musica = searchActions('musica');
  assert.ok(musica.some((action) => action.id === 'widget-music'));
  assert.strictEqual(searchActions(''), ACTIONS);
});

test('normalize remove acento e devolve minúsculas', () => {
  assert.strictEqual(normalize('Ação'), 'acao');
});

test('ação Som 50% cria launcher com passo de som no volume 50 do PC', () => {
  const som = ACTIONS.find((action) => action.id === 'audio');
  const preset = som.create();
  assert.strictEqual(preset.kind, 'launcher');
  assert.deepStrictEqual(preset.steps, [{ type: 'audio', target: 'master', volume: 50 }]);
});

test('describePreset descreve o passo de som com alvo, volume, mudo e dispositivo', () => {
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [{ type: 'audio', target: 'master', volume: 50 }] }), 'Som do PC: 50%');
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [{ type: 'audio', target: 'mic', muted: true }] }), 'Microfone: silenciado');
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [{ type: 'audio', target: 'master', volume: 60, muted: false, deviceId: 'f', deviceName: 'Fone' }] }), 'Som do PC: 60%, com som, Fone');
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [{ type: 'audio', target: 'master', deviceId: 'f' }] }), 'Som do PC: dispositivo');
});

test('describePreset descreve cada tipo de pré-ajuste', () => {
  assert.strictEqual(describePreset({ kind: 'folder' }), 'Pasta');
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [] }), 'Vazio: escolha uma ação');
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [{ type: 'key', key: 'F11' }] }), 'Tecla: F11 (tela cheia)');
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [{ type: 'cmd' }, { type: 'cmd' }] }), 'Multi ação (2 passos)');
  assert.strictEqual(describePreset({ kind: 'widget', widget: { type: 'weather' } }), 'Widget: Clima');
  assert.strictEqual(describePreset({ kind: 'launcher', steps: [{ type: 'launch', target: 'https://x.com' }] }), 'Abrir site');
});
