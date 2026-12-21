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
