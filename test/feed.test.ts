import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFeed, decodeEntities, decodeFeed, feedError, FEED_BYTES_MAX, FEED_ITEMS, FEED_TITLE_MAX, parseFeed, type Fetcher } from '../src/lib/feed.js';

const BASE = 'https://exemplo.com/feed.xml';
const MINUTO = 60_000;

const rss = (itens: string, canal = '<title>Canal</title>') => `<?xml version="1.0"?><rss version="2.0"><channel>${canal}${itens}</channel></rss>`;

test('RSS 2.0 traz título do canal, link, data e CDATA', () => {
  const xml = rss(
    '<item><title><![CDATA[Chuva forte hoje]]></title><link>https://exemplo.com/chuva</link><pubDate>Tue, 02 Jan 2024 10:00:00 GMT</pubDate></item>'
  );
  const data = parseFeed(xml, BASE);
  assert.ok(data);
  assert.equal(data.title, 'Canal');
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].title, 'Chuva forte hoje');
  assert.equal(data.items[0].link, 'https://exemplo.com/chuva');
  assert.equal(data.items[0].date, Date.UTC(2024, 0, 2, 10));
});

test('RSS 1.0 (RDF) lê os itens e a data em dc:date', () => {
  const xml = `<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">
    <channel><title>Canal RDF</title></channel>
    <item rdf:about="https://exemplo.com/a"><title>Item RDF</title><link>https://exemplo.com/a</link><dc:date>2024-05-01T08:00:00-03:00</dc:date></item>
  </rdf:RDF>`;
  const data = parseFeed(xml, BASE);
  assert.ok(data);
  assert.equal(data.title, 'Canal RDF');
  assert.equal(data.items[0].title, 'Item RDF');
  assert.equal(data.items[0].date, Date.UTC(2024, 4, 1, 11));
});

test('Atom usa entry, ignora link rel=self e pega o link alternate pelo href', () => {
  const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title>
    <link rel="self" href="https://exemplo.com/feed.xml"/>
    <entry><title>Post</title><link rel="alternate" href="/post-1"/><updated>2024-03-01T10:00:00Z</updated></entry>
    <entry><title>Sem data</title><link href="https://exemplo.com/post-2"/></entry>
  </feed>`;
  const data = parseFeed(xml, BASE);
  assert.ok(data);
  assert.equal(data.title, 'Blog');
  assert.deepEqual(data.items.map((i) => i.link), ['https://exemplo.com/post-1', 'https://exemplo.com/post-2']);
  assert.equal(data.items[0].date, Date.UTC(2024, 2, 1, 10));
  assert.equal(data.items[1].date, null);
});

test('página HTML ou XML qualquer não é feed', () => {
  assert.equal(parseFeed('<html><body>Oi</body></html>', BASE), null);
  assert.equal(parseFeed('<?xml version="1.0"?><catalogo><produto>x</produto></catalogo>', BASE), null);
});

test('entidades nomeadas e numéricas são decodificadas, e número inválido fica como está sem derrubar a leitura', () => {
  assert.equal(decodeEntities('Caf&eacute; &amp; &#233; &#xE9; &#x1F600;'), 'Café & é é 😀');
  assert.equal(decodeEntities('&#xZZ; &#55296; &#0; &#99999999999; &naoexiste;'), '&#xZZ; &#55296; &#0; &#99999999999; &naoexiste;');
  assert.equal(decodeEntities('&amp;lt;'), '&lt;');
  const data = parseFeed(rss('<item><title>Caf&eacute; &#55296; ok</title><link>https://exemplo.com/c</link></item>'), BASE);
  assert.equal(data?.items[0].title, 'Café &#55296; ok');
});

test('marcas HTML saem do título, inclusive as que vieram escritas como entidade', () => {
  const data = parseFeed(
    rss(
      '<item><title>&lt;b&gt;Negrito&lt;/b&gt; e <i>itálico</i></title><link>https://exemplo.com/h</link></item>' +
        '<item><title>  Espaços   &#160;  demais </title><link>https://exemplo.com/s</link></item>'
    ),
    BASE
  );
  assert.deepEqual(data?.items.map((i) => i.title), ['Negrito e itálico', 'Espaços demais']);
});

test('sinais de menor e maior que não formam marca continuam no título', () => {
  const data = parseFeed(
    rss(
      '<item><title>Alta de &lt;5% e &gt;3%</title><link>https://exemplo.com/1</link></item>' +
        '<item><title><![CDATA[Queda <2 e >1]]></title><link>https://exemplo.com/2</link></item>'
    ),
    BASE
  );
  assert.deepEqual(data?.items.map((i) => i.title), ['Alta de <5% e >3%', 'Queda <2 e >1']);
});

test('link vazio conta como sem link e não junta notícias diferentes', () => {
  const data = parseFeed(
    rss('<item><title>Um</title><link></link></item><item><title>Dois</title><link>   </link></item><item><title>Três</title><link href="  "/></item>'),
    BASE
  );
  assert.deepEqual(data?.items.map((i) => [i.title, i.link]), [['Um', null], ['Dois', null], ['Três', null]]);
});

test('codificação vem do cabeçalho, do XML ou cai para UTF-8', () => {
  const texto = '<rss><channel><title>Notícias</title></channel></rss>';
  assert.equal(decodeFeed(Buffer.from(texto, 'latin1'), 'application/rss+xml; charset=ISO-8859-1').includes('Notícias'), true);
  const comDeclaracao = `<?xml version="1.0" encoding="ISO-8859-1"?>${texto}`;
  assert.equal(decodeFeed(Buffer.from(comDeclaracao, 'latin1'), null).includes('Notícias'), true);
  assert.equal(decodeFeed(Buffer.from(texto, 'utf8'), null).includes('Notícias'), true);
  assert.equal(decodeFeed(Buffer.from(texto, 'utf8'), 'text/xml; charset=nao-existe').includes('Notícias'), true);
});

test('limita a 30 itens e o título a 200 caracteres', () => {
  const itens = Array.from({ length: 40 }, (_, i) => `<item><title>Nota ${i}</title><link>https://exemplo.com/${i}</link></item>`).join('');
  const data = parseFeed(rss(itens), BASE);
  assert.equal(data?.items.length, FEED_ITEMS);
  assert.equal(FEED_ITEMS, 30);
  const longo = parseFeed(rss(`<item><title>${'á'.repeat(250)}</title><link>https://exemplo.com/l</link></item>`), BASE);
  assert.equal([...(longo?.items[0].title ?? '')].length, FEED_TITLE_MAX);
});

