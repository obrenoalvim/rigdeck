import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEND_MAX, isLink } from '../public/widgets/send-core.js';

test('SEND_MAX limita o texto em 2000 caracteres', () => {
  assert.equal(SEND_MAX, 2000);
});

test('isLink aceita endereco http e https inteiro, aparado nas pontas', () => {
  assert.equal(isLink('https://exemplo.com/pagina?x=1'), true);
  assert.equal(isLink('http://localhost:8096'), true);
  assert.equal(isLink('  https://exemplo.com \n'), true);
});

test('isLink recusa texto comum, outros protocolos e endereco com espaco no meio', () => {
  assert.equal(isLink('oi, tudo bem?'), false);
  assert.equal(isLink('https://exemplo.com e mais texto'), false);
  assert.equal(isLink('javascript:alert(1)'), false);
  assert.equal(isLink('ftp://exemplo.com'), false);
  assert.equal(isLink('https://'), false);
  assert.equal(isLink('   '), false);
  assert.equal(isLink(''), false);
});
