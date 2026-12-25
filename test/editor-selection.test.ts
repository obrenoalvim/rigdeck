import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeIds, descendantIds, withDescendants, topLevelIds, moveTargets, undoOrder } from '../public/config/selection-core.js';

const presets = [
  { id: 'tab', name: 'Jogos', parentId: 'tabs', kind: 'folder' },
  { id: 'pasta', name: 'Indie', kind: 'folder', parentId: null },
  { id: 'sub', name: 'Roguelike', kind: 'folder', parentId: 'pasta' },
  { id: 'jogo', name: 'Hades', kind: 'launcher', parentId: 'sub' },
  { id: 'site', name: 'Loja', kind: 'launcher', parentId: null },
  { id: 'fs', name: 'Fotos', kind: 'fs-folder', parentId: null },
];

test('intervalo do Shift vai do último marcado até o clicado, nos dois sentidos', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(rangeIds(ids, 'b', 'd'), ['b', 'c', 'd']);
  assert.deepEqual(rangeIds(ids, 'd', 'b'), ['b', 'c', 'd']);
  assert.deepEqual(rangeIds(ids, 'c', 'c'), ['c']);
});

test('intervalo sem âncora na pasta devolve só o clicado', () => {
  assert.deepEqual(rangeIds(['a', 'b'], 'zz', 'b'), ['b']);
});

test('descendentes incluem subpastas e filhos de subpastas', () => {
  assert.deepEqual(descendantIds(presets, 'pasta'), ['sub', 'jogo']);
  assert.deepEqual(descendantIds(presets, 'site'), []);
});

test('apagar conta a pasta marcada com o que está dentro, sem repetir', () => {
  assert.deepEqual(withDescendants(presets, ['pasta', 'sub']).sort(), ['jogo', 'pasta', 'sub']);
});

test('pasta marcada junto com filho dela fica só como pasta', () => {
  assert.deepEqual(topLevelIds(presets, ['sub', 'pasta', 'site']), ['pasta', 'site']);
  assert.deepEqual(topLevelIds(presets, ['jogo', 'site']), ['jogo', 'site']);
});

test('ordem para desfazer guarda os irmãos de quem sai e o conteúdo de cada pasta apagada', () => {
  assert.deepEqual(undoOrder(presets, ['pasta']), [
    [null, ['pasta', 'site', 'fs']],
    ['pasta', ['sub']],
    ['sub', ['jogo']],
  ]);
});

test('ordem para desfazer não repete a pasta quando o filho também está marcado', () => {
  assert.deepEqual(undoOrder(presets, ['site', 'fs', 'jogo', 'sub']), [
    [null, ['pasta', 'site', 'fs']],
    ['pasta', ['sub']],
    ['sub', ['jogo']],
  ]);
});

test('destinos: raiz, abas e pastas, sem a própria pasta nem quem está dentro dela', () => {
  const targets = moveTargets(presets, ['pasta']).map((t) => t.id);
  assert.deepEqual(targets, [null, 'tab']);
});

test('destinos de itens soltos incluem todas as pastas e abas, e nunca pasta de imagem', () => {
  const targets = moveTargets(presets, ['site', 'jogo']).map((t) => t.id);
  assert.deepEqual(targets, [null, 'tab', 'pasta', 'sub']);
});