test('repetidos saem, e itens com link ou título iguais contam uma vez', () => {
  const data = parseFeed(
    rss(
      '<item><title>Um</title><link>https://exemplo.com/x</link></item>' +
        '<item><title>Outro título, mesmo link</title><link>https://exemplo.com/x</link></item>' +
        '<item><title>Sem link</title></item>' +
        '<item><title>Sem link</title></item>'
    ),
    BASE
  );
  assert.deepEqual(data?.items.map((i) => i.title), ['Um', 'Sem link']);
});

test('ordena pelo mais novo quando há data, e sem data segue a ordem do arquivo', () => {
  const comData = parseFeed(
    rss(
      '<item><title>Antiga</title><link>https://exemplo.com/1</link><pubDate>Mon, 01 Jan 2024 10:00:00 GMT</pubDate></item>' +
        '<item><title>Sem data</title><link>https://exemplo.com/2</link></item>' +
        '<item><title>Nova</title><link>https://exemplo.com/3</link><pubDate>Tue, 02 Jan 2024 10:00:00 GMT</pubDate></item>'
    ),
    BASE
  );
  assert.deepEqual(comData?.items.map((i) => i.title), ['Nova', 'Antiga', 'Sem data']);
  const semData = parseFeed(
    rss('<item><title>C</title><link>https://exemplo.com/c</link></item><item><title>A</title><link>https://exemplo.com/a</link></item>'),
    BASE
  );
  assert.deepEqual(semData?.items.map((i) => i.title), ['C', 'A']);
});

test('link que não é http ou https não vai para o painel', () => {
  const data = parseFeed(rss('<item><title>Ruim</title><link>javascript:alert(1)</link></item>'), BASE);
  assert.equal(data?.items[0].link, null);
});

test('feedError aceita só endereço http ou https e nome de até 30 caracteres', () => {
  assert.equal(feedError({ type: 'clock', options: {} }), null);
  assert.equal(feedError({ type: 'feed', options: { address: 'https://exemplo.com/feed.xml', name: 'Loja' } }), null);
  assert.ok(feedError({ type: 'feed', options: {} }));
  assert.ok(feedError({ type: 'feed', options: { address: 'ftp://exemplo.com/feed' } }));
  assert.ok(feedError({ type: 'feed', options: { address: 'https://u:s@exemplo.com/feed' } }));
  assert.ok(feedError({ type: 'feed', options: { address: BASE, name: 'x'.repeat(31) } }));
});

function feedFalso(xml: string | null, status = 200, headers: Record<string, string> = { 'content-type': 'application/rss+xml' }) {
  const chamadas: string[] = [];
  const estado = { xml, status };
  const fetcher: Fetcher = async (url) => {
    chamadas.push(url);
    return new Response(estado.xml, { status: estado.status, headers });
  };
  return { fetcher, chamadas, estado };
}

const RSS_UNICO = rss('<item><title>Primeira</title><link>https://exemplo.com/1</link></item>');

