import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { runWebhook, webhookDomain, webhookError } from '../src/lib/webhook.js';
import type { PresetStep } from '../src/types.js';

type Responder = (req: http.IncomingMessage, res: http.ServerResponse) => void;

interface Recebido {
  metodo?: string;
  caminho?: string;
  tipo?: string;
  corpo: string;
  autorizacao?: string;
}

const responde = (status: number, headers: Record<string, string> = {}): Responder => (_req, res) => {
  res.writeHead(status, headers);
  res.end('ok');
};

async function servidor(responder: Responder) {
  const recebidos: Recebido[] = [];
  const server = http.createServer((req, res) => {
    let corpo = '';
    req.setEncoding('utf8');
    req.on('data', (parte: string) => (corpo += parte));
    req.on('end', () => {
      recebidos.push({ metodo: req.method, caminho: req.url, tipo: req.headers['content-type'], corpo, autorizacao: req.headers.authorization });
      responder(req, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    recebidos,
    fechar: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function passo(extra: Partial<PresetStep>): PresetStep {
  return { type: 'http', url: 'http://127.0.0.1/', method: 'GET', ...extra };
}

test('GET chega ao servidor e 2xx é sucesso', async () => {
  const s = await servidor(responde(200));
  try {
    assert.deepEqual(await runWebhook(passo({ url: `${s.base}/ligar` })), { ok: true });
    assert.equal(s.recebidos[0].metodo, 'GET');
    assert.equal(s.recebidos[0].caminho, '/ligar');
  } finally {
    await s.fechar();
  }
});

test('POST com JSON vai como application/json, e texto comum como text/plain', async () => {
  const s = await servidor(responde(201));
  try {
    assert.equal((await runWebhook(passo({ url: s.base, method: 'POST', body: '{"luz":"on"}' }))).ok, true);
    assert.equal((await runWebhook(passo({ url: s.base, method: 'POST', body: 'ligar a luz' }))).ok, true);
    assert.equal(s.recebidos[0].tipo, 'application/json');
    assert.equal(s.recebidos[0].corpo, '{"luz":"on"}');
    assert.match(s.recebidos[1].tipo ?? '', /^text\/plain/);
    assert.equal(s.recebidos[1].corpo, 'ligar a luz');
  } finally {
    await s.fechar();
  }
});

test('cabeçalho de token vai no pedido', async () => {
  const s = await servidor(responde(200));
  try {
    await runWebhook(passo({ url: s.base, headerName: 'Authorization', headerValue: 'Bearer abc' }));
    assert.equal(s.recebidos[0].autorizacao, 'Bearer abc');
  } finally {
    await s.fechar();
  }
});

test('Content-Type escolhido pela pessoa vale no lugar do automático', async () => {
  const s = await servidor(responde(200));
  try {
    await runWebhook(passo({ url: s.base, method: 'POST', body: '{}', headerName: 'Content-Type', headerValue: 'application/vnd.teste+json' }));
    assert.equal(s.recebidos[0].tipo, 'application/vnd.teste+json');
  } finally {
    await s.fechar();
  }
});

test('resposta fora do 2xx diz o número', async () => {
  const s = await servidor(responde(404));
  try {
    assert.deepEqual(await runWebhook(passo({ url: s.base })), {
      ok: false,
      error: 'respondeu com código 404',
      errorKey: 'respondeu com código {codigo}',
      errorVars: { codigo: 404 },
    });
  } finally {
    await s.fechar();
  }
});

test('pedido que não responde no limite de tempo é cancelado', async () => {
  const s = await servidor(() => {});
  try {
    assert.deepEqual(await runWebhook(passo({ url: s.base }), 50), { ok: false, error: 'demorou demais', errorKey: 'demorou demais', errorVars: {} });
  } finally {
    await s.fechar();
  }
});

test('redirecionamento é seguido e a resposta final conta', async () => {
  const s = await servidor((req, res) => {
    if (req.url === '/antigo') return responde(302, { location: '/novo' })(req, res);
    return responde(200)(req, res);
  });
  try {
    assert.deepEqual(await runWebhook(passo({ url: `${s.base}/antigo` })), { ok: true });
    assert.equal(s.recebidos[1].caminho, '/novo');
  } finally {
    await s.fechar();
  }
});

test('token não segue para outro endereço no redirecionamento', async () => {
  const destino = await servidor(responde(200));
  const origem = await servidor(responde(302, { location: `${destino.base}/aqui` }));
  try {
    await runWebhook(passo({ url: origem.base, headerName: 'Authorization', headerValue: 'Bearer segredo' }));
    assert.equal(origem.recebidos[0].autorizacao, 'Bearer segredo');
    assert.equal(destino.recebidos[0].autorizacao, undefined);
  } finally {
    await origem.fechar();
    await destino.fechar();
  }
});

test('mais de 3 redirecionamentos param o pedido', async () => {
  const s = await servidor(responde(302, { location: '/mais' }));
  try {
    assert.deepEqual(await runWebhook(passo({ url: s.base })), { ok: false, error: 'redirecionamentos demais', errorKey: 'redirecionamentos demais', errorVars: {} });
    assert.equal(s.recebidos.length, 4);
  } finally {
    await s.fechar();
  }
});

test('endereço, método, corpo e cabeçalho inválidos são recusados sem pedido', () => {
  assert.ok(webhookError(passo({ url: 'ftp://exemplo.com' })));
  assert.ok(webhookError(passo({ url: 'https://usuario:senha@exemplo.com' })));
  assert.ok(webhookError(passo({ method: 'PUT' as never })));
  assert.ok(webhookError(passo({ body: 'x'.repeat(2001) })));
  assert.ok(webhookError(passo({ headerName: 'Auth orization', headerValue: 'x' })));
  assert.ok(webhookError(passo({ headerName: 'Authorization', headerValue: 'linha\nnova' })));
  assert.equal(webhookError(passo({ url: 'https://exemplo.com/x', method: 'POST', body: '{}', headerName: 'Authorization', headerValue: 'Bearer x' })), null);
});

test('o domínio é o único trecho do endereço que aparece no resultado', async () => {
  const s = await servidor(responde(500));
  try {
    const url = `${s.base}/ligar?token=segredo`;
    const resultado = await runWebhook(passo({ url }));
    assert.ok(!JSON.stringify(resultado).includes('segredo'));
    assert.equal(webhookDomain(url), s.base.replace('http://', ''));
  } finally {
    await s.fechar();
  }
});
