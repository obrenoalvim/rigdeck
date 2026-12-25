import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTheme } from '../public/theme-core.js';

test('automático segue o aparelho: claro vira papel', () => {
  assert.equal(resolveTheme('auto', true), 'papel');
});

test('automático segue o aparelho: escuro vira padrão', () => {
  assert.equal(resolveTheme('auto', false), 'padrao');
});

test('tema fixo não muda, qualquer que seja o modo do aparelho', () => {
  assert.equal(resolveTheme('cereja', true), 'cereja');
  assert.equal(resolveTheme('neon', false), 'neon');
  assert.equal(resolveTheme('papel', false), 'papel');
  assert.equal(resolveTheme('lavanda', true), 'lavanda');
  assert.equal(resolveTheme('menta', false), 'menta');
  assert.equal(resolveTheme('contraste', true), 'contraste');
});

test('id desconhecido vira padrão', () => {
  assert.equal(resolveTheme('inexistente', true), 'padrao');
  assert.equal(resolveTheme(null, false), 'padrao');
});