test('buscas iguais ao mesmo tempo viram uma só', async () => {
  const { fetcher, chamadas } = feedFalso(RSS_UNICO);
  const feed = createFeed({ fetcher, now: () => 0 });
  await Promise.all([feed.check(BASE), feed.check(BASE), feed.check(BASE)]);
  assert.equal(chamadas.length, 1);
  assert.equal(feed.view(BASE).items[0].title, 'Primeira');
});

test('busca automática só a cada 10 minutos, e o botão de atualizar só a cada 30 segundos', async () => {
  let t = 0;
  const { fetcher, chamadas } = feedFalso(RSS_UNICO);
  const feed = createFeed({ fetcher, now: () => t });
  await feed.check(BASE);
  t = 10_000;
  await feed.check(BASE, true);
  assert.equal(chamadas.length, 1);
  t = 31_000;
  await feed.check(BASE, true);
  assert.equal(chamadas.length, 2);
  t = 5 * MINUTO;
  await feed.check(BASE);
  assert.equal(chamadas.length, 2);
  t = 31_000 + 10 * MINUTO;
  await feed.check(BASE);
  assert.equal(chamadas.length, 3);
});

test('falha mantém as últimas notícias boas e diz desde quando', async () => {
  let t = 0;
  const falso = feedFalso(RSS_UNICO);
  const feed = createFeed({ fetcher: falso.fetcher, now: () => t });
  await feed.check(BASE);
  falso.estado.status = 503;
  t = 10 * MINUTO;
  await feed.check(BASE);
  const view = feed.view(BASE);
  assert.equal(view.error, 'o site respondeu com erro 503');
  assert.equal(view.errorAt, 10 * MINUTO);
  assert.equal(view.goodAt, 0);
  assert.deepEqual(view.items.map((i) => i.title), ['Primeira']);
});

test('página que não é feed vira erro em palavras e não troca as notícias', async () => {
  const { fetcher } = feedFalso('<html><body>Oi</body></html>');
  const feed = createFeed({ fetcher, now: () => 0 });
  await feed.check(BASE);
  const view = feed.view(BASE);
  assert.equal(view.error, 'Esse endereço não é um feed RSS');
  assert.deepEqual(view.items, []);
  assert.equal(view.goodAt, null);
});

test('redirecionamentos demais param a busca', async () => {
  const chamadas: string[] = [];
  const fetcher: Fetcher = async (url) => {
    chamadas.push(url);
    return new Response(null, { status: 302, headers: { location: `https://exemplo.com/salto-${chamadas.length}` } });
  };
  const feed = createFeed({ fetcher, now: () => 0 });
  await feed.check(BASE);
  assert.equal(chamadas.length, 6);
  assert.equal(feed.view(BASE).error, 'redirecionamentos demais');
});

test('para de baixar ao passar de 2 MB', async () => {
  let puxadas = 0;
  const corpo = new ReadableStream({
    pull(controller) {
      puxadas++;
      controller.enqueue(new Uint8Array(1024 * 1024));
    },
  });
  const fetcher: Fetcher = async () => new Response(corpo, { status: 200 });
  const feed = createFeed({ fetcher, now: () => 0 });
  await feed.check(BASE);
  assert.equal(FEED_BYTES_MAX, 2 * 1024 * 1024);
  assert.equal(feed.view(BASE).error, 'feed passa de 2 MB');
  assert.ok(puxadas <= 5, String(puxadas));
});

test('link de Atom com &amp; no href vira & no endereço da notícia', () => {
  const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Canal</title><entry><title>Nota</title><link rel="alternate" href="https://exemplo.com/nota?a=1&amp;b=2"/></entry></feed>`;
  const data = parseFeed(xml, BASE);
  assert.equal(data?.items[0].link, 'https://exemplo.com/nota?a=1&b=2');
});

test('abrir no PC só aceita a notícia de índice e chave certos', async () => {
  const { fetcher } = feedFalso(RSS_UNICO);
  const feed = createFeed({ fetcher, now: () => 0 });
  await feed.check(BASE);
  const [item] = feed.view(BASE).items;
  assert.equal(feed.linkOf(BASE, 0, item.key), 'https://exemplo.com/1');
  assert.equal(feed.linkOf(BASE, 0, 'chave-errada'), null);
  assert.equal(feed.linkOf(BASE, 3, item.key), null);
  assert.equal(feed.linkOf('https://outro.exemplo/feed', 0, item.key), null);
});

test('feed quebrado de 2 MB não segura o servidor', () => {
  const started = Date.now();
  for (const piece of ['<item>', '<item><title>', '<title', '<link', '<![CDATA[']) {
    parseFeed(`<rss>${piece.repeat(Math.floor(2_000_000 / piece.length))}`, 'https://exemplo.com/');
    parseFeed(`<rss><item><title>x</title>${piece.repeat(Math.floor(2_000_000 / piece.length))}</item>`, 'https://exemplo.com/');
  }
  assert.ok(Date.now() - started < 5_000);
});
