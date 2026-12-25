import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchWidgets } from '../public/search-core.js';
import { setDictionary } from '../public/i18n.js';

const widgets = [
  { type: 'water', label: 'Água', description: 'Conta os copos do dia', category: 'Dia a dia' },
  { type: 'clock', label: 'Relógio', description: 'Hora em outro fuso', category: 'Tempo' },
  { type: 'cs2', label: 'CS2', description: 'Bomba e partida ao vivo', category: 'Jogos' },
];

const types = (list) => list.map((def) => def.type);

test('vazio devolve todos os widgets', () => {
  assert.deepEqual(types(searchWidgets(widgets, '')), ['water', 'clock', 'cs2']);
  assert.deepEqual(types(searchWidgets(widgets, '   ')), ['water', 'clock', 'cs2']);
});

test('ignora acento e maiúscula', () => {
  assert.deepEqual(types(searchWidgets(widgets, 'AGUA')), ['water']);
  assert.deepEqual(types(searchWidgets(widgets, 'relogio')), ['clock']);
});

test('várias palavras precisam aparecer, em qualquer ordem', () => {
  assert.deepEqual(types(searchWidgets(widgets, 'copos dia')), ['water']);
  assert.deepEqual(types(searchWidgets(widgets, 'dia copos')), ['water']);
  assert.deepEqual(types(searchWidgets(widgets, 'copos relogio')), []);
});

test('acha pela descrição', () => {
  assert.deepEqual(types(searchWidgets(widgets, 'fuso')), ['clock']);
});

test('acha pela categoria', () => {
  assert.deepEqual(types(searchWidgets(widgets, 'jogos')), ['cs2']);
});

test('com dicionário, busca no rótulo, na descrição e na categoria traduzidos', () => {
  setDictionary({ 'Relógio': 'Clock', 'Hora em outro fuso': 'Time in another zone', Jogos: 'Games' });
  try {
    assert.deepEqual(types(searchWidgets(widgets, 'clock')), ['clock']);
    assert.deepEqual(types(searchWidgets(widgets, 'zone')), ['clock']);
    assert.deepEqual(types(searchWidgets(widgets, 'games')), ['cs2']);
  } finally {
    setDictionary({});
  }
});

test('nada encontrado devolve lista vazia', () => {
  assert.deepEqual(searchWidgets(widgets, 'xyz'), []);
});
