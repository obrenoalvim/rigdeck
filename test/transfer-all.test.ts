import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { planImportAll, replaceFiles, pausedAfterImport, ALL_VERSION } from '../src/lib/transfer-all.js';

function setup(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-tudo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const ok = () => null;

function arquivo(extra: Record<string, unknown> = {}) {
  return {
    rigdeck: ALL_VERSION,
    profiles: [
      { id: 'default', name: 'Padrão', theme: 'escuro', prefs: { visibleStats: ['cpu'] }, presets: [{ id: 'a', name: 'A' }] },
      { id: 'abcdef12', name: 'Jogos', presets: [{ id: 'a', name: 'A de novo' }] },
    ],
    active: 'default',
    schedulePaused: false,
    sounds: [{ id: 's1', name: 'Som', path: null, keybind: 'ctrl+f1' }],
    eqPresets: [{ id: 'e1', name: 'Voz', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }],
    eqRules: [{ id: 'r1', process: 'game.exe', presetName: 'Voz', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }],
    ...extra,
  };
}

test('aceita o arquivo completo e devolve perfis, sons, predefinições e regras', () => {
  const plan = planImportAll(arquivo(), ok);
  assert.ok(!('error' in plan));
  assert.equal(plan.active, 'default');
  assert.deepEqual(plan.profiles.map((p) => p.id), ['default', 'abcdef12']);
  assert.deepEqual(plan.profiles[0].prefs, { visibleStats: ['cpu'] });
  assert.equal(plan.sounds[0].keybind, 'ctrl+f1');
  assert.equal(plan.eqRules[0].process, 'game');
});

test('ida e volta: o que a exportação leva volta igual', () => {
  const data = arquivo();
  const plan = planImportAll(data, ok);
  assert.ok(!('error' in plan));
  assert.deepEqual(plan.profiles[0].presets, data.profiles[0].presets);
  assert.deepEqual(plan.profiles[1].presets, data.profiles[1].presets);
  assert.deepEqual(plan.sounds, data.sounds);
  assert.deepEqual(plan.eqPresets, data.eqPresets);
});

test('ação alternada, com nome e passos, vai e volta no importar tudo', () => {
  const data = arquivo();
  data.profiles[1].presets = [
    { id: 'alt', name: 'Luz', steps: [{ type: 'key', key: 'A' }], altSteps: [{ type: 'key', key: 'B' }], altName: 'Apagar' } as never,
  ];
  const plan = planImportAll(data, ok);
  assert.ok(!('error' in plan));
  assert.deepEqual(plan.profiles[1].presets[0], data.profiles[1].presets[0]);
});

test('ação alternada com comando perigoso é recusada como um passo normal', () => {
  const data = arquivo();
  data.profiles[1].presets = [{ id: 'alt', name: 'Ruim', steps: [], altSteps: [{ type: 'power', action: 'hibernar' }] } as never];
  const plan = planImportAll(data, (preset) => (preset.altSteps?.some((s) => s.type === 'power') ? 'energia inválida' : null));
  assert.deepEqual(plan, { error: '"Ruim": energia inválida', errorKey: '"{nome}": {erro}', errorVars: { nome: 'Ruim', erro: 'energia inválida' } });
});

test('cor de destaque do perfil vai e volta no importar tudo, e cor estragada é ignorada', () => {
  const data = arquivo();
  data.profiles[0].prefs = { visibleStats: ['cpu'], accent: '#22d3ee' } as never;
  data.profiles[1].prefs = { accent: 'vermelho' } as never;
  const plan = planImportAll(data, ok);
  assert.ok(!('error' in plan));
  assert.equal(plan.profiles[0].prefs?.accent, '#22d3ee');
  assert.equal(plan.profiles[1].prefs?.accent, undefined);
});

test('horário inválido sai do botão, e horário válido importado deixa tudo pausado', () => {
  const data = arquivo();
  data.profiles[1].presets = [
    { id: 'ruim', name: 'Ruim', steps: [{ type: 'launch', target: 'x' }], schedule: { time: '25:00', days: [1] } } as never,
    { id: 'bom', name: 'Bom', steps: [{ type: 'launch', target: 'x' }], schedule: { time: '08:30', days: [1, 2] } } as never,
  ];
  const plan = planImportAll(data, ok);
  assert.ok(!('error' in plan));
  assert.equal(plan.profiles[1].presets[0].schedule, undefined);
  assert.deepEqual(plan.profiles[1].presets[1].schedule, { time: '08:30', days: [1, 2] });
  assert.equal(pausedAfterImport(plan, false), true);
});

test('sem nenhum horário no arquivo, a pausa atual é mantida', () => {
  const plan = planImportAll(arquivo(), ok);
  assert.ok(!('error' in plan));
  assert.equal(pausedAfterImport(plan, false), false);
  assert.equal(pausedAfterImport(plan, true), true);
});

test('recusa versão desconhecida e arquivo que não é do formato', () => {
  assert.deepEqual(planImportAll(arquivo({ rigdeck: 2 }), ok), { error: 'esse arquivo foi feito numa versão mais nova do RigDeck', errorKey: 'esse arquivo foi feito numa versão mais nova do RigDeck', errorVars: {} });
  assert.ok('error' in planImportAll({ rigdeck: 'botoes', presets: [] }, ok));
  assert.ok('error' in planImportAll([{ id: 'a', name: 'A' }], ok));
});

test('recusa id de perfil com caminho, mesmo que pareça inofensivo', () => {
  for (const id of ['../fora', 'a/b', 'C:x', 'ABCDEF12', 'abc']) {
    const data = arquivo();
    data.profiles[1].id = id;
    data.active = 'default';
    assert.ok('error' in planImportAll(data, ok), id);
  }
});

test('recusa id de botão repetido dentro do mesmo perfil, mas aceita o mesmo id em perfis diferentes', () => {
  const repetido = arquivo();
  repetido.profiles[0].presets.push({ id: 'a', name: 'copia' });
  assert.ok('error' in planImportAll(repetido, ok));
  assert.ok(!('error' in planImportAll(arquivo(), ok)));
});

test('recusa perfil repetido, perfil ativo ausente e mais de 50 perfis', () => {
  const repetido = arquivo();
  repetido.profiles[1].id = 'default';
  assert.ok('error' in planImportAll(repetido, ok));
  assert.ok('error' in planImportAll(arquivo({ active: 'naoexiste' }), ok));
  const muitos = Array.from({ length: 51 }, (_, i) => ({ id: i.toString(16).padStart(8, '0'), name: `P${i}`, presets: [] }));
  assert.ok('error' in planImportAll(arquivo({ profiles: muitos, active: muitos[0].id }), ok));
});

test('a opção de perguntar antes de executar vai e volta no importar tudo', () => {
  const data = arquivo();
  data.profiles[1].presets = [{ id: 'a', name: 'Perguntar', steps: [{ type: 'launch', target: 'x' }], confirm: true } as never];
  const plan = planImportAll(data, ok);
  assert.ok(!('error' in plan));
  assert.equal(plan.profiles[1].presets[0].confirm, true);
});

test('som antigo, sem o campo de atalho, é aceito', () => {
  const plan = planImportAll(arquivo({ sounds: [{ id: 's1', name: 'Som', path: 'C:\\som.mp3' }] }), ok);
  assert.ok(!('error' in plan));
  assert.deepEqual(plan.sounds, [{ id: 's1', name: 'Som', path: 'C:\\som.mp3', keybind: null }]);
});

test('ajuste antigo do equalizador, com 8 faixas, vira 10', () => {
  const plan = planImportAll(arquivo({ eqPresets: [{ id: 'e1', name: 'Voz', bands: [3, 3, 3, 3, 3, 3, 3, 3] }] }), ok);
  assert.ok(!('error' in plan));
  assert.deepEqual(plan.eqPresets[0].bands, [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
});

test('recusa arquivo sem o perfil Padrão', () => {
  const data = arquivo({ active: 'abcdef12' });
  data.profiles.shift();
  assert.ok('error' in planImportAll(data, ok));
});

test('repassa o erro de um botão recusado pela validação de quem chama', () => {
  const plan = planImportAll(arquivo(), (preset) => (preset.name === 'A' ? 'passo inválido' : null));
  assert.deepEqual(plan, { error: '"A": passo inválido', errorKey: '"{nome}": {erro}', errorVars: { nome: 'A', erro: 'passo inválido' } });
});

test('falha no meio da gravação devolve os arquivos ao estado de antes', (t) => {
  const dir = setup(t);
  const presets = path.join(dir, 'presets.json');
  const novo = path.join(dir, 'presets.abcdef12.json');
  fs.writeFileSync(presets, '[{"id":"antigo"}]');
  const changes = new Map([
    [presets, '[{"id":"novo"}]'],
    [novo, '[{"id":"novo2"}]'],
    [path.join(dir, 'pasta-que-nao-existe', 'x.json'), '{}'],
  ]);
  assert.throws(() => replaceFiles(dir, [presets, novo, path.join(dir, 'pasta-que-nao-existe', 'x.json')], changes, new Date(2026, 11, 23, 10)));
  assert.equal(fs.readFileSync(presets, 'utf8'), '[{"id":"antigo"}]');
  assert.equal(fs.existsSync(novo), false);
});

test('guarda o estado anterior numa pasta e mantém só as 3 mais novas', (t) => {
  const dir = setup(t);
  const presets = path.join(dir, 'presets.json');
  fs.writeFileSync(presets, '[]');
  for (let hora = 1; hora <= 4; hora++) {
    fs.writeFileSync(presets, `[{"id":"v${hora}"}]`);
    replaceFiles(dir, [presets], new Map([[presets, `[{"id":"n${hora}"}]`]]), new Date(2026, 11, 23, hora));
  }
  const pastas = fs.readdirSync(dir).filter((nome) => nome.startsWith('antes-de-importar-')).sort();
  assert.deepEqual(pastas, ['antes-de-importar-2026-12-23-020000', 'antes-de-importar-2026-12-23-030000', 'antes-de-importar-2026-12-23-040000']);
  assert.equal(fs.readFileSync(path.join(dir, pastas[0], 'presets.json'), 'utf8'), '[{"id":"v2"}]');
});
