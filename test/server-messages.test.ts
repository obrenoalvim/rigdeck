import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../public/i18n-en.js';
import { sourceMessages, templateMessages, templateOffenders } from './server-text.js';

test('toda mensagem fixa do servidor e das bibliotecas tem tradução no dicionário inglês', () => {
  const missing = sourceMessages().filter((message) => !Object.hasOwn(en, message));
  assert.deepEqual(missing, []);
});

test('o levantamento acha as mensagens de erro, inclusive as de rota e de biblioteca', () => {
  const found = sourceMessages();
  assert.ok(found.includes('botão não encontrado, talvez tenha sido apagado em outro aparelho'));
  assert.ok(found.includes('nenhum navegador Chromium encontrado pra abrir em modo app (Brave/Chrome/Edge)'));
  assert.ok(found.includes('"{nome}": id ausente'));
});

test('mensagem de erro montada em template literal é acusada', () => {
  assert.deepEqual(templateMessages('throw new Error(`tecla desconhecida: "${key}"`);'), ['tecla desconhecida: "${key}"']);
  assert.deepEqual(templateMessages('return `nome passa de ${MAX} caracteres`;'), ['nome passa de ${MAX} caracteres']);
  assert.deepEqual(templateMessages('done(new Error(reason ? `fechou: ${reason}` : other));'), ['fechou: ${reason}']);
  assert.deepEqual(templateMessages('logError(`falhou para ${target}`);'), []);
});

test('nenhuma mensagem de erro do servidor é montada em template sem molde, fora as que só vão para o log', () => {
  assert.deepEqual(templateOffenders(), []);
});
