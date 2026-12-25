import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PLAYERS, MAX_POINTS, MIN_POINTS, leaderOf, normalizeName, normalizePlayers, normalizePoints, scoreFace, withPlayerAdded, withPlayerRemoved, withPoints, withPointsReset, withName, withUndo, roundOf } from '../public/widgets/score-core.js';

const jogo = (...pontos: number[]) => ({ players: pontos.map((points, i) => ({ id: `p${i + 1}`, name: `J${i + 1}`, points })) });

test('pontos respeitam os limites de -9999 a 9999 e somar para no limite', () => {
  assert.equal(withPoints(jogo(MAX_POINTS), 'p1', 5).players[0].points, MAX_POINTS);
  assert.equal(withPoints(jogo(MIN_POINTS), 'p1', -1).players[0].points, MIN_POINTS);
  assert.equal(normalizePoints(MAX_POINTS + 1), 0);
  assert.equal(normalizePoints(MIN_POINTS - 1), 0);
});

test('pontos inválidos viram 0 e aceitam número em texto', () => {
  for (const value of [undefined, null, '', 'abc', 2.5, NaN, Infinity]) assert.equal(normalizePoints(value), 0);
  assert.equal(normalizePoints('42'), 42);
  assert.equal(normalizePoints(-7), -7);
});

test('nome é aparado, cortado em 20 caracteres e vira Jogador N se vazio', () => {
  assert.equal(normalizeName('  Ana  ', 0), 'Ana');
  assert.equal(normalizeName('x'.repeat(30), 0).length, 20);
  assert.equal(normalizeName('😀'.repeat(30), 0), '😀'.repeat(20));
  assert.equal(normalizeName('   ', 2), 'Jogador 3');
  assert.equal(normalizeName(undefined, 0), 'Jogador 1');
  assert.equal(withName(jogo(0, 0), 'p2', '  Bruno ').players[1].name, 'Bruno');
});

test('participantes ficam entre 2 e 6', () => {
  assert.equal(normalizePlayers(undefined).length, 2);
  let options = jogo(0, 0);
  for (let i = 0; i < 10; i++) options = withPlayerAdded(options, `novo${i}`);
  assert.equal(options.players.length, MAX_PLAYERS);
  assert.equal(options.players[MAX_PLAYERS - 1].name, 'Jogador 6');
  for (let i = 0; i < 10; i++) options = withPlayerRemoved(options, options.players[0].id);
  assert.equal(options.players.length, 2);
});

test('líder é quem tem o maior total, e empate no topo não tem líder', () => {
  assert.equal(leaderOf(jogo(3, 1)), 0);
  assert.equal(leaderOf(jogo(0, 4, 2)), 1);
  assert.equal(leaderOf(jogo(2, 2, 1)), -1);
  assert.equal(leaderOf(jogo(0, 0)), -1);
});

test('botão com dois participantes mostra o placar e os nomes', () => {
  assert.deepEqual(scoreFace(jogo(3, 1)), { value: '3 x 1', sub: 'J1 x J2' });
  assert.deepEqual(scoreFace(jogo(-2, 0)), { value: '-2 x 0', sub: 'J1 x J2' });
});

test('botão com mais participantes mostra quem está na frente ou Empate', () => {
  assert.deepEqual(scoreFace(jogo(1, 5, 2)), { value: 'J2', sub: '5 pontos' });
  assert.deepEqual(scoreFace(jogo(4, 4, 1)), { value: 'Empate', sub: '4 pontos' });
  assert.deepEqual(scoreFace({ players: [{ name: 'Ana', points: 1 }, { name: 'Bia', points: 0 }, { name: 'Caio', points: 0 }] }), { value: 'Ana', sub: '1 ponto' });
});

test('desfazer depois de outro aparelho mexer aplica só a volta do próprio toque', () => {
  const base = jogo(0, 0);
  const meu = withPoints(base, 'p1', 5);
  const outro = withPoints(meu, 'p1', 3);
  assert.equal(withPoints(outro, 'p1', -5).players[0].points, 3);
});

test('toque e desfazer em quem outro aparelho tirou não caem em outra pessoa', () => {
  const depois = withPlayerRemoved(jogo(1, 2, 3), 'p2');
  assert.deepEqual(withPoints(depois, 'p2', 5), depois);
  assert.deepEqual(withName(depois, 'p2', 'Ana'), depois);
  assert.deepEqual(withPlayerRemoved(depois, 'p2'), depois);
  assert.equal(withPoints(depois, 'p3', -1).players[1].points, 2);
});

test('zerar mantém nomes e participantes', () => {
  const zerado = withPointsReset({ players: [{ id: 'a', name: 'Ana', points: 7 }, { id: 'b', name: 'Bia', points: -3 }] });
  assert.deepEqual(zerado, { players: [{ id: 'a', name: 'Ana', points: 0 }, { id: 'b', name: 'Bia', points: 0 }], round: 1 });
});

test('dado gravado estranho vira placar válido', () => {
  assert.equal(normalizePlayers('lixo').length, 2);
  assert.deepEqual(normalizePlayers([null, 'x']), [{ id: 'p1', name: 'Jogador 1', points: 0 }, { id: 'p2', name: 'Jogador 2', points: 0 }]);
  assert.deepEqual(normalizePlayers([{ name: 'Ana', points: '5' }, { name: 'Bia', points: 2.5 }]), [{ id: 'p1', name: 'Ana', points: 5 }, { id: 'p2', name: 'Bia', points: 0 }]);
  assert.deepEqual(normalizePlayers([{ id: 'p2' }, { id: 'p2' }]).map((p) => p.id), ['p2', 'p2-']);
  assert.equal(normalizePlayers(Array.from({ length: 9 }, () => ({}))).length, MAX_PLAYERS);
  assert.deepEqual(scoreFace(undefined), { value: '0 x 0', sub: 'Jogador 1 x Jogador 2' });
});

test('acrescentar depois de tirar alguém não repete o nome padrão', () => {
  const three = withPlayerAdded({}, 'c');
  const two = withPlayerRemoved(three, three.players[0].id);
  const names = withPlayerAdded(two, 'd').players.map((player: { name: string }) => player.name);
  assert.equal(new Set(names).size, 3);
});

test('desfazer é descartado quando os pontos foram zerados depois da marcação', () => {
  const marcado = withPoints(jogo(0, 0), 'p1', 5);
  const entrada = { id: 'p1', delta: 5, round: roundOf(marcado) };
  assert.equal(withUndo(marcado, entrada).players[0].points, 0);
  const zerado = withPointsReset(marcado);
  assert.equal(withUndo(zerado, entrada).players[0].points, 0);
  assert.equal(withUndo(withPoints(zerado, 'p2', 1), entrada).players[0].points, 0);
  assert.equal(roundOf(withName(withPlayerAdded(withPoints(zerado, 'p1', 1), 'novo'), 'p1', 'Ana')), 1);
});
