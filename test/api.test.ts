import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { api, bodyText, failureText } from '../public/api.js';

async function pedidoPreso(path: string, espera: number) {
  const original = globalThis.fetch;
  globalThis.fetch = ((_url: string, init: RequestInit) =>
    new Promise((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('abortado')));
    })) as typeof fetch;
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let erro = '';
    const pedido = api(path).catch((e: Error) => {
      erro = e.message;
    });
    mock.timers.tick(espera);
    await Promise.race([pedido, new Promise((r) => setImmediate(r))]);
    return erro;
  } finally {
    mock.timers.reset();
    globalThis.fetch = original;
  }
}

test('pedido sem resposta é cancelado com mensagem em português', async () => {
  assert.equal(await pedidoPreso('/stats', 30_000), 'O PC não respondeu a tempo.');
});

test('escolher pasta espera o diálogo do Windows', async () => {
  assert.equal(await pedidoPreso('/fs/pick-folder', 300_000), '');
  assert.equal(await pedidoPreso('/fs/pick-folder', 310_000), 'O PC não respondeu a tempo.');
});

test('pedidos demorados têm limite maior que o padrão', async () => {
  for (const path of ['/programs', '/programs/refresh', '/presets/a/kill', '/apps/1/close', '/import/all']) {
    assert.equal(await pedidoPreso(path, 60_000), '', path);
  }
});

test('erro do servidor vira texto legível, sem código', async () => {
  const texto = (body: string, status: number) => failureText(new Response(body, { status }));
  assert.equal(await texto('{"error":"endereço MAC inválido"}', 400), 'endereço MAC inválido');
  assert.equal(await texto('{"statusCode":500,"error":"Internal Server Error","message":"arquivo em uso"}', 500), 'arquivo em uso');
  assert.equal(await texto('{"error":"\\"A\\": passo inválido","errorKey":"\\"{nome}\\": {erro}","errorVars":{"nome":"A","erro":"passo inválido"}}', 400), '"A": passo inválido');
  assert.equal(await texto('<html>', 502), 'erro 502');
  assert.equal(await texto('{}', 404), 'erro 404');
});

test('bodyText preenche o molde com os valores e mantém o nome do botão como veio', () => {
  assert.equal(bodyText({ errorKey: 'Apagar o perfil {nome}', errorVars: { nome: 'Tempo' } }), 'Apagar o perfil Tempo');
  assert.equal(bodyText({ errorKey: 'no máximo {total} botões por importação', errorVars: { total: 500 } }), 'no máximo 500 botões por importação');
  assert.equal(bodyText({ error: 'botão não encontrado' }), 'botão não encontrado');
  assert.equal(bodyText({}), '');
});
