import test from 'node:test';
import assert from 'node:assert';
import { decideEqAction, normalizeProcessName, type EqRule } from '../src/lib/eq-auto.js';

const P = [5, 4, 3, 2, 1, 0, -1, -2];
const C = [0, 0, 0, 0, 0, 0, 0, 0];
const A: EqRule = { id: 'a', process: 'cs2', presetName: 'Jogo', bands: P };

test('decideEqAction aplica a regra quando o processo sobe', () => {
  const r = decideEqAction([A], new Set(['cs2']), { activeRuleId: null, savedBands: null, activeBands: null }, C);
  assert.deepStrictEqual(r.apply, P);
  assert.deepStrictEqual(r.next, { activeRuleId: 'a', savedBands: C, activeBands: P });
});

test('decideEqAction nao reaplica se a regra ja esta ativa', () => {
  const r = decideEqAction([A], new Set(['cs2']), { activeRuleId: 'a', savedBands: C, activeBands: P }, P);
  assert.strictEqual(r.apply, null);
});

test('decideEqAction reaplica as bandas quando a regra ativa foi editada', () => {
  const editada = { ...A, bands: C };
  const r = decideEqAction([editada], new Set(['cs2']), { activeRuleId: 'a', savedBands: C, activeBands: P }, P);
  assert.deepStrictEqual(r.apply, C);
  assert.deepStrictEqual(r.next, { activeRuleId: 'a', savedBands: C, activeBands: C });
});

test('decideEqAction restaura as bandas salvas quando o processo some', () => {
  const r = decideEqAction([A], new Set(['explorer']), { activeRuleId: 'a', savedBands: C, activeBands: P }, P);
  assert.deepStrictEqual(r.apply, C);
  assert.deepStrictEqual(r.next, { activeRuleId: null, savedBands: null, activeBands: null });
});

test('decideEqAction nao faz nada sem processo e sem regra ativa', () => {
  const r = decideEqAction([A], new Set(), { activeRuleId: null, savedBands: null, activeBands: null }, C);
  assert.strictEqual(r.apply, null);
});

test('normalizeProcessName normaliza nome do exe', () => {
  assert.strictEqual(normalizeProcessName(' CS2.exe '), 'cs2');
});

test('normalizeProcessName rejeita vazio', () => {
  assert.throws(() => normalizeProcessName(''), /processo obrigatorio/);
});
