import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_TEXT, noteFace, noteText } from '../public/widgets/note-core.js';

test('noteText lê o texto salvo e ignora valor inválido', () => {
  assert.equal(noteText({ text: 'Olá' }), 'Olá');
  assert.equal(noteText({}), '');
  assert.equal(noteText(undefined), '');
  assert.equal(noteText({ text: 42 }), '');
  assert.equal(noteText({ text: ['a'] }), '');
});

test('noteText corta o texto em 2000 caracteres', () => {
  assert.equal(noteText({ text: 'a'.repeat(MAX_TEXT + 50) }).length, MAX_TEXT);
});

test('noteFace mostra as primeiras linhas não vazias', () => {
  assert.equal(noteFace('Compras\n\n   \nLeite\nPão'), 'Compras\nLeite\nPão');
  const longo = Array.from({ length: 20 }, (_, i) => `linha ${i}`).join('\n');
  assert.equal(noteFace(longo).split('\n').length, 9);
});

test('noteFace sem texto mostra a dica para escrever', () => {
  assert.equal(noteFace(''), 'Toque para escrever');
  assert.equal(noteFace(' \n\t\n'), 'Toque para escrever');
});
