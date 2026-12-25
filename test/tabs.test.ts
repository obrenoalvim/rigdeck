import { test } from 'node:test';
import assert from 'node:assert/strict';
import { folderPath, tabIdOf, tabLabel, tabsOf } from '../public/tabs-core.js';

const presets = [
  { id: 'a', name: 'Spotify' },
  { id: 'jogos', name: 'Jogos', kind: 'folder', parentId: null },
  { id: 't1', name: 'Trabalho', kind: 'folder', parentId: 'tabs' },
  { id: 'docs', name: 'Docs', kind: 'folder', parentId: 't1' },
  { id: 'b', name: 'VS Code', parentId: 'docs' },
];

test('abas ficam fora da tela inicial', () => {
  assert.deepEqual(tabsOf(presets).map((p) => p.id), ['t1']);
  assert.deepEqual(presets.filter((p) => (p.parentId || null) === null).map((p) => p.id), ['a', 'jogos']);
});

test('acha a aba de qualquer pasta dentro dela', () => {
  assert.equal(tabIdOf(presets, 't1'), 't1');
  assert.equal(tabIdOf(presets, 'docs'), 't1');
  assert.equal(tabIdOf(presets, 'jogos'), null);
  assert.equal(tabIdOf(presets, null), null);
  assert.equal(tabIdOf(presets, 'apagada'), null);
  assert.deepEqual(folderPath(presets, 'docs').map((p) => p.id), ['t1', 'docs']);
});

test('nome da aba leva o emoji com espaço', () => {
  assert.equal(tabLabel({ name: 'Trabalho' }), 'Trabalho');
  assert.equal(tabLabel({ name: 'Trabalho', icon: '💼' }), '💼 Trabalho');
});
