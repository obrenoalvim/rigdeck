import test from 'node:test';
import assert from 'node:assert';
import { artFor, groupGames, STORE_ORDER } from '../src/lib/games.js';
import type { Program } from '../src/types.js';

test('artFor: steam, exe e uri', () => {
  assert.strictEqual(artFor('steam://rungameid/730'), 'https://cdn.cloudflare.steamstatic.com/steam/apps/730/header.jpg');
  assert.strictEqual(artFor('C:\\Games\\a.exe'), `/api/icon?path=${encodeURIComponent('C:\\Games\\a.exe')}`);
  assert.strictEqual(artFor('com.epicgames.launcher://apps/x'), null);
});

test('groupGames: lojas, App em Outros, ordem, vazias omitidas, so jogos', () => {
  const programs: Program[] = [
    { name: 'alpha', target: 'C:\\a.exe', source: 'GOG', category: 'game' },
    { name: 'Zelda', target: 'steam://rungameid/1', source: 'Steam', category: 'game' },
    { name: 'Beta', target: 'C:\\b.exe', source: 'App', category: 'game' },
    { name: 'Chrome', target: 'C:\\c.exe', source: 'App', category: 'app' },
    { name: 'bravo', target: 'steam://rungameid/2', source: 'Steam', category: 'game' },
  ];
  const stores = groupGames(programs);
  assert.deepStrictEqual(
    stores.map((s) => [s.id, s.games.map((g) => g.name)]),
    [
      ['Steam', ['bravo', 'Zelda']],
      ['GOG', ['alpha']],
      ['Outros', ['Beta']],
    ]
  );
  assert.ok(STORE_ORDER.indexOf('Steam') < STORE_ORDER.indexOf('GOG'));
});
