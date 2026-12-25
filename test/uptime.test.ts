import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createUptime, probe, uptimeError, validAddress, type Fetcher } from '../src/lib/uptime.js';
import { POLL_MS } from '../public/widgets/uptime-core.js';

const ENDERECO = 'https://exemplo.com/';

function respostas(...lista: Array<Response | Error>) {
  const chamadas: string[] = [];
  const fetcher: Fetcher = async (url) => {
    chamadas.push(url);
    const next = lista.length > 1 ? lista.shift()! : lista[0];
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetcher, chamadas };
}

const status = (code: number, headers: Record<string, string> = {}) => new Response(null, { status: code, headers });

function relogio() {
  let t = 0;
  return { now: () => t, avanca: (ms: number) => (t += ms) };
}

test('validAddress aceita só http e https, sem usuário e senha', () => {
  assert.equal(validAddress('https://exemplo.com/pagina?x=1'), true);
  assert.equal(validAddress('http://192.168.0.10:8080'), true);
  for (const ruim of ['ftp://exemplo.com', 'javascript:alert(1)', 'https://', 'https://usuario:senha@exemplo.com', 'https://u@exemplo.com', 'exemplo.com', 'a'.repeat(2001), 42, undefined]) {
    assert.equal(validAddress(ruim), false, String(ruim));
  }
});

test('uptimeError valida o endereço e o nome só nos botões de site no ar', () => {
  assert.equal(uptimeError({ type: 'clock', options: {} }), null);
  assert.equal(uptimeError({ type: 'uptime', options: { address: ENDERECO } }), null);
  assert.equal(uptimeError({ type: 'uptime', options: { address: ENDERECO, name: 'Loja' } }), null);
  assert.ok(uptimeError({ type: 'uptime', options: {} }));
  assert.ok(uptimeError({ type: 'uptime', options: { address: 'ftp://exemplo.com' } }));
  assert.ok(uptimeError({ type: 'uptime', options: { address: ENDERECO, name: 'x'.repeat(31) } }));
});

test('resposta 2xx e 3xx é no ar, e 4xx ou 5xx é com erro com o número', async () => {
  const sucesso = await probe(ENDERECO, respostas(status(200)).fetcher, () => 0);
  assert.equal(sucesso.state, 'up');
  assert.equal(sucesso.code, 200);
  assert.equal((await probe(ENDERECO, respostas(status(302)).fetcher, () => 0)).state, 'up');
  const erro = await probe(ENDERECO, respostas(status(503)).fetcher, () => 0);
  assert.deepEqual([erro.state, erro.code], ['error', 503]);
});

test('motivo da falha sem resposta sai em palavras', async () => {
  const falha = (code?: string) => {
    const err = new TypeError('fetch failed');
    if (code) Object.assign(err, { cause: { code } });
    return respostas(err).fetcher;
  };
  assert.equal((await probe(ENDERECO, falha('ENOTFOUND'), () => 0)).reason, 'endereço não existe');
  assert.equal((await probe(ENDERECO, falha('ERR_TLS_CERT_ALTNAME_INVALID'), () => 0)).reason, 'certificado inválido');
  assert.equal((await probe(ENDERECO, falha('ECONNREFUSED'), () => 0)).reason, 'sem resposta');
});

test('sem resposta no prazo de 8 segundos vira demorou demais', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const preso = (_url: string, signal: AbortSignal) =>
    new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(new Error('abortado'))));
  const pendente = probe(ENDERECO, preso, () => 0);
  mock.timers.tick(7999);
  mock.timers.tick(1);
  const result = await pendente;
  assert.deepEqual([result.state, result.reason], ['down', 'demorou demais']);
});

test('redirecionamento é seguido, mas no máximo 5', async () => {
  const seguiu = respostas(status(301, { location: '/final' }), status(200));
  const result = await probe(ENDERECO, seguiu.fetcher, () => 0);
  assert.equal(result.state, 'up');
  assert.deepEqual(seguiu.chamadas, [ENDERECO, 'https://exemplo.com/final']);

  const eterno = respostas(status(302, { location: '/de-novo' }));
  const demais = await probe(ENDERECO, eterno.fetcher, () => 0);
  assert.equal(demais.reason, 'redirecionamentos demais');
  assert.equal(eterno.chamadas.length, 6);
});

