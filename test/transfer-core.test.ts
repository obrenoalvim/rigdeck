import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bundleFileName, bundleHasSecret, bundleOf, bundleRisky, exportPlan, isBundle } from '../public/transfer-core.js';

const presets = [
  { id: 'outra', name: 'Outra pasta', kind: 'folder', parentId: null, steps: [] },
  { id: 'raiz', name: 'Jogos', kind: 'folder', parentId: null, schedule: { time: '09:00', days: [1] }, steps: [] },
  { id: 'sub', name: 'Indie', kind: 'folder', parentId: 'raiz', steps: [] },
  { id: 'jogo', name: 'Hades', kind: 'launcher', parentId: 'sub', steps: [{ type: 'launch', target: 'hades.exe' }] },
  { id: 'site', name: 'Site', kind: 'launcher', parentId: 'raiz', steps: [{ type: 'key', key: 'a' }] },
];

test('exportPlan leva a pasta com tudo dentro, raiz primeiro e com parentId null', () => {
  const plan = exportPlan(presets, 'raiz');
  assert.deepEqual(plan.map((p) => p.id), ['raiz', 'sub', 'jogo', 'site']);
  assert.equal(plan[0].parentId, null);
  assert.equal(plan[1].parentId, 'raiz');
  assert.equal(plan[2].parentId, 'sub');
});

test('exportPlan não leva schedule e não altera a lista original', () => {
  const plan = exportPlan(presets, 'raiz');
  assert.equal('schedule' in plan[0], false);
  assert.deepEqual(presets[1].schedule, { time: '09:00', days: [1] });
});

test('exportPlan de um botão solto leva só ele', () => {
  assert.deepEqual(exportPlan(presets, 'site').map((p) => p.id), ['site']);
  assert.deepEqual(exportPlan(presets, 'nada'), []);
});

test('bundleOf monta o formato com rigdeck, version e presets', () => {
  const bundle = bundleOf(presets, 'site');
  assert.deepEqual(bundle, { rigdeck: 'botoes', version: 1, presets: [{ ...presets[4], parentId: null }] });
  assert.equal(isBundle(bundle), true);
  assert.equal(isBundle([]), false);
});

test('bundleFileName tira caracteres proibidos no Windows e cai para um nome padrão', () => {
  assert.equal(bundleFileName('Jogos: <RPG>? "top"'), 'Jogos RPG top.json');
  assert.equal(bundleFileName('Nome. '), 'Nome.json');
  assert.equal(bundleFileName('?*:'), 'botoes.json');
});

test('bundleHasSecret aponta Webhook em qualquer lista de passos', () => {
  const comToken = { type: 'http', url: 'https://exemplo.com', headerName: 'Authorization' };
  const semToken = { type: 'http', url: 'https://exemplo.com/segredo' };
  assert.equal(bundleHasSecret([{ steps: [comToken] }]), true);
  assert.equal(bundleHasSecret([{ doubleSteps: [comToken] }]), true);
  assert.equal(bundleHasSecret([{ steps: [], altSteps: [comToken] }]), true);
  assert.equal(bundleHasSecret([{ steps: [semToken] }]), true);
  assert.equal(bundleRisky([{ steps: [semToken] }]), true);
  assert.equal(bundleHasSecret([{ steps: [{ type: 'cmd' }] }, {}]), false);
});

test('bundleRisky aponta passo que abre programa, roda comando ou digita texto', () => {
  assert.equal(bundleRisky([{ steps: [{ type: 'launch' }] }]), true);
  assert.equal(bundleRisky([{ doubleSteps: [{ type: 'cmd' }] }]), true);
  assert.equal(bundleRisky([{ steps: [{ type: 'key', key: 'a' }], altSteps: [{ type: 'cmd' }] }]), true);
  assert.equal(bundleRisky([{ steps: [{ type: 'text', text: 'oi' }] }]), true);
  assert.equal(bundleRisky([{ steps: [{ type: 'key', key: 'a' }] }, { steps: [{ type: 'sound' }] }]), false);
});
