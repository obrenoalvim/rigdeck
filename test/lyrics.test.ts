import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTitle, createLyrics, LyricsUnavailable } from '../src/lib/lyrics.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function fakeFetch(routes: Array<(url: URL) => Response | null>) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const parsed = new URL(url);
    for (const route of routes) {
      const res = route(parsed);
      if (res) return res;
    }
    return json({}, 404);
  };
  return { fetcher, calls };
}

test('cleanTitle tira ruído de vídeo, colchetes e feat, sem apagar o título inteiro', () => {
  assert.equal(cleanTitle('Trilha (Official Video)'), 'Trilha');
  assert.equal(cleanTitle('Outra [Lyrics]'), 'Outra');
  assert.equal(cleanTitle('Parceria feat. Fulano'), 'Parceria');
  assert.equal(cleanTitle('Sem nada'), 'Sem nada');
  assert.equal(cleanTitle('(Official Video)'), '(Official Video)');
});

test('acha a letra pelo /get com artista, música e duração', async () => {
  const { fetcher, calls } = fakeFetch([
    (url) => (url.pathname === '/api/get' ? json({ syncedLyrics: '[00:01.00]Oi', plainLyrics: 'Oi' }) : null),
  ]);
  const found = await createLyrics({ fetcher }).find('Canção', 'Banda', 200);
  assert.deepEqual(found, { synced: '[00:01.00]Oi', plain: 'Oi' });
  assert.equal(calls.length, 1);
  const url = new URL(calls[0]);
  assert.equal(url.searchParams.get('track_name'), 'Canção');
  assert.equal(url.searchParams.get('artist_name'), 'Banda');
  assert.equal(url.searchParams.get('duration'), '200');
});

test('sem achar no /get, pesquisa com o título limpo e pega a duração mais próxima que tem letra', async () => {
  const { fetcher, calls } = fakeFetch([
    (url) => (url.pathname === '/api/search' ? json([
      { duration: 100, plainLyrics: null, syncedLyrics: null },
      { duration: 300, plainLyrics: 'longe', syncedLyrics: null },
      { duration: 201, plainLyrics: 'perto', syncedLyrics: '[00:02.00]perto' },
    ]) : null),
  ]);
  const found = await createLyrics({ fetcher }).find('Canção (Official Video)', 'Banda', 200);
  assert.deepEqual(found, { synced: '[00:02.00]perto', plain: 'perto' });
  assert.equal(new URL(calls[1]).searchParams.get('track_name'), 'Canção');
});

test('letra de outra versão da música perde os tempos, que ficariam fora do ritmo', async () => {
  const { fetcher } = fakeFetch([
    (url) => (url.pathname === '/api/search' ? json([{ duration: 260, plainLyrics: 'Oi', syncedLyrics: '[00:02.00]Oi' }]) : null),
  ]);
  assert.deepEqual(await createLyrics({ fetcher }).find('Canção', 'Banda', 200), { synced: null, plain: 'Oi' });
});

test('título de vídeo com artista junto pesquisa pelo texto todo e só aceita a mesma duração', async () => {
  const busca = (duration: number) =>
    fakeFetch([(url) => (url.searchParams.get('q') === 'Banda Canção' ? json([{ duration, plainLyrics: 'Oi', syncedLyrics: null }]) : null)]).fetcher;
  assert.deepEqual(await createLyrics({ fetcher: busca(203) }).find('Banda - Canção (Official Video)', 'Canal', 200), { synced: null, plain: 'Oi' });
  assert.equal(await createLyrics({ fetcher: busca(400) }).find('Banda - Canção (Official Video)', 'Canal', 200), null);
});

test('música sem letra em lugar nenhum fica guardada como nada, sem nova consulta', async () => {
  const { fetcher, calls } = fakeFetch([]);
  const lyrics = createLyrics({ fetcher });
  assert.equal(await lyrics.find('Muda', 'Banda', 90), null);
  assert.equal(await lyrics.find('Muda', 'Banda', 90), null);
  assert.equal(calls.length, 2);
});

test('pedidos iguais ao mesmo tempo viram uma consulta só ao LRCLIB', async () => {
  const { fetcher, calls } = fakeFetch([(url) => (url.pathname === '/api/get' ? json({ plainLyrics: 'Oi' }) : null)]);
  const lyrics = createLyrics({ fetcher });
  const found = await Promise.all([lyrics.find('Canção', 'Banda', 200), lyrics.find('Canção', 'Banda', 200)]);
  assert.deepEqual(found, [
    { synced: null, plain: 'Oi' },
    { synced: null, plain: 'Oi' },
  ]);
  assert.equal(calls.length, 1);
});

test('falha de rede não fica guardada e a próxima consulta tenta de novo', async () => {
  let online = false;
  const fetcher = async () => {
    if (!online) throw new Error('sem internet');
    return json({ plainLyrics: 'Oi' });
  };
  const lyrics = createLyrics({ fetcher });
  await assert.rejects(lyrics.find('Canção', 'Banda', 200), LyricsUnavailable);
  online = true;
  assert.deepEqual(await lyrics.find('Canção', 'Banda', 200), { synced: null, plain: 'Oi' });
});

test('resposta grande demais ou erro do LRCLIB viram falha de rede', async () => {
  const grande = createLyrics({ fetcher: async () => new Response('x'.repeat(500 * 1024 + 1), { status: 200 }) });
  await assert.rejects(grande.find('Canção', 'Banda', 200), LyricsUnavailable);
  const fora = createLyrics({ fetcher: async () => json({}, 503) });
  await assert.rejects(fora.find('Canção', 'Banda', 200), LyricsUnavailable);
});

test('o cache guarda até 100 músicas e esquece a mais antiga depois disso', async () => {
  const { fetcher, calls } = fakeFetch([]);
  const lyrics = createLyrics({ fetcher });
  await lyrics.find('primeira', 'Banda', 1);
  for (let i = 0; i < 100; i++) await lyrics.find(`música ${i}`, 'Banda', 1);
  const antes = calls.length;
  await lyrics.find('música 99', 'Banda', 1);
  assert.equal(calls.length, antes);
  await lyrics.find('primeira', 'Banda', 1);
  assert.equal(calls.length, antes + 2);
});
