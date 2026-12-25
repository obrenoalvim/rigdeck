import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duplicatePlan } from '../public/duplicate.js';

function counterIds() {
  let n = 0;
  return () => `new-${++n}`;
}

test('duplicar botão simples gera uma cópia com nome, pinned e id novos', () => {
  const presets = [{ id: 'a', name: 'Steam', kind: 'launcher', steps: [{ type: 'launch', target: 'steam.exe' }], pinned: true }];
  const plan = duplicatePlan(presets, 'a', counterIds());
  assert.equal(plan.length, 1);
  assert.equal(plan[0].id, 'new-1');
  assert.equal(plan[0].name, 'Steam (cópia)');
  assert.equal(plan[0].pinned, false);
  assert.equal(plan[0].parentId, null);
  assert.deepEqual(plan[0].steps, presets[0].steps);
});

test('duplicar pasta copia subpastas e filhos com parentId refeito', () => {
  const presets = [
    { id: 'pasta', name: 'Jogos', kind: 'folder', parentId: null },
    { id: 'sub', name: 'Indie', kind: 'folder', parentId: 'pasta' },
    { id: 'jogo', name: 'Hades', kind: 'launcher', parentId: 'sub' },
    { id: 'filho', name: 'Site', kind: 'launcher', parentId: 'pasta' },
  ];
  const plan = duplicatePlan(presets, 'pasta', counterIds());
  assert.deepEqual(plan.map((p) => p.name), ['Jogos (cópia)', 'Indie', 'Hades', 'Site']);
  const [root, sub, jogo, filho] = plan;
  assert.equal(sub.parentId, root.id);
  assert.equal(jogo.parentId, sub.id);
  assert.equal(filho.parentId, root.id);
  assert.equal(new Set(plan.map((p) => p.id)).size, 4);
  assert.ok(plan.every((p) => !presets.some((o) => o.id === p.id)));
});

test('cada pasta vem antes dos próprios filhos', () => {
  const presets = [
    { id: 'raiz', name: 'R', kind: 'folder', parentId: null },
    { id: 'meio', name: 'M', kind: 'folder', parentId: 'raiz' },
    { id: 'fundo', name: 'F', kind: 'launcher', parentId: 'meio' },
  ];
  const names = duplicatePlan(presets, 'raiz', counterIds()).map((p) => p.name);
  assert.ok(names.indexOf('R (cópia)') < names.indexOf('M'));
  assert.ok(names.indexOf('M') < names.indexOf('F'));
});

test('triggerProcess sai da raiz e fica nos filhos', () => {
  const presets = [
    { id: 'pasta', name: 'Jogos', kind: 'folder', parentId: null, triggerProcess: 'cs2' },
    { id: 'sub', name: 'Sub', kind: 'folder', parentId: 'pasta', triggerProcess: 'cs2' },
  ];
  const [root, sub] = duplicatePlan(presets, 'pasta', counterIds());
  assert.equal('triggerProcess' in root, false);
  assert.equal(sub.triggerProcess, 'cs2');
});

test('a cópia não herda o horário automático', () => {
  const presets = [{ id: 'a', name: 'Site', kind: 'launcher', parentId: null, steps: [{ type: 'launch', target: 'x' }], schedule: { time: '09:00', days: [1] } }];
  const [copy] = duplicatePlan(presets, 'a', counterIds());
  assert.equal('schedule' in copy, false);
  assert.deepEqual(presets[0].schedule, { time: '09:00', days: [1] });
});

test('a cópia leva a opção de perguntar antes de executar', () => {
  const presets = [{ id: 'a', name: 'Site', kind: 'launcher', parentId: null, steps: [{ type: 'launch', target: 'x' }], confirm: true }];
  const [copy] = duplicatePlan(presets, 'a', counterIds());
  assert.equal(copy.confirm, true);
});

test('duplicar não altera o original nem compartilha objetos com ele', () => {
  const presets = [{ id: 'a', name: 'Site', kind: 'launcher', parentId: null, steps: [{ type: 'launch', target: 'x' }] }];
  const snapshot = structuredClone(presets);
  const [copy] = duplicatePlan(presets, 'a', counterIds());
  copy.steps[0].target = 'y';
  assert.deepEqual(presets, snapshot);
});

test('id inexistente devolve lista vazia', () => {
  assert.deepEqual(duplicatePlan([], 'nada', counterIds()), []);
});
