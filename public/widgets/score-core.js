import { t } from '../i18n.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_NAME = 20;
export const MIN_POINTS = -9999;
export const MAX_POINTS = 9999;

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function normalizePoints(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= MIN_POINTS && n <= MAX_POINTS ? n : 0;
}

export function defaultName(index) {
  return `Jogador ${index + 1}`;
}

export function shownName(player, index) {
  return player.name === defaultName(index) ? t('Jogador {numero}', { numero: index + 1 }) : player.name;
}

export function normalizeName(value, index) {
  const name = Array.from(String(value ?? '').trim()).slice(0, MAX_NAME).join('').trim();
  return name || defaultName(index);
}

export function normalizePlayers(value) {
  const list = Array.isArray(value) ? value.slice(0, MAX_PLAYERS) : [];
  while (list.length < MIN_PLAYERS) list.push(undefined);
  const used = new Set();
  return list.map((player, index) => {
    let id = typeof player?.id === 'string' && player.id && !used.has(player.id) ? player.id : `p${index + 1}`;
    while (used.has(id)) id += '-';
    used.add(id);
    return { id, name: normalizeName(player?.name, index), points: normalizePoints(player?.points) };
  });
}

export function scoreOf(options) {
  return normalizePlayers(options?.players);
}

export function roundOf(options) {
  return Number.isInteger(options?.round) && options.round > 0 ? options.round : 0;
}

function withRound(options, players, round = roundOf(options)) {
  return round ? { players, round } : { players };
}

export function pointsText(points) {
  return points === 1 ? t('1 ponto') : t('{total} pontos', { total: points });
}

export function withPoints(options, id, delta) {
  const players = scoreOf(options).map((player) => (player.id === id ? { ...player, points: clamp(player.points + delta, MIN_POINTS, MAX_POINTS) } : player));
  return withRound(options, normalizePlayers(players));
}

export function withUndo(options, { id, delta, round }) {
  return withPoints(options, id, round === roundOf(options) ? -delta : 0);
}

export function withName(options, id, name) {
  const players = scoreOf(options).map((player) => (player.id === id ? { ...player, name } : player));
  return withRound(options, normalizePlayers(players));
}

export function withPlayerAdded(options, id) {
  const players = scoreOf(options);
  if (players.length >= MAX_PLAYERS) return withRound(options, players);
  const names = new Set(players.map((player) => player.name));
  let index = players.length;
  while (names.has(defaultName(index))) index++;
  return withRound(options, normalizePlayers([...players, { id, name: defaultName(index), points: 0 }]));
}

export function withPlayerRemoved(options, id) {
  const players = scoreOf(options);
  if (players.length <= MIN_PLAYERS) return withRound(options, players);
  return withRound(options, players.filter((player) => player.id !== id));
}

export function withPointsReset(options) {
  const players = scoreOf(options).map((player) => ({ ...player, points: 0 }));
  return withRound(options, players, roundOf(options) + 1);
}

export function leaderOf(options) {
  const players = scoreOf(options);
  const top = Math.max(...players.map((player) => player.points));
  const leaders = players.filter((player) => player.points === top);
  return leaders.length === 1 ? players.indexOf(leaders[0]) : -1;
}

export function scoreFace(options) {
  const players = scoreOf(options);
  if (players.length === 2) {
    const [a, b] = players;
    return { value: `${a.points} x ${b.points}`, sub: `${shownName(a, 0)} x ${shownName(b, 1)}` };
  }
  const top = Math.max(...players.map((player) => player.points));
  const lead = leaderOf(options);
  if (lead === -1) return { value: t('Empate'), sub: pointsText(top) };
  return { value: shownName(players[lead], lead), sub: pointsText(top) };
}
