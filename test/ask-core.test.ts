import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runConfirm } from '../public/ask-core.js';

test('sem a opção, botão comum executa sem perguntar', () => {
  assert.equal(runConfirm({ name: 'Site', kind: 'launcher', steps: [{ type: 'launch', target: 'x' }] }), null);
  assert.equal(runConfirm({ name: 'Site', confirm: null, steps: [{ type: 'launch', target: 'x' }] }), null);
});

test('com a opção, botão comum pede para executar com o nome dele', () => {
  assert.deepEqual(runConfirm({ name: 'Site', confirm: true, steps: [{ type: 'launch', target: 'x' }] }), {
    message: 'Executar "Site"?',
    okLabel: 'Executar',
  });
});

test('com a opção e passo de energia, pergunta só uma vez com o texto da energia', () => {
  const lock = runConfirm({ name: 'Tela', confirm: true, steps: [{ type: 'power', action: 'lock' }] });
  assert.deepEqual(lock, { message: 'Executar "Tela"?', okLabel: 'Executar' });
  const restart = runConfirm({ name: 'Reinicia', confirm: true, steps: [{ type: 'power', action: 'restart' }] });
  assert.deepEqual(restart, { message: 'Reiniciar o PC agora?', okLabel: 'Reiniciar', danger: true });
});

test('pasta, pasta do disco e widget nunca perguntam', () => {
  for (const kind of ['folder', 'fs-folder', 'widget']) {
    assert.equal(runConfirm({ name: 'X', kind, confirm: true }), null, kind);
  }
});

test('o toque duplo usa a própria pergunta', () => {
  const preset = { name: 'Duplo', confirm: true, steps: [{ type: 'launch', target: 'a' }], doubleSteps: [{ type: 'launch', target: 'b' }] };
  assert.deepEqual(runConfirm(preset, 'double'), { message: 'Executar "Duplo"?', okLabel: 'Executar' });
});
