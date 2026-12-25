import { test } from 'node:test';
import assert from 'node:assert/strict';
import { powerConfirm } from '../public/power-core.js';

test('botao sem passo de energia nao pede confirmacao', () => {
  assert.equal(powerConfirm({ steps: [{ type: 'power', action: 'lock' }, { type: 'key', key: 'F11' }] }), null);
  assert.equal(powerConfirm({ steps: [{ type: 'power', action: 'sleep' }] }), null);
  assert.equal(powerConfirm({}), null);
});

test('reiniciar pede confirmacao com o texto certo', () => {
  assert.deepEqual(powerConfirm({ steps: [{ type: 'power', action: 'restart' }] }), {
    message: 'Reiniciar o PC agora?',
    okLabel: 'Reiniciar',
  });
});

test('a confirmacao olha so os passos do toque dado', () => {
  const preset = { steps: [{ type: 'power', action: 'lock' }], doubleSteps: [{ type: 'power', action: 'shutdown' }] };
  assert.equal(powerConfirm(preset), null);
  assert.deepEqual(powerConfirm(preset, 'double'), { message: 'Desligar o PC agora?', okLabel: 'Desligar' });
});

test('energia perigosa na ação alternada pede confirmação no toque simples, não no duplo', () => {
  const preset = { steps: [{ type: 'key', key: 'F11' }], altSteps: [{ type: 'power', action: 'shutdown' }], doubleSteps: [{ type: 'key', key: 'F12' }] };
  assert.equal(powerConfirm(preset)?.message, 'Desligar o PC agora?');
  assert.equal(powerConfirm(preset, 'double'), null);
});

test('desligar tem prioridade sobre reiniciar no mesmo botao', () => {
  const ask = powerConfirm({ steps: [{ type: 'power', action: 'restart' }, { type: 'power', action: 'shutdown' }] });
  assert.equal(ask?.message, 'Desligar o PC agora?');
});
