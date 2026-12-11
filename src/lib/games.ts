import type { Program } from '../types.js';

export interface GameEntry {
  name: string;
  target: string;
  art: string | null;
}

export interface GameStore {
  id: string;
  games: GameEntry[];
}

export const STORE_ORDER = ['Steam', 'Epic', 'GOG', 'EA', 'Ubisoft', 'Battle.net', 'Outros'];

export function artFor(target: string): string | null {
  const steam = /^steam:\/\/rungameid\/(\d+)$/.exec(target);
  if (steam) return `https://cdn.cloudflare.steamstatic.com/steam/apps/${steam[1]}/header.jpg`;
  if (/^[A-Za-z]:[\\/]/.test(target)) return `/api/icon?path=${encodeURIComponent(target)}`;
  return null;
}

export function groupGames(programs: Program[]): GameStore[] {
  const buckets = new Map<string, GameEntry[]>();
  for (const p of programs) {
    if (p.category !== 'game') continue;
    const id = p.source === 'App' ? 'Outros' : p.source;
    const games = buckets.get(id) ?? [];
    games.push({ name: p.name, target: p.target, art: artFor(p.target) });
    buckets.set(id, games);
  }
  return STORE_ORDER.flatMap((id) => {
    const games = buckets.get(id);
    if (!games) return [];
    games.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
    return [{ id, games }];
  });
}
