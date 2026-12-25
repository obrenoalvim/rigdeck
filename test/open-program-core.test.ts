import test from 'node:test';
import assert from 'node:assert/strict';
import { RECENT_MAX, parseRecent, pushRecent, recentPrograms, searchPrograms } from '../public/widgets/open-program-core.js';

const programs = [
  { name: 'Calculadora', target: 'C:\\Apps\\calc.exe' },
  { name: 'Cálculo Rápido', target: 'C:\\Apps\\calculo.exe' },
  { name: 'Editor de Texto', target: 'C:\\Apps\\editor.exe' },
  { name: 'Mapa Geral', target: 'steam://rungameid/1' },
];

test('busca ignora acento e maiúscula', () => {
  assert.deepEqual(searchPrograms(programs, 'CÁLCULO').map((p) => p.name), ['Cálculo Rápido']);
  assert.deepEqual(searchPrograms(programs, 'calcul').map((p) => p.name), ['Calculadora', 'Cálculo Rápido']);
});

test('começo do nome e de palavra vêm antes do meio do texto', () => {
  assert.deepEqual(searchPrograms(programs, 'texto').map((p) => p.name), ['Editor de Texto']);
  assert.deepEqual(searchPrograms(programs, 'ra').map((p) => p.name), ['Cálculo Rápido', 'Calculadora', 'Mapa Geral']);
});

test('busca vazia devolve a lista inteira', () => {
  assert.equal(searchPrograms(programs, '   '), programs);
});

test('recentes ficam na frente, sem repetir, e no máximo 8', () => {
  let recent: string[] = [];
  for (let i = 0; i < 10; i++) recent = pushRecent(recent, `alvo-${i}`);
  assert.equal(recent.length, RECENT_MAX);
  assert.equal(recent[0], 'alvo-9');
  recent = pushRecent(recent, 'alvo-5');
  assert.equal(recent[0], 'alvo-5');
  assert.equal(recent.filter((item) => item === 'alvo-5').length, 1);
});

test('recentes apontam para programas existentes e ignoram os que sumiram', () => {
  assert.deepEqual(recentPrograms(programs, ['steam://rungameid/1', 'C:\\Sumiu\\x.exe', programs[0].target]), [programs[3], programs[0]]);
});

test('leitura dos recentes salvos aceita só uma lista de textos', () => {
  assert.deepEqual(parseRecent('["a", 3, "b"]'), ['a', 'b']);
  assert.deepEqual(parseRecent('{"a": 1}'), []);
  assert.deepEqual(parseRecent('não é json'), []);
});
