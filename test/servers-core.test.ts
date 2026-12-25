import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpenHere, openHereUrl, readingText, scopeText, serversFace } from '../public/widgets/servers-core.js';

test('tile mostra a quantidade e as portas, ou diz que nenhum servidor está aberto', () => {
  assert.deepEqual(serversFace([]), { value: '0', sub: 'Nenhum servidor aberto' });
  assert.deepEqual(serversFace([{ port: 3000 }, { port: 5173 }]), { value: '2', sub: '3000, 5173' });
});

test('escopo diz se o servidor está na rede ou só no PC', () => {
  assert.equal(scopeText(true), 'aberto na rede');
  assert.equal(scopeText(false), 'só no PC');
});

test('Abrir aqui aparece quando o servidor está na rede ou quando o deck está no próprio PC', () => {
  assert.equal(canOpenHere({ network: true }, false), true);
  assert.equal(canOpenHere({ network: false }, true), true);
  assert.equal(canOpenHere({ network: false }, false), false);
});

test('Abrir aqui usa o mesmo endereço por onde o deck foi aberto, com a porta do servidor', () => {
  assert.equal(openHereUrl('192.168.0.10', 3000), 'http://192.168.0.10:3000');
  assert.equal(openHereUrl('localhost', 5173), 'http://localhost:5173');
});

test('texto da leitura avisa quando a última tentativa falhou', () => {
  assert.match(readingText(0, true), /^Não consegui ler agora\. Mostrando a leitura de /);
  assert.match(readingText(0, false), /^Lido às /);
});
