import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brightnessFace, controllable } from '../public/widgets/brightness-core.js';

test('só entram os monitores que aceitam mudar o brilho', () => {
  const monitors = [
    { index: 0, name: 'Monitor 1', level: 40 },
    { index: 1, name: 'Monitor 2', level: null },
  ];
  assert.deepEqual(controllable(monitors).map((m) => m.index), [0]);
});

test('tecla mostra o nível do primeiro monitor que aceita', () => {
  const monitors = [
    { index: 0, name: 'Monitor 1', level: 65 },
    { index: 1, name: 'Monitor 2', level: 30 },
  ];
  assert.deepEqual(brightnessFace(monitors), { value: '65%', sub: 'Monitor 1' });
});

test('com um só monitor que aceita, a tecla diz Brilho', () => {
  assert.deepEqual(brightnessFace([{ index: 0, name: 'Monitor 1', level: 65 }]), { value: '65%', sub: 'Brilho' });
  assert.deepEqual(brightnessFace([{ index: 0, name: 'Monitor 1', level: 65 }, { index: 1, name: 'Monitor 2', level: null }]), {
    value: '65%',
    sub: 'Brilho',
  });
});

test('nenhum monitor aceita: tecla diz Sem controle', () => {
  assert.deepEqual(brightnessFace([{ index: 0, name: 'Monitor 1', level: null }]), { value: 'Sem controle', sub: 'Brilho' });
  assert.deepEqual(brightnessFace([]), { value: 'Sem controle', sub: 'Brilho' });
});
