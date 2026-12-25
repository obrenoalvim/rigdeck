import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchButtons } from '../public/search-core.js';

const presets = [
  { id: 'tab', name: 'Trabalho', kind: 'folder', parentId: 'tabs' },
  { id: 'jogos', name: 'Jogos', kind: 'folder', parentId: null },
  { id: 'docs', name: 'Documentos', kind: 'folder', parentId: 'tab' },
  { id: 'vsc', name: 'VS Code', kind: 'launcher', parentId: 'docs' },
  { id: 'cafe', name: 'Café', kind: 'launcher', parentId: null },
  { id: 'steam', name: 'Abrir o Steam', kind: 'launcher', parentId: 'jogos' },
  { id: 'ciclo1', name: 'Ciclo A', kind: 'folder', parentId: 'ciclo2' },
  { id: 'ciclo2', name: 'Ciclo B', kind: 'folder', parentId: 'ciclo1' },
];

test('ignora acento e maiúscula', () => {
  assert.deepEqual(searchButtons(presets, 'CAFE').map((h) => h.preset.id), ['cafe']);
  assert.deepEqual(searchButtons(presets, 'café').map((h) => h.preset.id), ['cafe']);
});

test('ordena por começo do nome, começo de palavra, meio e sigla', () => {
  const list = [
    { id: 'meio', name: 'Mesajogo', parentId: null },
    { id: 'palavra', name: 'Pré jogo', parentId: null },
    { id: 'inicio', name: 'Jogos', parentId: null },
    { id: 'sigla', name: 'Jk Oficial Gaming', parentId: null },
  ];
  assert.deepEqual(searchButtons(list, 'jogo').map((h) => h.preset.id), ['inicio', 'palavra', 'meio']);
  assert.deepEqual(searchButtons(list, 'jog').map((h) => h.preset.id), ['inicio', 'palavra', 'meio', 'sigla']);
});

test('aceita sigla pelas iniciais das palavras', () => {
  assert.deepEqual(searchButtons(presets, 'vc').map((h) => h.preset.id), ['vsc']);
});

test('devolve no máximo 30 resultados', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `i${i}`, name: `Item ${i}`, parentId: null }));
  assert.equal(searchButtons(many, 'item').length, 30);
});

test('cada resultado traz o caminho até a pasta, começando pela aba', () => {
  assert.deepEqual(searchButtons(presets, 'vs code')[0].path, ['Trabalho', 'Documentos']);
  assert.deepEqual(searchButtons(presets, 'café')[0].path, ['Início']);
  assert.deepEqual(searchButtons(presets, 'steam')[0].path, ['Início', 'Jogos']);
});

test('aba não aparece como se estivesse dentro de Início', () => {
  assert.deepEqual(searchButtons(presets, 'trabalho')[0].path, ['Abas']);
});

test('ciclo de parentId não trava a busca', () => {
  assert.equal(searchButtons(presets, 'ciclo').length, 2);
});

test('busca vazia não devolve nada', () => {
  assert.deepEqual(searchButtons(presets, '   '), []);
});
