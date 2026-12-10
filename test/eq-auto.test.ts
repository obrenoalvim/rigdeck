import test from 'node:test';
import assert from 'node:assert';
import { decideEqAction, normalizeProcessName, type EqRule } from '../src/lib/eq-auto.js';

const P = [5, 4, 3, 2, 1, 0, -1, -2];
const C = [0, 0, 0, 0, 0, 0, 0, 0];
const A: EqRule = { id: 'a', process: 'cs2', presetName: 'Jogo', bands: P };

test('decideEqAction aplica a regra quando o processo sobe', () => {
  const r = decideEqAction([A], new Set(['cs2']), { activeRuleId: null, savedBands: null }, C);
  assert.deepStrictEqual(r.apply, P);
  assert.deepStrictEqual(r.next, { activeRuleId: 'a', savedBands: C });
});

test('decideEqAction nao reaplica se a regra ja esta ativa', () => {
  const r = decideEqAction([A], new Set(['cs2']), { activeRuleId: 'a', savedBands: C }, P);
  assert.strictEqual(r.apply, null);
});

test('decideEqAction restaura as bandas salvas quando o processo some', () => {
  const r = decideEqAction([A], new Set(['explorer']), { activeRuleId: 'a', savedBands: C }, P);
  assert.deepStrictEqual(r.apply, C);
  assert.deepStrictEqual(r.next, { activeRuleId: null, savedBands: null });
});

test('decideEqAction nao faz nada sem processo e sem regra ativa', () => {
  const r = decideEqAction([A], new Set(), { activeRuleId: null, savedBands: null }, C);
  assert.strictEqual(r.apply, null);
});

test('normalizeProcessName normaliza nome do exe', () => {
  assert.strictEqual(normalizeProcessName(' CS2.exe '), 'cs2');
});

test('normalizeProcessName rejeita vazio', () => {
  assert.throws(() => normalizeProcessName(''), /processo obrigatorio/);
});
