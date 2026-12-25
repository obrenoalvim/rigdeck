import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedNameOf, headlineIndex, headlineOf, manualReady, onLocalClock, ROTATE_MS, statusText } from '../public/widgets/feed-core.js';

const SEG = 1000;

test('headlineIndex gira entre os 5 primeiros a cada 10 segundos e fica no primeiro com movimento reduzido', () => {
  assert.equal(headlineIndex(8, 0, false), 0);
  assert.equal(headlineIndex(8, ROTATE_MS, false), 1);
  assert.equal(headlineIndex(8, 4 * ROTATE_MS, false), 4);
  assert.equal(headlineIndex(8, 5 * ROTATE_MS, false), 0);
  assert.equal(headlineIndex(3, 2 * ROTATE_MS, false), 2);
  assert.equal(headlineIndex(8, 3 * ROTATE_MS, true), 0);
  assert.equal(headlineIndex(1, 9 * ROTATE_MS, false), 0);
  assert.equal(headlineIndex(0, 0, false), 0);
});

test('onLocalClock desloca as datas pelo relógio do aparelho, sem mudar o original', () => {
  const view = { title: 'Canal', items: [{ key: 'a', title: 'A', link: null, date: 1_000 }, { key: 'b', title: 'B', link: null, date: null }], goodAt: 500, error: null, errorAt: null, now: 2_000 };
  const local = onLocalClock(view, 5_000);
  assert.equal(local.goodAt, 3_500);
  assert.equal(local.errorAt, null);
  assert.equal(local.items[0].date, 4_000);
  assert.equal(local.items[1].date, null);
  assert.equal(view.items[0].date, 1_000);
  assert.equal(onLocalClock(null, 0), null);
});

test('headlineOf devolve o título do giro e há quanto tempo, ou nada sem notícias', () => {
  const items = [
    { key: 'a', title: 'Primeira', link: null, date: 0 },
    { key: 'b', title: 'Segunda', link: null, date: null },
  ];
  const view = { title: null, items, goodAt: 0, error: null, errorAt: null, now: 0 };
  assert.deepEqual(headlineOf(view, 3 * 60 * 1000, false), { title: 'Primeira', ago: 'há 3 min' });
  assert.deepEqual(headlineOf(view, ROTATE_MS, false), { title: 'Segunda', ago: '' });
  assert.deepEqual(headlineOf(view, ROTATE_MS, true), { title: 'Primeira', ago: 'há 10 s' });
  assert.equal(headlineOf({ ...view, items: [] }, 0, false), null);
  assert.equal(headlineOf(null, 0, false), null);
});

test('statusText diz a situação e, na falha, desde quando são as notícias', () => {
  assert.equal(statusText(null, 0), '');
  assert.equal(statusText({ title: null, items: [], goodAt: null, error: null, errorAt: null, now: 0 }, 0), '');
  assert.equal(statusText({ title: null, items: [], goodAt: 0, error: null, errorAt: null, now: 0 }, 2 * 60 * SEG), 'Atualizado há 2 min');
  const falha = { title: null, items: [], goodAt: 0, error: 'sem resposta', errorAt: 0, now: 0 };
  assert.equal(statusText(falha, 2 * 60 * 60 * SEG), 'Não deu para atualizar (sem resposta). Mostrando as notícias buscadas há 2 h.');
  assert.equal(statusText({ ...falha, goodAt: null }, 0), 'Não deu para atualizar (sem resposta). Ainda não há notícias salvas.');
});

test('feedNameOf usa o nome curto, depois o título do canal e por último o domínio', () => {
  assert.equal(feedNameOf({ name: 'Loja' }, 'Canal', 'https://exemplo.com/feed'), 'Loja');
  assert.equal(feedNameOf({}, 'Canal', 'https://exemplo.com/feed'), 'Canal');
  assert.equal(feedNameOf({}, null, 'https://exemplo.com/feed'), 'exemplo.com');
});

test('manualReady libera o botão de atualizar só depois de 30 segundos', () => {
  assert.equal(manualReady(null, 0), true);
  assert.equal(manualReady(0, 29_999), false);
  assert.equal(manualReady(0, 30_000), true);
});