test('junta consultas iguais feitas ao mesmo tempo numa só', async () => {
  const { now } = relogio();
  const { fetcher, chamadas } = respostas(status(200));
  const uptime = createUptime({ fetcher, now, wait: async () => {} });
  await Promise.all([uptime.check(ENDERECO), uptime.check(ENDERECO), uptime.check(ENDERECO)]);
  assert.equal(chamadas.length, 1);
});

test('consulta automática espera 60 segundos e a manual, 5', async () => {
  const reloginho = relogio();
  const { fetcher, chamadas } = respostas(status(200));
  const uptime = createUptime({ fetcher, now: reloginho.now, wait: async () => {} });
  await uptime.check(ENDERECO);
  reloginho.avanca(59_000);
  await uptime.check(ENDERECO);
  assert.equal(chamadas.length, 1);
  reloginho.avanca(1_000);
  await uptime.check(ENDERECO);
  assert.equal(chamadas.length, 2);

  const manual = relogio();
  const outro = respostas(status(200));
  const loja = createUptime({ fetcher: outro.fetcher, now: manual.now, wait: async () => {} });
  await loja.check('https://loja.example/', true);
  manual.avanca(4_000);
  await loja.check('https://loja.example/', true);
  assert.equal(outro.chamadas.length, 1);
  manual.avanca(1_000);
  await loja.check('https://loja.example/', true);
  assert.equal(outro.chamadas.length, 2);
});

test('com o ritmo de pergunta do painel, a consulta real sai perto de cada 60 segundos', async () => {
  const reloginho = relogio();
  const inicios: number[] = [];
  const fetcher: Fetcher = async () => {
    inicios.push(reloginho.now());
    reloginho.avanca(3_000);
    return status(200);
  };
  const uptime = createUptime({ fetcher, now: reloginho.now, wait: async () => {} });
  while (reloginho.now() < 600_000) {
    await uptime.check(ENDERECO);
    reloginho.avanca(POLL_MS);
  }
  const intervalos = inicios.slice(1).map((t, i) => t - inicios[i]);
  assert.ok(intervalos.length >= 7);
  assert.ok(intervalos.every((ms) => ms >= 60_000 && ms <= 60_000 + POLL_MS + 3_000), String(intervalos));
});

test('falha sem resposta é repetida uma vez depois de 3 segundos', async () => {
  const esperas: number[] = [];
  const { fetcher, chamadas } = respostas(new TypeError('x'), status(200));
  const uptime = createUptime({ fetcher, now: () => 0, wait: async (ms) => void esperas.push(ms) });
  await uptime.check(ENDERECO);
  assert.deepEqual(esperas, [3000]);
  assert.equal(chamadas.length, 2);
  assert.equal(uptime.view(ENDERECO)?.state, 'up');
});

test('erro com número de resposta não é repetido', async () => {
  const { fetcher, chamadas } = respostas(status(500));
  const uptime = createUptime({ fetcher, now: () => 0, wait: async () => {} });
  await uptime.check(ENDERECO);
  assert.equal(chamadas.length, 1);
  assert.equal(uptime.view(ENDERECO)?.state, 'error');
});

test('guarda quando o estado mudou e só as últimas 20 consultas', async () => {
  const reloginho = relogio();
  const respostasLista = [status(200), ...Array.from({ length: 19 }, () => status(200)), new TypeError('x'), new TypeError('x')];
  const { fetcher } = respostas(...respostasLista);
  const uptime = createUptime({ fetcher, now: reloginho.now, wait: async () => {} });
  await uptime.check(ENDERECO);
  assert.equal(uptime.view(ENDERECO)?.since, 0);
  for (let i = 0; i < 20; i++) {
    reloginho.avanca(60_000);
    await uptime.check(ENDERECO);
  }
  const view = uptime.view(ENDERECO);
  assert.equal(view?.history.length, 20);
  assert.equal(view?.state, 'down');
  assert.equal(view?.since, 20 * 60_000);
});

test('sem consulta ainda não há visão do site', () => {
  assert.equal(createUptime({ now: () => 0 }).view(ENDERECO), null);
});
