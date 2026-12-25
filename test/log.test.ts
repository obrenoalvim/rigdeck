import test from 'node:test';
import assert from 'node:assert';
import { shouldLogResponse } from '../src/lib/log.js';

test('shouldLogResponse ignora GET e HEAD rapidos e bem-sucedidos', () => {
  assert.strictEqual(shouldLogResponse('GET', 200, 5), false);
  assert.strictEqual(shouldLogResponse('HEAD', 304, 5), false);
});

test('shouldLogResponse registra respostas lentas', () => {
  assert.strictEqual(shouldLogResponse('GET', 200, 1000), true);
});

test('shouldLogResponse registra erros HTTP', () => {
  assert.strictEqual(shouldLogResponse('GET', 404, 5), true);
});

test('shouldLogResponse registra metodos que nao sao GET ou HEAD', () => {
  assert.strictEqual(shouldLogResponse('POST', 200, 5), true);
});

test('shouldLogResponse ignora 404 de icone', () => {
  assert.strictEqual(shouldLogResponse('GET', 404, 5, '/api/icon?path=C%3A%5Cnao.exe'), false);
  assert.strictEqual(shouldLogResponse('GET', 404, 5, '/api/icon/lookup?name=nada'), false);
});

test('shouldLogResponse registra 500 de icone', () => {
  assert.strictEqual(shouldLogResponse('GET', 500, 5, '/api/icon/lookup?name=nada'), true);
});

test('shouldLogResponse registra 404 de outra rota', () => {
  assert.strictEqual(shouldLogResponse('GET', 404, 5, '/api/presets/nao-existe'), true);
});
