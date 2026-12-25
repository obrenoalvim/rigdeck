import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barsOf, detailText, elapsedText, hostOf, isWebAddress, nameOf, onLocalClock, sinceText, stateText, typedAddress, uptimeFace, checkInto } from '../public/widgets/uptime-core.js';

test('isWebAddress aceita só http e https, sem usuário e senha', () => {
  assert.equal(isWebAddress('https://exemplo.com'), true);
  assert.equal(isWebAddress('ftp://exemplo.com'), false);
  assert.equal(isWebAddress('https://u:s@exemplo.com'), false);
  assert.equal(isWebAddress('exemplo.com'), false);
});

test('typedAddress completa o https e não mexe em quem já tem', () => {
  assert.equal(typedAddress(' exemplo.com/x '), 'https://exemplo.com/x');
  assert.equal(typedAddress('http://exemplo.com'), 'http://exemplo.com');
  assert.equal(typedAddress('ftp://exemplo.com'), 'ftp://exemplo.com');
  assert.equal(typedAddress('  '), '');
});

test('tempo na situação não depende do relógio do celular', () => {
  const view = onLocalClock({ state: 'up', since: 1_000, now: 301_000 }, 9_000_000);
  assert.equal(sinceText(view.since, 9_000_000), 'há 5 min');
  assert.equal(onLocalClock(null, 0), null);
});

test('nameOf usa o nome curto e, sem ele, o domínio', () => {
  assert.equal(hostOf('https://exemplo.com:8080/x'), 'exemplo.com:8080');
  assert.equal(nameOf({ address: 'https://exemplo.com/x', name: 'Loja' }), 'Loja');
  assert.equal(nameOf({ address: 'https://exemplo.com/x' }), 'exemplo.com');
});

test('estado e detalhe saem em palavras e número', () => {
  assert.equal(stateText('up'), 'No ar');
  assert.equal(stateText('error'), 'Com erro');
  assert.equal(stateText('down'), 'Fora do ar');
  assert.equal(detailText({ state: 'up', ms: 120 }), '120 ms');
  assert.equal(detailText({ state: 'error', code: 503 }), 'Erro 503');
  assert.equal(detailText({ state: 'down', reason: 'demorou demais' }), 'demorou demais');
});

test('elapsedText escolhe segundos, minutos, horas e dias', () => {
  assert.equal(elapsedText(45_000), '45 s');
  assert.equal(elapsedText(3 * 60_000), '3 min');
  assert.equal(elapsedText(2 * 3_600_000), '2 h');
  assert.equal(elapsedText(3 * 86_400_000), '3 d');
  assert.equal(sinceText(1_000, 301_000), 'há 5 min');
});

test('barsOf deixa a altura pelo tempo no ar e cheia quando falha', () => {
  const bars = barsOf([
    { state: 'up', ms: 0 },
    { state: 'up', ms: 5000 },
    { state: 'error', code: 404 },
    { state: 'down', reason: 'sem resposta' },
  ]);
  assert.deepEqual(
    bars.map((b) => [b.state, b.height]),
    [
      ['up', 30],
      ['up', 100],
      ['error', 100],
      ['down', 100],
    ]
  );
  assert.equal(bars[2].label, 'Com erro, Erro 404');
  assert.deepEqual(
    bars.map((b) => b.mark),
    ['', '', '!', '×']
  );
});

test('uptimeFace mostra "..." sem consulta e o estado com o tempo quando há', () => {
  assert.deepEqual(uptimeFace(null, 'Loja', 0), { state: '', value: '...', name: 'Loja', detail: '' });
  const view = { state: 'up', ms: 80, code: 200, reason: null, at: 0, since: 0, history: [] };
  assert.deepEqual(uptimeFace(view, 'Loja', 3 * 60_000), { state: 'up', value: 'No ar', name: 'Loja', detail: '80 ms, há\u00a03\u00a0min' });
});

test('consulta manual não grava o endereço antigo na entrada criada pela troca de endereço', async () => {
  let atual = { view: null };
  const antiga = atual;
  const nova = { view: null };
  await checkInto(
    () => atual,
    async () => {
      atual = nova;
      return { state: 'up', since: 0, now: 0, history: [] };
    },
    () => 0
  );
  assert.equal(nova.view, null);
  assert.notEqual(antiga.view, null);
});
