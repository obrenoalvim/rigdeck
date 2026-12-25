import test from 'node:test';
import assert from 'node:assert/strict';
import { AltSides, stepsChanged } from '../src/lib/alt-side.js';
import type { Preset, StepResult } from '../src/types.js';

const ok: StepResult[] = [{ ok: true }];
const falhou: StepResult[] = [{ ok: false, error: 'x' }];
const botao = (extra: Partial<Preset> = {}): Preset => ({
  id: 'b1',
  name: 'Luz',
  steps: [{ type: 'key', key: 'A' }],
  altSteps: [{ type: 'key', key: 'B' }],
  ...extra,
});
const tocar = (sides: AltSides, preset: Preset, results = ok, perfil = 'default') => sides.start(perfil, preset).settle(results);

test('dois toques com sucesso: o primeiro roda os passos normais, o próximo os alternativos', () => {
  const sides = new AltSides();
  const luz = botao();
  assert.deepStrictEqual(sides.start('default', luz).steps, luz.steps);
  assert.equal(tocar(sides, luz), true);
  assert.deepStrictEqual(sides.start('default', luz).steps, luz.altSteps);
  assert.deepStrictEqual(sides.ids('default'), ['b1']);
  assert.equal(tocar(sides, luz), true);
  assert.deepStrictEqual(sides.start('default', luz).steps, luz.steps);
  assert.deepStrictEqual(sides.ids('default'), []);
});

test('falha em qualquer passo mantém o lado onde estava', () => {
  const sides = new AltSides();
  const luz = botao();
  assert.equal(tocar(sides, luz, falhou), false);
  assert.deepStrictEqual(sides.ids('default'), []);
  tocar(sides, luz);
  assert.equal(tocar(sides, luz, [{ ok: true }, { ok: false }]), false);
  assert.deepStrictEqual(sides.ids('default'), ['b1']);
});

test('toque duplo roda os passos do duplo e não troca de lado', () => {
  const sides = new AltSides();
  const luz = botao({ doubleSteps: [{ type: 'key', key: 'C' }] });
  const duplo = sides.start('default', luz, true);
  assert.deepStrictEqual(duplo.steps, luz.doubleSteps);
  assert.equal(duplo.settle(ok), false);
  assert.deepStrictEqual(sides.ids('default'), []);
});

test('dois aparelhos tocando durante a mesma execução deixam o segundo lado', () => {
  const sides = new AltSides();
  const luz = botao();
  const celular = sides.start('default', luz);
  const tablet = sides.start('default', luz);
  assert.equal(celular.settle(ok), true);
  assert.equal(tablet.settle(ok), false);
  assert.deepStrictEqual(sides.ids('default'), ['b1']);
});

test('passos editados ou apagados durante a execução descartam a troca de lado', () => {
  const luz = botao();
  const casos: Array<(sides: AltSides) => void> = [
    (sides) => sides.forget('default', luz.id),
    (sides) => sides.clear('default'),
    (sides) => sides.clear(),
  ];
  for (const mudar of casos) {
    const sides = new AltSides();
    const emAndamento = sides.start('default', luz);
    mudar(sides);
    assert.equal(emAndamento.settle(ok), false);
    assert.deepStrictEqual(sides.ids('default'), []);
  }
});

test('o mesmo id em outro perfil tem o próprio lado', () => {
  const sides = new AltSides();
  const luz = botao();
  tocar(sides, luz);
  assert.deepStrictEqual(sides.start('abcdef12', luz).steps, luz.steps);
  assert.deepStrictEqual(sides.ids('abcdef12'), []);
  tocar(sides, luz, ok, 'abcdef12');
  sides.clear('abcdef12');
  assert.deepStrictEqual(sides.ids('default'), ['b1']);
  assert.deepStrictEqual(sides.ids('abcdef12'), []);
});

test('botão sem altSteps nunca troca de lado', () => {
  const sides = new AltSides();
  const simples = botao({ altSteps: null });
  assert.equal(tocar(sides, simples), false);
  assert.deepStrictEqual(sides.start('default', simples).steps, simples.steps);
  assert.deepStrictEqual(sides.ids('default'), []);
});

test('mudar os passos do botão volta ao primeiro lado, mas mudar só o nome não', () => {
  const luz = botao();
  assert.equal(stepsChanged(luz, { ...luz, altName: 'Desligar' }), false);
  assert.equal(stepsChanged(luz, { ...luz, altSteps: [{ type: 'key', key: 'C' }] }), true);
  assert.equal(stepsChanged(luz, { ...luz, steps: [] }), true);
  assert.equal(stepsChanged(luz, { ...luz, altSteps: null }), true);
  const sides = new AltSides();
  tocar(sides, luz);
  assert.equal(sides.forget('default', luz.id), true);
  assert.deepStrictEqual(sides.start('default', luz).steps, luz.steps);
});
