import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS } from '../public/config/catalog.js';
import { KITS, kitItems } from '../public/config/kits.js';

test('todo id de ação citado num kit existe no catálogo', () => {
  const known = new Set(ACTIONS.map((action) => action.id));
  for (const kit of KITS) {
    for (const id of kit.actions) assert.ok(known.has(id), `${kit.id}: ${id}`);
  }
});

test('nenhum kit passa de 8 teclas', () => {
  for (const kit of KITS) assert.ok(kit.actions.length <= 8, kit.id);
});

test('nenhum kit tem ação de energia além de bloquear o PC', () => {
  for (const kit of KITS) {
    for (const id of kit.actions) {
      const preset = ACTIONS.find((action) => action.id === id).create({ name: id, target: '', processName: '' });
      for (const step of preset.steps ?? []) {
        if (step.type === 'power') assert.equal(step.action, 'lock', `${kit.id}: ${id}`);
      }
    }
  }
});

test('kitItems sem nome de pasta põe os botões direto na tela, e com nome cria a pasta antes deles', () => {
  const kit = KITS.find((item) => item.id === 'musica');
  const direto = kitItems(kit, null);
  assert.equal(direto.length, kit.actions.length);
  assert.ok(direto.every((item) => item.parentId === null));
  const pasta = kitItems(kit, 'Música e som');
  assert.equal(pasta[0].kind, 'folder');
  assert.equal(pasta[0].name, 'Música e som');
  assert.ok(pasta.slice(1).every((item) => item.parentId === pasta[0].id));
  assert.equal(new Set(pasta.map((item) => item.id)).size, pasta.length);
});
