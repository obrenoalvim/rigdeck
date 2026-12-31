import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { backupDirOf, backupFileOf } from '../src/lib/backups.js';
import { codeOf } from '../src/lib/outbox.js';
import { publicVersion } from '../src/lib/static-version.js';
import { subscribe } from '../src/lib/events.js';
import type { Preset } from '../src/types.js';
import { KITS, kitItems } from '../public/config/kits.js';

const fsFolderDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-fsfolder-'));
fs.writeFileSync(path.join(fsFolderDir, 'nota.txt'), 'oi');
fs.mkdirSync(path.join(fsFolderDir, 'sub'));

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-testes-'));
const tempFile = path.join(tempDir, 'server-presets.json');
process.env.PRESETS_FILE = tempFile;
const eqPresetsTempFile = path.join(tempDir, 'server-eq-presets.json');
process.env.EQ_PRESETS_FILE = eqPresetsTempFile;
const eqRulesTempFile = path.join(tempDir, 'server-eq-rules.json');
process.env.EQ_RULES_FILE = eqRulesTempFile;
const approvalsTempDir = fs.mkdtempSync(path.join(tempDir, 'aparelhos-'));
process.env.APPROVALS_FILE = path.join(approvalsTempDir, 'aparelhos.json');
const receiveTempDir = fs.mkdtempSync(path.join(tempDir, 'receber-'));
process.env.RECEIVE_DIR = receiveTempDir;
process.env.NODE_ENV = 'test';

const { app } = await import('../src/server.js');

let baseUrl: string;

test.before(async () => {
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await app.close();
  fs.rmSync(fsFolderDir, { recursive: true, force: true });
  fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 5 });
});

const envioDeArquivo = (nome: string, headers: Record<string, string> = {}) => ({
  method: 'POST' as const,
  url: '/api/widgets/receive',
  headers: { 'content-type': 'application/octet-stream', 'x-rigdeck-name': encodeURIComponent(nome), ...headers },
  payload: 'conteudo',
});

test('desligar depois: pedido de outro site é recusado e nada é marcado', async () => {
  const res = await app.inject({
    method: 'PUT',
    url: '/api/sleep-timer',
    headers: { origin: 'http://outro-site.example' },
    payload: { action: 'lock', minutes: 5 },
  });
  assert.strictEqual(res.statusCode, 403);
  assert.strictEqual(JSON.parse((await app.inject({ method: 'GET', url: '/api/sleep-timer' })).body).timer, null);
});

test('desligar depois: ação fora da lista e tempo fora do limite são recusados', async () => {
  for (const payload of [
    { action: 'restart', minutes: 5 },
    { action: 'lock', minutes: 0 },
    { action: 'lock', minutes: 721 },
  ]) {
    const res = await app.inject({ method: 'PUT', url: '/api/sleep-timer', payload });
    assert.strictEqual(res.statusCode, 400);
  }
});

test('desligar depois: marcar, trocar, somar e cancelar (o relógio não roda em teste, nada é executado)', async () => {
  const marcou = JSON.parse((await app.inject({ method: 'PUT', url: '/api/sleep-timer', payload: { action: 'lock', minutes: 30 } })).body);
  assert.strictEqual(marcou.timer.action, 'lock');
  const trocou = JSON.parse((await app.inject({ method: 'PUT', url: '/api/sleep-timer', payload: { action: 'sleep', minutes: 60 } })).body);
  assert.strictEqual(trocou.replaced.action, 'lock');
  const somou = JSON.parse((await app.inject({ method: 'POST', url: '/api/sleep-timer/add' })).body);
  assert.strictEqual(somou.timer.action, 'sleep');
  assert.deepStrictEqual(JSON.parse((await app.inject({ method: 'DELETE', url: '/api/sleep-timer' })).body), { cancelled: true });
});

test('desligar depois: quem conecta nos eventos recebe a contagem atual', async () => {
  await app.inject({ method: 'PUT', url: '/api/sleep-timer', payload: { action: 'lock', minutes: 30 } });
  const abort = new AbortController();
  try {
    const res = await fetch(`${baseUrl}/api/events`, { signal: abort.signal });
    const reader = res.body!.getReader();
    let text = '';
    while (!text.includes('"sleep-timer"')) {
      const { value, done } = await reader.read();
      assert.ok(!done);
      text += new TextDecoder().decode(value);
    }
    assert.match(text, /"type":"sleep-timer","timer":\{"action":"lock"/);
  } finally {
    abort.abort();
    await app.inject({ method: 'DELETE', url: '/api/sleep-timer' });
  }
});

test('receber arquivo: pedido de outro site é recusado e nada é gravado', async () => {
  const res = await app.inject(envioDeArquivo('intruso.txt', { origin: 'http://outro-site.example' }));
  assert.strictEqual(res.statusCode, 403);
  assert.deepStrictEqual(fs.readdirSync(receiveTempDir), []);
});

test('receber arquivo: o log tem tamanho e resultado, nunca o nome', async (t) => {
  const linhas: string[] = [];
  for (const method of ['log', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => linhas.push(args.map(String).join(' ')));
  const ok = await app.inject(envioDeArquivo('NOMESECRETO.txt'));
  assert.strictEqual(ok.statusCode, 200);
  const falha = await app.inject(envioDeArquivo('NOMESECRETO.txt', { 'content-length': '20' }));
  assert.strictEqual(falha.statusCode, 400);
  assert.deepStrictEqual(fs.readdirSync(receiveTempDir), ['NOMESECRETO.txt']);
  assert.ok(linhas.some((linha) => linha.includes('receive: 8 bytes')));
  assert.ok(linhas.some((linha) => linha.includes('POST /api/widgets/receive failed')));
  assert.strictEqual(linhas.some((linha) => linha.includes('NOMESECRETO')), false);
});

test('cabeçalho forjado não engana: pedido da rede com X-Forwarded-For de loopback é barrado', async () => {
  const forged = { remoteAddress: '192.168.0.20', headers: { 'x-forwarded-for': '127.0.0.1' } };
  assert.strictEqual((await app.inject({ method: 'PUT', url: '/api/approval', payload: { enabled: true } })).statusCode, 200);
  try {
    assert.strictEqual((await app.inject({ ...forged, url: '/api/presets' })).statusCode, 401);
    const page = await app.inject({ ...forged, url: '/style.css' });
    assert.strictEqual(page.statusCode, 302);
    assert.strictEqual(page.headers.location, '/aprovacao.html');
    assert.strictEqual((await app.inject({ url: '/api/presets' })).statusCode, 200);
  } finally {
    await app.inject({ method: 'PUT', url: '/api/approval', payload: { enabled: false } });
  }
});

test('convite: POST errado da 401 sem abrir a porta, GET não existe, e o QR leva convite só com a opção ligada', async () => {
  const lan = { remoteAddress: '192.168.0.20' };
  assert.strictEqual((await app.inject({ method: 'PUT', url: '/api/approval', payload: { enabled: true } })).statusCode, 200);
  try {
    assert.strictEqual((await app.inject({ ...lan, method: 'POST', url: '/api/approval/invite', payload: { convite: 'errado' } })).statusCode, 401);
    assert.strictEqual((await app.inject({ ...lan, url: '/api/presets' })).statusCode, 401);
    assert.strictEqual((await app.inject({ ...lan, method: 'GET', url: '/api/approval/invite' })).statusCode, 404);
    const ligada = (await app.inject({ url: '/api/connect' })).json() as { invite: boolean }[];
    assert.ok(ligada.every((entry) => entry.invite === true));
  } finally {
    await app.inject({ method: 'PUT', url: '/api/approval', payload: { enabled: false } });
  }
  const desligada = (await app.inject({ url: '/api/connect' })).json() as { invite: boolean }[];
  assert.ok(desligada.every((entry) => entry.invite === false));
});

test('ação Webhook: endereço, corpo e token não vão para o log, e endereço inválido é recusado', async (t) => {
  const linhas: string[] = [];
  for (const method of ['log', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => linhas.push(args.map(String).join(' ')));
  const criado = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Webhook teste', steps: [{ type: 'http', url: 'https://exemplo.com/SEGREDO1?k=SEGREDO2', method: 'POST', body: 'corpo SEGREDO3', headerName: 'Authorization', headerValue: 'Bearer SEGREDO4' }] }),
  });
  assert.strictEqual(criado.status, 200);
  const { id } = (await criado.json()) as { id: string };
  assert.strictEqual(linhas.some((linha) => linha.includes('SEGREDO')), false);
  const invalido = await api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Ruim', steps: [{ type: 'http', url: 'ftp://exemplo.com', method: 'GET' }] }) });
  assert.strictEqual(invalido.status, 400);
  await api(`/api/presets/${id}`, { method: 'DELETE' });
});

test('convite: GET da página não gasta, POST grava o cookie, log não mostra e sem permissão não recebe', async (t) => {
  const lan = { remoteAddress: '192.168.0.20' };
  const links: string[] = [];
  const linhas: string[] = [];
  t.mock.method(os, 'networkInterfaces', () => ({ Ethernet: [{ family: 'IPv4', internal: false, address: '192.168.0.10' }] }));
  t.mock.method(QRCode, 'toString', async (text: string) => {
    links.push(text);
    return '<svg></svg>';
  });
  for (const method of ['log', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => linhas.push(args.map(String).join(' ')));
  assert.strictEqual((await app.inject({ method: 'PUT', url: '/api/approval', payload: { enabled: true } })).statusCode, 200);
  try {
    const semPermissao = await app.inject({ ...lan, url: '/api/connect' });
    assert.strictEqual(semPermissao.statusCode, 401);
    assert.strictEqual(links.length, 0);

    await app.inject({ url: '/api/connect' });
    const convite = new URLSearchParams(new URL(links[0]).hash.slice(1)).get('convite') ?? '';
    assert.strictEqual(Buffer.from(convite, 'base64url').length, 32);

    assert.strictEqual((await app.inject({ ...lan, url: '/aprovacao.html' })).statusCode, 200);
    const entrou = await app.inject({ ...lan, method: 'POST', url: '/api/approval/invite', payload: { convite } });
    assert.strictEqual(entrou.statusCode, 200);
    const cookie = String(entrou.headers['set-cookie']).split(';')[0];
    assert.strictEqual((await app.inject({ ...lan, headers: { cookie }, url: '/api/presets' })).statusCode, 200);

    await app.inject({ url: '/api/connect' });
    const outro = new URLSearchParams(new URL(links[1]).hash.slice(1)).get('convite') ?? '';
    const antes = (await app.inject({ url: '/api/approval' })).json().devices.length;
    const deNovo = await app.inject({ ...lan, headers: { cookie }, method: 'POST', url: '/api/approval/invite', payload: { convite: outro } });
    assert.strictEqual(deNovo.statusCode, 200);
    assert.strictEqual((await app.inject({ url: '/api/approval' })).json().devices.length, antes);

    assert.ok(linhas.some((l) => l.includes('POST /api/approval/invite 200')));
    assert.ok(!linhas.some((l) => l.includes(convite) || l.includes(outro)));
    assert.ok(!linhas.some((l) => l.includes('/api/approval/invite body')));
  } finally {
    await app.inject({ method: 'PUT', url: '/api/approval', payload: { enabled: false } });
  }
});

async function api(pathName: string, opts?: RequestInit): Promise<Response> {
  return fetch(baseUrl + pathName, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
}

test('GET /api/schedule/last responde vazio antes de qualquer execução', async () => {
  assert.deepStrictEqual(await (await api('/api/schedule/last')).json(), {});
});

test('GET e PUT /api/schedule/pause leem, guardam em disco e recusam valor inválido', async () => {
  assert.deepStrictEqual(await (await api('/api/schedule/pause')).json(), { paused: false });
  const bad = await api('/api/schedule/pause', { method: 'PUT', body: JSON.stringify({ paused: 'sim' }) });
  assert.strictEqual(bad.status, 400);
  const set = await api('/api/schedule/pause', { method: 'PUT', body: JSON.stringify({ paused: true }) });
  assert.deepStrictEqual(await set.json(), { paused: true });
  assert.deepStrictEqual(await (await api('/api/schedule/pause')).json(), { paused: true });
  const onDisk = JSON.parse(fs.readFileSync(tempFile.replace(/\.json$/i, '.profiles.json'), 'utf8'));
  assert.strictEqual(onDisk.schedulePaused, true);
  await api('/api/schedule/pause', { method: 'PUT', body: JSON.stringify({ paused: false }) });
  assert.deepStrictEqual(await (await api('/api/schedule/pause')).json(), { paused: false });
});

test('PUT /api/profiles/prefs guarda a cor de destaque e recusa valor fora de #rrggbb', async () => {
  const bad = await api('/api/profiles/prefs', { method: 'PUT', body: JSON.stringify({ accent: 'red' }) });
  assert.strictEqual(bad.status, 400);
  const set = await api('/api/profiles/prefs', { method: 'PUT', body: JSON.stringify({ accent: '#22d3ee' }) });
  assert.strictEqual(set.status, 200);
  assert.strictEqual((await (await api('/api/profiles/prefs')).json()).accent, '#22d3ee');
  await api('/api/profiles/prefs', { method: 'PUT', body: JSON.stringify({ accent: null }) });
  assert.strictEqual((await (await api('/api/profiles/prefs')).json()).accent, null);
});

test('PUT /api/profiles/:id renomeia perfil e recusa nome inválido ou perfil inexistente', async () => {
  const created = await (await api('/api/profiles', { method: 'POST', body: JSON.stringify({ name: 'Trabalho' }) })).json();
  const renamed = await api(`/api/profiles/${created.id}`, { method: 'PUT', body: JSON.stringify({ name: '  Escritório  ' }) });
  assert.strictEqual(renamed.status, 200);
  const list = await (await api('/api/profiles')).json();
  assert.strictEqual(list.profiles.find((p: { id: string }) => p.id === created.id).name, 'Escritório');
  assert.strictEqual((await api(`/api/profiles/${created.id}`, { method: 'PUT', body: JSON.stringify({ name: '   ' }) })).status, 400);
  assert.strictEqual((await api(`/api/profiles/${created.id}`, { method: 'PUT', body: JSON.stringify({ name: 'x'.repeat(41) }) })).status, 400);
  assert.strictEqual((await api('/api/profiles/naoexiste', { method: 'PUT', body: JSON.stringify({ name: 'Nome' }) })).status, 404);
  await api(`/api/profiles/${created.id}`, { method: 'DELETE' });
});

test('GET /api/version retorna uma versao', async () => {
  const res = await api('/api/version');
  const body = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(typeof body.version, 'string');
});

test('GET /api/client reconhece chamada local', async () => {
  const body = await (await api('/api/client')).json();
  assert.strictEqual(body.local, true);
});

test('GET /api/presets comeca vazio', async () => {
  const res = await api('/api/presets');
  assert.deepStrictEqual(await res.json(), []);
});

test('POST /api/presets cria, GET /api/presets lista', async () => {
  const created = await (
    await api('/api/presets', {
      method: 'POST',
      body: JSON.stringify({ name: 'Teste', steps: [] }),
    })
  ).json();
  assert.strictEqual(created.name, 'Teste');
  assert.ok(created.id);

  const list = await (await api('/api/presets')).json();
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].name, 'Teste');
});

test('POST /api/presets em paralelo nunca gera ids repetidos', async () => {
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      api('/api/presets', { method: 'POST', body: JSON.stringify({ name: `Paralelo${i}`, steps: [] }) }).then((r) => r.json())
    )
  );
  const ids = results.map((r) => r.id);
  assert.strictEqual(new Set(ids).size, ids.length);

  await Promise.all(ids.map((id) => api(`/api/presets/${id}`, { method: 'DELETE' })));
});

test('PUT /api/presets/:id atualiza; id desconhecido da 404', async () => {
  const list = await (await api('/api/presets')).json();
  const id = list[0].id;

  const updated = await (
    await api(`/api/presets/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ pinned: true }),
    })
  ).json();
  assert.strictEqual(updated.pinned, true);

  const notFound = await api('/api/presets/nao-existe', {
    method: 'PUT',
    body: JSON.stringify({ pinned: true }),
  });
  assert.strictEqual(notFound.status, 404);
  assert.match((await notFound.json()).error, /apagado em outro aparelho/);
});

test('POST /api/presets/:id/run em id desconhecido da 404', async () => {
  const res = await api('/api/presets/nao-existe/run', { method: 'POST' });
  assert.strictEqual(res.status, 404);
});

test('PUT /api/presets/:id com stateSource desconhecido da 400', async () => {
  const list = await (await api('/api/presets')).json();
  const res = await api(`/api/presets/${list[0].id}`, {
    method: 'PUT',
    body: JSON.stringify({ stateSource: 'xyz' }),
  });
  assert.strictEqual(res.status, 400);
});

test('PUT /api/presets/:id aceita confirm verdadeiro e recusa valor que não é true/false', async () => {
  const list = await (await api('/api/presets')).json();
  const ok = await api(`/api/presets/${list[0].id}`, { method: 'PUT', body: JSON.stringify({ confirm: true }) });
  assert.strictEqual(ok.status, 200);
  const bad = await api(`/api/presets/${list[0].id}`, { method: 'PUT', body: JSON.stringify({ confirm: 'sim' }) });
  assert.strictEqual(bad.status, 400);
});

test('PUT /api/presets/:id aceita size conhecido e recusa desconhecido', async () => {
  const list = await (await api('/api/presets')).json();
  const ok = await api(`/api/presets/${list[0].id}`, { method: 'PUT', body: JSON.stringify({ size: '2x2' }) });
  assert.strictEqual(ok.status, 200);
  const bad = await api(`/api/presets/${list[0].id}`, { method: 'PUT', body: JSON.stringify({ size: '3x3' }) });
  assert.strictEqual(bad.status, 400);
});

test('PUT /api/presets/:id com iconImage fora de data:image da 400', async () => {
  const list = await (await api('/api/presets')).json();
  const res = await api(`/api/presets/${list[0].id}`, {
    method: 'PUT',
    body: JSON.stringify({ iconImage: 'http://x' }),
  });
  assert.strictEqual(res.status, 400);
});

test('GET /api/export manda Content-Disposition de download', async () => {
  const res = await api('/api/export');
  assert.match(res.headers.get('content-disposition') || '', /attachment; filename="rigdeck-backup-.*\.json"/);
  const body = await res.json();
  assert.strictEqual(body.length, 1);
});

test('GET /api/export/all manda o arquivo completo, sem token, cópias, avisos nem log', async () => {
  const res = await api('/api/export/all');
  assert.match(res.headers.get('content-disposition') || '', /attachment; filename="rigdeck-tudo-.*\.json"/);
  const body = await res.json();
  assert.deepStrictEqual(Object.keys(body).sort(), ['active', 'eqPresets', 'eqRules', 'profiles', 'rigdeck', 'schedulePaused', 'sounds']);
  assert.strictEqual(body.rigdeck, 1);
  assert.ok(Array.isArray(body.profiles[0].presets));
});

test('POST /api/import/all recusa id de perfil com caminho e não muda os perfis', async () => {
  const before = await (await api('/api/profiles')).json();
  const res = await api('/api/import/all', {
    method: 'POST',
    body: JSON.stringify({ rigdeck: 1, profiles: [{ id: '../fora', name: 'X', presets: [] }], active: '../fora' }),
  });
  assert.strictEqual(res.status, 400);
  assert.deepStrictEqual(await (await api('/api/profiles')).json(), before);
});

test('POST /api/import substitui a lista inteira; rejeita corpo que nao e array', async () => {
  const bad = await api('/api/import', { method: 'POST', body: JSON.stringify({ not: 'array' }) });
  assert.strictEqual(bad.status, 400);

  const novos = [{ id: 'a', name: 'Importado', steps: [] }];
  const ok = await api('/api/import', { method: 'POST', body: JSON.stringify(novos) });
  assert.strictEqual(ok.status, 200);

  const list = await (await api('/api/presets')).json();
  assert.deepStrictEqual(list, novos);
});

test('POST /api/import recusa ids repetidos e nao troca a lista', async () => {
  const antes = await (await api('/api/presets')).json();
  const repetidos = [
    { id: 'a', name: 'Um', steps: [] },
    { id: 'a', name: 'Dois', steps: [] },
  ];
  const res = await api('/api/import', { method: 'POST', body: JSON.stringify(repetidos) });
  assert.strictEqual(res.status, 400);
  assert.deepStrictEqual(await (await api('/api/presets')).json(), antes);
});

test('DELETE /api/presets/:id remove', async () => {
  const res = await api('/api/presets/a', { method: 'DELETE' });
  assert.strictEqual((await res.json()).ok, true);
  const list = await (await api('/api/presets')).json();
  assert.deepStrictEqual(list, []);
});

test('POST /api/presets/:id/move troca de posicao só com os irmãos (mesma parentId)', async () => {
  await api('/api/import', {
    method: 'POST',
    body: JSON.stringify([
      { id: 'x1', name: 'Um', parentId: null, steps: [] },
      { id: 'x2', name: 'Dois', parentId: null, steps: [] },
      { id: 'x3', name: 'Tres', parentId: null, steps: [] },
      { id: 'y1', name: 'Filho', parentId: 'x1', steps: [] },
    ]),
  });

  let list = await (
    await api('/api/presets/x2/move', {
      method: 'POST',
      body: JSON.stringify({ direction: 'up' }),
    })
  ).json();
  assert.deepStrictEqual(
    list.map((p: { id: string }) => p.id),
    ['x2', 'x1', 'x3', 'y1']
  );

  list = await (
    await api('/api/presets/x2/move', {
      method: 'POST',
      body: JSON.stringify({ direction: 'up' }),
    })
  ).json();
  assert.deepStrictEqual(
    list.map((p: { id: string }) => p.id),
    ['x2', 'x1', 'x3', 'y1']
  );

  list = await (
    await api('/api/presets/y1/move', {
      method: 'POST',
      body: JSON.stringify({ direction: 'down' }),
    })
  ).json();
  assert.deepStrictEqual(
    list.map((p: { id: string }) => p.id),
    ['x2', 'x1', 'x3', 'y1']
  );

  const notFound = await api('/api/presets/nada/move', {
    method: 'POST',
    body: JSON.stringify({ direction: 'up' }),
  });
  assert.strictEqual(notFound.status, 404);
});

test('POST /api/presets/reorder troca a ordem dos irmaos; id faltando da 400', async () => {
  await api('/api/import', {
    method: 'POST',
    body: JSON.stringify([
      { id: 'r1', name: 'Um', parentId: null, steps: [] },
      { id: 'r2', name: 'Dois', parentId: null, steps: [] },
      { id: 'r3', name: 'Tres', parentId: null, steps: [] },
    ]),
  });

  const ok = await api('/api/presets/reorder', {
    method: 'POST',
    body: JSON.stringify({ parentId: null, ids: ['r3', 'r2', 'r1'] }),
  });
  assert.strictEqual(ok.status, 200);
  const list = await (await api('/api/presets')).json();
  assert.deepStrictEqual(
    list.map((p: { id: string }) => p.id),
    ['r3', 'r2', 'r1']
  );

  const missing = await api('/api/presets/reorder', {
    method: 'POST',
    body: JSON.stringify({ parentId: null, ids: ['r3', 'r2'] }),
  });
  assert.strictEqual(missing.status, 400);
});

test('POST /api/presets kind fs-folder exige path valido apontando pra pasta existente', async () => {
  const semPath = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Scripts', kind: 'fs-folder' }),
  });
  assert.strictEqual(semPath.status, 400);

  const pathInexistente = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Scripts', kind: 'fs-folder', path: path.join(fsFolderDir, 'nao-existe') }),
  });
  assert.strictEqual(pathInexistente.status, 400);

  const arquivoNaoPasta = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Scripts', kind: 'fs-folder', path: path.join(fsFolderDir, 'nota.txt') }),
  });
  assert.strictEqual(arquivoNaoPasta.status, 400);

  const ok = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Scripts', kind: 'fs-folder', path: fsFolderDir }),
  });
  assert.strictEqual(ok.status, 200);
  const created = await ok.json();
  assert.strictEqual(created.path, fsFolderDir);
});

test('GET /api/fs/list lista o conteudo da pasta; 404 se nao existe', async () => {
  const res = await api(`/api/fs/list?path=${encodeURIComponent(fsFolderDir)}`);
  const body = await res.json();
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(
    body.entries.map((e: { name: string }) => e.name),
    ['sub', 'nota.txt']
  );
  assert.strictEqual(body.entries[0].isDir, true);

  const notFound = await api(`/api/fs/list?path=${encodeURIComponent(path.join(fsFolderDir, 'nao-existe'))}`);
  assert.strictEqual(notFound.status, 404);
});

test('POST /api/fs/open 404 se arquivo nao existe', async () => {
  const notFound = await api('/api/fs/open', {
    method: 'POST',
    body: JSON.stringify({ path: path.join(fsFolderDir, 'nao-existe.txt') }),
  });
  assert.strictEqual(notFound.status, 404);
});

test('EQ presets: cria, sobrescreve pelo nome, valida e remove', async () => {
  const created = await api('/api/audio/eq/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Jogo', bands: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }),
  });
  assert.strictEqual(created.status, 200);
  const preset = await created.json();
  assert.ok(preset.id);

  let list = await (await api('/api/audio/eq/presets')).json();
  assert.strictEqual(list.length, 1);

  const overwritten = await (
    await api('/api/audio/eq/presets', {
      method: 'POST',
      body: JSON.stringify({ name: ' jogo ', bands: [-1, -2, -3, -4, -5, -6, -7, -8, -9, -10] }),
    })
  ).json();
  assert.strictEqual(overwritten.id, preset.id);

  list = await (await api('/api/audio/eq/presets')).json();
  assert.strictEqual(list.length, 1);
  assert.deepStrictEqual(list[0].bands, [-1, -2, -3, -4, -5, -6, -7, -8, -9, -10]);

  const invalid = await api('/api/audio/eq/presets', {
    method: 'POST',
    body: JSON.stringify({ name: '', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }),
  });
  assert.strictEqual(invalid.status, 400);

  const del = await (await api(`/api/audio/eq/presets/${preset.id}`, { method: 'DELETE' })).json();
  assert.strictEqual(del.ok, true);
  list = await (await api('/api/audio/eq/presets')).json();
  assert.deepStrictEqual(list, []);
});

test('EQ regras: cria, sobrescreve por processo, valida e remove', async () => {
  const created = await api('/api/audio/eq/rules', {
    method: 'POST',
    body: JSON.stringify({ process: 'CS2.exe', presetName: 'Jogo', bands: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }),
  });
  assert.strictEqual(created.status, 200);
  const rule = await created.json();
  assert.ok(rule.id);

  const overwritten = await (
    await api('/api/audio/eq/rules', {
      method: 'POST',
      body: JSON.stringify({ process: 'cs2', presetName: 'Outro', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }),
    })
  ).json();
  assert.strictEqual(overwritten.id, rule.id);

  let list = await (await api('/api/audio/eq/rules')).json();
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].presetName, 'Outro');

  const invalid = await api('/api/audio/eq/rules', {
    method: 'POST',
    body: JSON.stringify({ process: '', presetName: 'Jogo', bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }),
  });
  assert.strictEqual(invalid.status, 400);

  const del = await (await api(`/api/audio/eq/rules/${rule.id}`, { method: 'DELETE' })).json();
  assert.strictEqual(del.ok, true);
  list = await (await api('/api/audio/eq/rules')).json();
  assert.deepStrictEqual(list, []);
});

test('POST /api/presets/:id/run?variant=double sem doubleSteps da 400', async () => {
  const created = await (await api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Sem duplo', steps: [] }) })).json();
  const res = await api(`/api/presets/${created.id}/run?variant=double`, { method: 'POST' });
  assert.strictEqual(res.status, 400);
  assert.deepStrictEqual(await res.json(), { error: 'sem passos de toque duplo' });
});

test('POST /api/presets valida a ação alternada como os passos normais', async () => {
  const post = (body: object) => api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Alterna', ...body }) });
  const energia = await post({ steps: [], altSteps: [{ type: 'power', action: 'hibernar' }] });
  assert.strictEqual(energia.status, 400);
  const texto = await post({ steps: [], altSteps: [{ type: 'text', text: '' }] });
  assert.strictEqual((await texto.json()).error, 'texto vazio');
  const naoLista = await post({ steps: [], altSteps: 'abc' });
  assert.strictEqual(naoLista.status, 400);
  const pasta = await post({ kind: 'folder', steps: [], altName: 'Desligar' });
  assert.strictEqual(pasta.status, 400);
  const nomeLongo = await post({ steps: [], altSteps: [], altName: 'a'.repeat(31) });
  assert.strictEqual(nomeLongo.status, 400);
  const ok = await post({ steps: [], altSteps: [], altName: 'Desligar' });
  assert.strictEqual(ok.status, 200);
  const desligado = await post({ steps: [], altSteps: null, altName: null });
  assert.strictEqual(desligado.status, 200);
});

test('POST /api/fs/kill 400 sem path', async () => {
  const res = await api('/api/fs/kill', { method: 'POST', body: JSON.stringify({}) });
  assert.strictEqual(res.status, 400);
});

test('POST /api/fs/kill recusa arquivo fora da pasta do deck, inclusive com ..', async () => {
  const fora = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-fora-'));
  try {
    fs.writeFileSync(path.join(fora, 'segredo.txt'), '');
    const deck = await (await api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Pasta de teste', kind: 'fs-folder', path: fsFolderDir }) })).json();
    const alvos = [path.join(fora, 'segredo.txt'), path.join(fsFolderDir, '..', path.basename(fora), 'segredo.txt')];
    for (const alvo of alvos) {
      const res = await api('/api/fs/kill', { method: 'POST', body: JSON.stringify({ path: alvo }) });
      assert.strictEqual(res.status, 403, alvo);
    }
    await api(`/api/presets/${deck.id}`, { method: 'DELETE' });
  } finally {
    fs.rmSync(fora, { recursive: true, force: true });
  }
});

test('POST /api/fs/open recusa arquivo fora da pasta do deck', async () => {
  const fora = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-fora-'));
  try {
    fs.writeFileSync(path.join(fora, 'segredo.txt'), '');
    const deck = await (await api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Pasta de teste', kind: 'fs-folder', path: fsFolderDir }) })).json();
    const res = await api('/api/fs/open', { method: 'POST', body: JSON.stringify({ path: path.join(fora, 'segredo.txt') }) });
    assert.strictEqual(res.status, 403);
    await api(`/api/presets/${deck.id}`, { method: 'DELETE' });
  } finally {
    fs.rmSync(fora, { recursive: true, force: true });
  }
});

test('GET /api/icon 404 de arquivo inexistente manda Cache-Control privado', async () => {
  const res = await api(`/api/icon?path=${encodeURIComponent('C:\\rigdeck-nao-existe.exe')}`);
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.headers.get('cache-control'), 'private, max-age=3600');
});

test('POST /api/fs/kill devolve ok:false pra arquivo sem processo conhecido', async () => {
  const res = await api('/api/fs/kill', {
    method: 'POST',
    body: JSON.stringify({ path: path.join(fsFolderDir, 'nota.txt') }),
  });
  assert.strictEqual(res.status, 200);
  const body = await res.json();
  assert.strictEqual(body.ok, false);
});

test('segurar pra fechar inclui o programa da ação alternada', async () => {
  const criado = await (await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Fechar alternada teste',
      steps: [{ type: 'launch', target: 'C:\\rigdeck-teste-principal-x9k2.exe' }],
      altSteps: [{ type: 'launch', target: 'C:\\rigdeck-teste-alternada-x9k2.exe' }],
      altName: 'Outro',
    }),
  })).json();
  const res = await api(`/api/presets/${criado.id}/kill`, { method: 'POST' });
  assert.strictEqual(res.status, 200);
  const { results } = (await res.json()) as { results: { step: string }[] };
  const alvos = results.map((r) => r.step);
  assert.ok(alvos.includes('C:\\rigdeck-teste-principal-x9k2.exe'));
  assert.ok(alvos.includes('C:\\rigdeck-teste-alternada-x9k2.exe'));
  await api(`/api/presets/${criado.id}`, { method: 'DELETE' });
});

test('POST /api/presets recusa passo de texto vazio ou acima de 2000 caracteres', async () => {
  const vazio = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Texto vazio', steps: [{ type: 'text', text: '' }] }),
  });
  assert.strictEqual(vazio.status, 400);
  assert.strictEqual((await vazio.json()).error, 'texto vazio');

  const longo = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Texto longo', steps: [{ type: 'text', text: 'a'.repeat(2001) }] }),
  });
  assert.strictEqual(longo.status, 400);

  const limite = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Texto no limite', steps: [{ type: 'text', text: 'a'.repeat(2000) }] }),
  });
  assert.strictEqual(limite.status, 200);
});

test('POST e PUT recusam acao de energia fora da lista, em steps e doubleSteps', async () => {
  const criar = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Energia errada', steps: [{ type: 'power', action: 'hibernar' }] }),
  });
  assert.strictEqual(criar.status, 400);
  assert.strictEqual((await criar.json()).error, 'ação de energia desconhecida');

  const list = await (await api('/api/presets')).json();
  const id = list.find((p: { name: string }) => p.name === 'Texto no limite').id;
  const editar = await api(`/api/presets/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ doubleSteps: [{ type: 'power', action: 'shutdown; calc' }] }),
  });
  assert.strictEqual(editar.status, 400);

  const valida = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Bloquear PC teste', steps: [{ type: 'power', action: 'lock' }] }),
  });
  assert.strictEqual(valida.status, 200);
});

test('POST recusa MAC inválido no passo Ligar outro PC e grava o endereço no formato com dois pontos', async () => {
  const ruim = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'MAC errado', steps: [{ type: 'wake', mac: 'AA:BB:CC' }] }),
  });
  assert.strictEqual(ruim.status, 400);
  assert.strictEqual((await ruim.json()).error, 'endereço MAC inválido');

  const numero = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'MAC numérico', steps: [{ type: 'wake', mac: 123 }] }),
  });
  assert.strictEqual(numero.status, 400);
  assert.strictEqual((await numero.json()).error, 'endereço MAC inválido');

  const bom = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Ligar PC teste', steps: [{ type: 'wake', mac: 'aa-bb-cc-dd-ee-ff' }] }),
  });
  assert.strictEqual(bom.status, 200);
  const list = await (await api('/api/presets')).json();
  const salvo = list.find((p: { name: string }) => p.name === 'Ligar PC teste');
  assert.strictEqual(salvo.steps[0].mac, 'AA:BB:CC:DD:EE:FF');
});

test('POST recusa Trocar de perfil sem perfil válido e aceita perfil apagado, que só mostra erro na hora de rodar', async () => {
  const semPerfil = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Troca sem perfil', steps: [{ type: 'profile', profileId: '' }] }),
  });
  assert.strictEqual(semPerfil.status, 400);
  assert.strictEqual((await semPerfil.json()).error, 'perfil não escolhido');

  const apagado = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Troca perfil apagado', steps: [{ type: 'profile', profileId: 'deadbeef' }] }),
  });
  assert.strictEqual(apagado.status, 200);
});

test('POST /api/profiles/:id/activate troca o perfil ativo e volta ao Padrão', async () => {
  const criado = await (await api('/api/profiles', { method: 'POST', body: JSON.stringify({ name: 'Troca teste' }) })).json();
  const ativado = await api(`/api/profiles/${criado.id}/activate`, { method: 'POST' });
  assert.strictEqual(ativado.status, 200);
  assert.strictEqual((await (await api('/api/profiles')).json()).active, criado.id);
  await api('/api/profiles/default/activate', { method: 'POST' });
  await api(`/api/profiles/${criado.id}`, { method: 'DELETE' });
});

test('ativar o perfil já ativo não dá erro, não muda nada e não avisa profile-changed', async (t) => {
  const antes = await (await api('/api/profiles')).json();
  const eventos: string[] = [];
  t.after(subscribe((e) => eventos.push(e.type)));
  const repetido = await api(`/api/profiles/${antes.active}/activate`, { method: 'POST' });
  assert.strictEqual(repetido.status, 200);
  assert.deepStrictEqual(await (await api('/api/profiles')).json(), antes);
  assert.ok(!eventos.includes('profile-changed'));
});

test('POST e PUT recusam passo de fechar sem programa ou com nome invalido', async () => {
  const semPrograma = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Fechar sem programa', steps: [{ type: 'close', target: 'https://exemplo.com' }] }),
  });
  assert.strictEqual(semPrograma.status, 400);

  const criar = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Fechar valido', steps: [{ type: 'close', processName: 'chrome' }] }),
  });
  assert.strictEqual(criar.status, 200);
  const id = (await criar.json()).id;

  const editar = await api(`/api/presets/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ doubleSteps: [{ type: 'close', processName: 'chrome"; calc' }] }),
  });
  assert.strictEqual(editar.status, 400);
});

test('POST e PUT validam o passo de som em steps e doubleSteps', async () => {
  const invalidos = [
    { target: 'tela' },
    { target: 'master', volume: 101 },
    { target: 'master', volume: 50.5 },
    { target: 'master', volume: '50' },
    { target: 'master', muted: 'sim' },
    { target: 'master', deviceId: 'x'.repeat(301) },
    { target: 'master' },
  ];
  for (const passo of invalidos) {
    const res = await api('/api/presets', {
      method: 'POST',
      body: JSON.stringify({ name: 'Som invalido', steps: [{ type: 'audio', ...passo }] }),
    });
    assert.strictEqual(res.status, 400, JSON.stringify(passo));
  }

  const valido = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Som valido', steps: [{ type: 'audio', target: 'master', volume: 0, muted: false, deviceId: 'fone' }] }),
  });
  assert.strictEqual(valido.status, 200);
  const id = (await valido.json()).id;

  const editar = await api(`/api/presets/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ doubleSteps: [{ type: 'audio', target: 'mic', volume: 101 }] }),
  });
  assert.strictEqual(editar.status, 400);
});

test('PUT /api/presets/:id recusa texto longo no toque duplo', async () => {
  const list = await (await api('/api/presets')).json();
  const id = list.find((p: { name: string }) => p.name === 'Texto no limite').id;
  const res = await api(`/api/presets/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ doubleSteps: [{ type: 'text', text: 'a'.repeat(2001) }] }),
  });
  assert.strictEqual(res.status, 400);
});

test('o log do servidor nao mostra o texto digitado', async () => {
  const original = console.log;
  const linhas: string[] = [];
  console.log = (...args: unknown[]) => {
    linhas.push(args.map(String).join(' '));
  };
  try {
    await api('/api/presets', {
      method: 'POST',
      body: JSON.stringify({ name: 'Sigiloso', steps: [{ type: 'text', text: 'segredo-do-teste' }] }),
    });
  } finally {
    console.log = original;
  }
  assert.ok(linhas.some((l) => l.includes('[texto oculto]')));
  assert.ok(!linhas.some((l) => l.includes('segredo-do-teste')));
});

test('o log do servidor nao mostra o texto da nota', async () => {
  const criada = await (await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Nota sigilosa', kind: 'widget', widget: { type: 'note', options: {} } }),
  })).json();
  const original = console.log;
  const linhas: string[] = [];
  console.log = (...args: unknown[]) => {
    linhas.push(args.map(String).join(' '));
  };
  try {
    await api(`/api/presets/${criada.id}`, {
      method: 'PUT',
      body: JSON.stringify({ widget: { type: 'note', options: { text: 'segredo-da-nota' } } }),
    });
  } finally {
    console.log = original;
  }
  assert.ok(linhas.some((l) => l.includes('[texto oculto]')));
  assert.ok(!linhas.some((l) => l.includes('segredo-da-nota')));
});

test('POST /api/widgets/send recusa entrada invalida sem digitar, copiar nem abrir', async () => {
  const invalidos = [
    { text: '', mode: 'type' },
    { text: '   ', mode: 'copy' },
    { text: 'a'.repeat(2001), mode: 'type' },
    { text: 'oi', mode: 'xyz' },
    { text: 'javascript:alert(1)', mode: 'open' },
    { text: 'ftp://exemplo.com', mode: 'open' },
    { text: 'nao e um link', mode: 'open' },
    { mode: 'copy' },
  ];
  for (const corpo of invalidos) {
    const res = await api('/api/widgets/send', { method: 'POST', body: JSON.stringify(corpo) });
    assert.strictEqual(res.status, 400, JSON.stringify(corpo.text ?? null).slice(0, 40));
    assert.ok(typeof (await res.json()).error === 'string');
  }
});

test('o log de POST /api/widgets/send nao mostra o texto enviado', async () => {
  const original = console.log;
  const linhas: string[] = [];
  console.log = (...args: unknown[]) => {
    linhas.push(args.map(String).join(' '));
  };
  try {
    await api('/api/widgets/send', { method: 'POST', body: JSON.stringify({ text: 'segredo-de-envio', mode: 'xyz' }) });
  } finally {
    console.log = original;
  }
  assert.ok(linhas.some((l) => l.includes('/api/widgets/send') && l.includes('[texto oculto]')));
  assert.ok(!linhas.some((l) => l.includes('segredo-de-envio')));
});

const pastaParaOCelular = path.join(receiveTempDir, 'Para o celular');
const codigoDe = (nome: string) => codeOf(nome, fs.lstatSync(path.join(pastaParaOCelular, nome)));
const limpaParaOCelular = () => {
  fs.rmSync(pastaParaOCelular, { recursive: true, force: true });
  fs.mkdirSync(pastaParaOCelular, { recursive: true });
};

test('pegar arquivo: lista vazia cria a pasta, e a lista traz só arquivos comuns, mais novos primeiro, até 50', async () => {
  fs.rmSync(pastaParaOCelular, { recursive: true, force: true });
  const vazia = await app.inject({ method: 'GET', url: '/api/widgets/outbox' });
  assert.strictEqual(vazia.statusCode, 200);
  assert.deepStrictEqual(vazia.json(), { files: [] });
  assert.ok(fs.statSync(pastaParaOCelular).isDirectory());
  limpaParaOCelular();
  for (let i = 0; i < 52; i++) {
    const nome = `arq-${String(i).padStart(2, '0')}.txt`;
    fs.writeFileSync(path.join(pastaParaOCelular, nome), 'x');
    fs.utimesSync(path.join(pastaParaOCelular, nome), 1_000 + i, 1_000 + i);
  }
  fs.writeFileSync(path.join(pastaParaOCelular, '.oculto'), 'x');
  fs.mkdirSync(path.join(pastaParaOCelular, 'sub'));
  const res = await app.inject({ method: 'GET', url: '/api/widgets/outbox' });
  const { files } = res.json() as { files: { name: string; code: string; size: number }[] };
  assert.strictEqual(files.length, 50);
  assert.strictEqual(files[0].name, 'arq-51.txt');
  assert.strictEqual(files[0].code, codigoDe('arq-51.txt'));
  assert.strictEqual(files[0].size, 1);
  assert.ok(!files.some((f) => f.name.startsWith('.') || f.name === 'sub'));
});

test('pegar arquivo: download sai como anexo, com acento, sem sniff e sem cache, e aceita Range', async () => {
  limpaParaOCelular();
  fs.writeFileSync(path.join(pastaParaOCelular, 'relatório final.txt'), 'abcdef');
  const url = `/api/widgets/outbox/file/${codigoDe('relatório final.txt')}`;
  const inteiro = await app.inject({ method: 'GET', url });
  assert.strictEqual(inteiro.statusCode, 200);
  assert.strictEqual(inteiro.body, 'abcdef');
  assert.strictEqual(inteiro.headers['content-type'], 'application/octet-stream');
  assert.strictEqual(inteiro.headers['x-content-type-options'], 'nosniff');
  assert.strictEqual(inteiro.headers['cache-control'], 'no-store');
  assert.strictEqual(inteiro.headers['accept-ranges'], 'bytes');
  assert.strictEqual(inteiro.headers.etag, `"${codigoDe('relatório final.txt')}"`);
  assert.ok(String(inteiro.headers['content-disposition']).startsWith('attachment;'));
  assert.ok(String(inteiro.headers['content-disposition']).includes("filename*=UTF-8''relat%C3%B3rio%20final.txt"));
  const parcial = await app.inject({ method: 'GET', url, headers: { range: 'bytes=2-3' } });
  assert.strictEqual(parcial.statusCode, 206);
  assert.strictEqual(parcial.body, 'cd');
  assert.strictEqual(parcial.headers['content-range'], 'bytes 2-3/6');
  const invalido = await app.inject({ method: 'GET', url, headers: { range: 'bytes=9-' } });
  assert.strictEqual(invalido.statusCode, 416);
  assert.strictEqual(invalido.headers['content-range'], 'bytes */6');
});

test('pegar arquivo: arquivo de 0 byte baixa vazio', async () => {
  limpaParaOCelular();
  fs.writeFileSync(path.join(pastaParaOCelular, 'vazio.bin'), '');
  const res = await app.inject({ method: 'GET', url: `/api/widgets/outbox/file/${codigoDe('vazio.bin')}` });
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.body, '');
  assert.strictEqual(res.headers['content-length'], '0');
});

test('pegar arquivo: código inventado, subpasta e arquivo que some dão 404 em palavras', async () => {
  limpaParaOCelular();
  fs.mkdirSync(path.join(pastaParaOCelular, 'sub'));
  fs.writeFileSync(path.join(pastaParaOCelular, 'some.txt'), 'x');
  const codigo = codigoDe('some.txt');
  for (const url of ['/api/widgets/outbox/file/inventado', `/api/widgets/outbox/file/${codigoDe('sub')}`,'/api/widgets/outbox/file/x%2F..%2Fsegredo']) {
    const res = await app.inject({ method: 'GET', url });
    assert.strictEqual(res.statusCode, 404, url);
    assert.strictEqual(typeof res.json().error, 'string', url);
  }
  fs.rmSync(path.join(pastaParaOCelular, 'some.txt'));
  const sumiu = await app.inject({ method: 'GET', url: `/api/widgets/outbox/file/${codigo}` });
  assert.strictEqual(sumiu.statusCode, 404);
  assert.match(sumiu.json().error, /atualize a lista/);
});

test('pegar arquivo: pedido de outro site é recusado na lista e no download', async () => {
  limpaParaOCelular();
  fs.writeFileSync(path.join(pastaParaOCelular, 'x.txt'), 'x');
  const origem = { origin: 'http://outro-site.example' };
  const lista = await app.inject({ method: 'GET', url: '/api/widgets/outbox', headers: origem });
  const baixa = await app.inject({ method: 'GET', url: `/api/widgets/outbox/file/${codigoDe('x.txt')}`, headers: origem });
  assert.strictEqual(lista.statusCode, 403);
  assert.strictEqual(baixa.statusCode, 403);
});

test('pegar arquivo: o log do download tem tamanho e nunca o nome', async (t) => {
  limpaParaOCelular();
  fs.writeFileSync(path.join(pastaParaOCelular, 'NOMESECRETO-baixar.txt'), 'abcde');
  const linhas: string[] = [];
  for (const method of ['log', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => linhas.push(args.map(String).join(' ')));
  const res = await fetch(`${baseUrl}/api/widgets/outbox/file/${codigoDe('NOMESECRETO-baixar.txt')}`);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(await res.text(), 'abcde');
  for (let i = 0; i < 100 && !linhas.some((linha) => linha.includes('outbox: 5 bytes')); i++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(linhas.some((linha) => linha.includes('outbox: 5 bytes, completo')));
  assert.strictEqual(linhas.some((linha) => linha.includes('NOMESECRETO')), false);
});

test('pegar arquivo: oculto e de sistema do Windows não aparecem na lista nem baixam', async () => {
  limpaParaOCelular();
  for (const nome of ['normal.txt', 'oculto.txt', 'sistema.txt']) fs.writeFileSync(path.join(pastaParaOCelular, nome), 'x');
  execFileSync('attrib', ['+h', path.join(pastaParaOCelular, 'oculto.txt')]);
  execFileSync('attrib', ['+s', path.join(pastaParaOCelular, 'sistema.txt')]);
  const { files } = (await app.inject({ method: 'GET', url: '/api/widgets/outbox' })).json() as { files: { name: string }[] };
  assert.deepStrictEqual(files.map((f) => f.name), ['normal.txt']);
  for (const nome of ['oculto.txt', 'sistema.txt']) {
    for (const rota of ['file', 'check']) {
      const res = await app.inject({ method: 'GET', url: `/api/widgets/outbox/${rota}/${codigoDe(nome)}` });
      assert.strictEqual(res.statusCode, 404, `${rota} ${nome}`);
    }
  }
});

test('pegar arquivo: trocado com o mesmo nome pede para atualizar a lista, também na retomada', async () => {
  limpaParaOCelular();
  const arquivo = path.join(pastaParaOCelular, 'troca.txt');
  fs.writeFileSync(arquivo, 'abcdef');
  const codigo = codigoDe('troca.txt');
  const antes = await app.inject({ method: 'GET', url: `/api/widgets/outbox/check/${codigo}` });
  assert.deepStrictEqual(antes.json(), { ok: true });
  fs.writeFileSync(arquivo, 'outro conteúdo');
  for (const [rota, headers] of [['check', {}], ['file', {}], ['file', { range: 'bytes=3-' }]] as const) {
    const res = await app.inject({ method: 'GET', url: `/api/widgets/outbox/${rota}/${codigo}`, headers });
    assert.strictEqual(res.statusCode, 404, rota);
    assert.match(res.json().error, /atualize a lista/);
  }
});

test('pegar arquivo: conexão cortada no meio solta a vaga, fecha o arquivo e fica no log', async (t) => {
  limpaParaOCelular();
  const grande = path.join(pastaParaOCelular, 'grande.bin');
  const tamanho = 64 * 1024 * 1024;
  fs.writeFileSync(grande, '');
  fs.truncateSync(grande, tamanho);
  const linhas: string[] = [];
  for (const method of ['log', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => linhas.push(args.map(String).join(' ')));
  const aberturas = t.mock.method(fs, 'openSync');
  const fechamentos = t.mock.method(fs, 'close');
  const url = `${baseUrl}/api/widgets/outbox/file/${codigoDe('grande.bin')}`;
  const puxa = () =>
    new Promise<{ pedido: http.ClientRequest; status?: number }>((resolve, reject) => {
      const pedido = http.get(url, (res) => {
        res.pause();
        resolve({ pedido, status: res.statusCode });
      });
      pedido.on('error', reject);
    });
  const todosFechados = async () => {
    const abertos = () => aberturas.mock.calls.filter((c) => c.arguments[0] === grande).map((c) => c.result);
    const fechados = () => new Set<unknown>(fechamentos.mock.calls.map((c) => c.arguments[0]));
    const cortes = () => linhas.filter((l) => l.includes(`outbox: ${tamanho} bytes, cortado`)).length;
    for (let i = 0; i < 200; i++) {
      const fim = fechados();
      if (abertos().every((fd) => fim.has(fd)) && cortes() === abertos().length) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.fail('arquivo continuou aberto depois do corte');
  };
  const tres = [await puxa(), await puxa(), await puxa()];
  assert.deepStrictEqual(tres.map((p) => p.status), [200, 200, 200]);
  assert.strictEqual((await fetch(url)).status, 503);
  for (const { pedido } of tres) pedido.destroy();
  await todosFechados();
  const depois = await puxa();
  assert.strictEqual(depois.status, 200);
  depois.pedido.destroy();
  await todosFechados();
  assert.strictEqual(linhas.some((l) => l.includes('grande.bin')), false);
});

test('POST /api/widgets/touchpad recusa ações inválidas antes de mover o mouse e não grava nada no log', async () => {
  const invalidos = [
    {},
    { actions: 'x' },
    { actions: [{ op: 'move', dx: 1.5, dy: 0 }] },
    { actions: [{ op: 'move', dx: 501, dy: 0 }] },
    { actions: [{ op: 'click', button: 'middle' }] },
    { actions: Array.from({ length: 51 }, () => ({ op: 'scroll', dy: 1 })) },
  ];
  const originalLog = console.log;
  const originalError = console.error;
  const linhas: string[] = [];
  console.log = (...args: unknown[]) => {
    linhas.push(args.map(String).join(' '));
  };
  console.error = (...args: unknown[]) => {
    linhas.push(args.map(String).join(' '));
  };
  try {
    for (const corpo of invalidos) {
      const res = await api('/api/widgets/touchpad', { method: 'POST', body: JSON.stringify(corpo) });
      assert.strictEqual(res.status, 400, JSON.stringify(corpo).slice(0, 60));
      assert.ok(typeof (await res.json()).error === 'string');
    }
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
  assert.ok(!linhas.some((l) => l.includes('touchpad')));
});

test('POST /api/widgets/brightness recusa monitor e nivel invalidos antes de tocar no PC', async () => {
  const invalidos = [
    { index: -1, level: 50 },
    { index: '0', level: 50 },
    { index: 0.5, level: 50 },
    { index: 0 },
    { index: 0, level: 101 },
    { index: 0, level: -1 },
    { index: 0, level: 50.5 },
    { index: 0, level: '50' },
  ];
  for (const corpo of invalidos) {
    const res = await api('/api/widgets/brightness', { method: 'POST', body: JSON.stringify(corpo) });
    assert.strictEqual(res.status, 400, JSON.stringify(corpo));
    assert.ok(typeof (await res.json()).error === 'string');
  }
});

test('GET /api/backups lista as copias; restore recusa data invalida e copia inexistente, e volta a copia', async () => {
  const antiga = backupFileOf(tempFile, '2026-12-01');
  fs.mkdirSync(path.dirname(antiga), { recursive: true });
  fs.writeFileSync(antiga, JSON.stringify([{ id: 'velha', name: 'Antiga', kind: 'launcher', steps: [] }]));
  const lista = await (await api('/api/backups')).json();
  assert.deepStrictEqual(
    lista.find((c: { date: string }) => c.date === '2026-12-01'),
    { date: '2026-12-01', buttons: 1 }
  );
  const invalida = await api('/api/backups/restore', { method: 'POST', body: JSON.stringify({ date: '../../etc' }) });
  assert.strictEqual(invalida.status, 400);
  const inexistente = await api('/api/backups/restore', { method: 'POST', body: JSON.stringify({ date: '2026-12-02' }) });
  assert.strictEqual(inexistente.status, 404);
  const ok = await api('/api/backups/restore', { method: 'POST', body: JSON.stringify({ date: '2026-12-01' }) });
  assert.strictEqual(ok.status, 200);
  const botoes = await (await api('/api/presets')).json();
  assert.deepStrictEqual(
    botoes.map((p: { id: string }) => p.id),
    ['velha']
  );
  assert.ok(fs.existsSync(path.join(backupDirOf(tempFile), 'antes-de-restaurar.json')));
});

const publicDir = path.join(import.meta.dirname, '..', 'public');

test('GET / devolve o HTML com os modulos na versao atual, sem cache', async () => {
  const version = publicVersion(publicDir);
  const res = await api('/');
  const html = await res.text();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers.get('cache-control'), 'no-cache');
  assert.match(res.headers.get('content-type') || '', /^text\/html; charset=utf-8/);
  assert.ok(html.includes(`<script type="module" src="/v/${version}/app.js"></script>`));
  assert.ok(html.includes(`href="/v/${version}/style.css"`));
  assert.strictEqual((await api('/index.html')).status, 200);
});

test('GET /config/ devolve o HTML do editor com o prefixo de versao', async () => {
  const version = publicVersion(publicDir);
  const html = await (await api('/config/')).text();
  assert.ok(html.includes(`<script type="module" src="/v/${version}/config/main.js"></script>`));
  assert.strictEqual((await api('/config/index.html')).status, 200);
});

test('GET /v/<versao atual>/modulo serve imutavel; versao antiga vem no-cache', async () => {
  const version = publicVersion(publicDir);
  const atual = await api(`/v/${version}/app.js`);
  assert.strictEqual(atual.status, 200);
  assert.strictEqual(atual.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.match(atual.headers.get('content-type') || '', /javascript/);

  const antiga = await api('/v/000000000000/app.js');
  assert.strictEqual(antiga.status, 200);
  assert.strictEqual(antiga.headers.get('cache-control'), 'no-cache');
});

test('GET /v/ recusa escapar de public/, pedidos de HTML e pastas', async () => {
  const version = publicVersion(publicDir);
  for (const caminho of [`/v/${version}/..%2fpackage.json`, `/v/${version}/%2e%2e%2fpackage.json`, `/v/${version}/config/index.html`, `/v/${version}/index.html`, `/v/${version}/config`, `/v/${version}/`]) {
    assert.strictEqual((await api(caminho)).status, 404, caminho);
  }
});

test('caminhos antigos sem versao continuam respondendo', async () => {
  const res = await api('/app.js');
  assert.strictEqual(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /javascript/);
});

test('POST e PUT recusam horário automático inválido', async () => {
  const invalidos = [
    { time: '9:00', days: [1] },
    { time: '09:00', days: [] },
    { time: '09:00', days: [7] },
    { time: '09:00', days: [1, 1] },
  ];
  for (const schedule of invalidos) {
    const criar = await api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Horario errado', steps: [], schedule }) });
    assert.strictEqual(criar.status, 400, JSON.stringify(schedule));
  }

  const created = await (await api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Horario', steps: [] }) })).json();
  const editar = await api(`/api/presets/${created.id}`, { method: 'PUT', body: JSON.stringify({ schedule: { time: '25:00', days: [1] } }) });
  assert.strictEqual(editar.status, 400);
  const limpar = await api(`/api/presets/${created.id}`, { method: 'PUT', body: JSON.stringify({ schedule: null }) });
  assert.strictEqual(limpar.status, 200);
  await api(`/api/presets/${created.id}`, { method: 'DELETE' });
});

test('horário automático e Energia não combinam, nos dois sentidos', async () => {
  const comEnergia = await api('/api/presets', {
    method: 'POST',
    body: JSON.stringify({ name: 'Energia com horario', steps: [{ type: 'power', action: 'lock' }], schedule: { time: '09:00', days: [1] } }),
  });
  assert.strictEqual(comEnergia.status, 400);
  assert.strictEqual((await comEnergia.json()).error, 'Botões com Energia não podem ter horário automático.');

  const agendado = await (
    await api('/api/presets', { method: 'POST', body: JSON.stringify({ name: 'Horario sem energia', steps: [], schedule: { time: '09:00', days: [1] } }) })
  ).json();
  const comHorario = await api(`/api/presets/${agendado.id}`, {
    method: 'PUT',
    body: JSON.stringify({ steps: [{ type: 'power', action: 'lock' }] }),
  });
  assert.strictEqual(comHorario.status, 400);
  assert.strictEqual((await comHorario.json()).error, 'Botões com Energia não podem ter horário automático.');
  await api(`/api/presets/${agendado.id}`, { method: 'DELETE' });
});

async function novaPasta(name: string): Promise<{ id: string }> {
  return (await api('/api/presets', { method: 'POST', body: JSON.stringify({ name, kind: 'folder', parentId: null }) })).json();
}

test('POST /api/presets/import acrescenta na pasta com ids novos, sem schedule e parentId refeito', async () => {
  const destino = await novaPasta('Destino do import');
  const res = await api('/api/presets/import', {
    method: 'POST',
    body: JSON.stringify({
      parentId: destino.id,
      presets: [
        { id: 'raiz', name: 'Pasta importada', kind: 'folder', parentId: null },
        { id: 'filho', name: 'Filho importado', kind: 'launcher', parentId: 'raiz', schedule: { time: '09:00', days: [1] } },
      ],
    }),
  });
  assert.strictEqual(res.status, 200);
  const { count, ids } = await res.json();
  assert.strictEqual(count, 2);
  const list: Preset[] = await (await api('/api/presets')).json();
  const pasta = list.find((p) => p.name === 'Pasta importada')!;
  const filho = list.find((p) => p.name === 'Filho importado')!;
  assert.deepStrictEqual(ids, [pasta.id, filho.id]);
  assert.notStrictEqual(pasta.id, 'raiz');
  assert.strictEqual(pasta.parentId, destino.id);
  assert.strictEqual(filho.parentId, pasta.id);
  assert.strictEqual(filho.schedule, undefined);
});

test('POST /api/presets/import recusa o arquivo inteiro quando um item é inválido e não grava nada', async () => {
  const antes = await (await api('/api/presets')).json();
  const destino = await novaPasta('Destino com erro');
  const res = await api('/api/presets/import', {
    method: 'POST',
    body: JSON.stringify({
      parentId: destino.id,
      presets: [
        { id: 'ok', name: 'Botão bom', kind: 'launcher', parentId: null },
        { id: 'ruim', name: 'Botão ruim', kind: 'launcher', parentId: null, steps: [{ type: 'text', text: '' }] },
      ],
    }),
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /Botão ruim/);
  const depois = await (await api('/api/presets')).json();
  assert.deepStrictEqual(depois, [...antes, destino]);
});

test('o log do import nao mostra o texto digitado dos botões importados', async () => {
  const destino = await novaPasta('Destino de log');
  const original = console.log;
  const linhas: string[] = [];
  console.log = (...args: unknown[]) => {
    linhas.push(args.map(String).join(' '));
  };
  try {
    await api('/api/presets/import', {
      method: 'POST',
      body: JSON.stringify({ parentId: destino.id, presets: [{ id: 'sig', name: 'Sigiloso', kind: 'launcher', parentId: null, steps: [{ type: 'text', text: 'segredo-do-import' }] }] }),
    });
  } finally {
    console.log = original;
  }
  assert.ok(linhas.some((l) => l.includes('[texto oculto]')));
  assert.ok(!linhas.some((l) => l.includes('segredo-do-import')));
});

test('POST /api/presets/import recusa destino inexistente, ciclo e mais de 500 itens', async () => {
  const destino = await novaPasta('Destino de limite');
  const semDestino = await api('/api/presets/import', { method: 'POST', body: JSON.stringify({ parentId: 'nao-existe', presets: [] }) });
  assert.strictEqual(semDestino.status, 400);
  assert.strictEqual((await semDestino.json()).error, 'pasta de destino não existe');
  const ciclo = await api('/api/presets/import', {
    method: 'POST',
    body: JSON.stringify({
      parentId: destino.id,
      presets: [
        { id: 'a', name: 'A', kind: 'folder', parentId: 'b' },
        { id: 'b', name: 'B', kind: 'folder', parentId: 'a' },
      ],
    }),
  });
  assert.strictEqual(ciclo.status, 400);
  assert.match((await ciclo.json()).error, /ciclo/);
  const muitos = Array.from({ length: 501 }, (_, i) => ({ id: `n${i}`, name: `N${i}`, kind: 'launcher', parentId: null }));
  const limite = await api('/api/presets/import', { method: 'POST', body: JSON.stringify({ parentId: destino.id, presets: muitos }) });
  assert.strictEqual(limite.status, 400);
  assert.strictEqual((await limite.json()).error, 'no máximo 500 botões por importação');
});

test('cada kit pronto passa na validação do POST /api/presets/import', async () => {
  for (const kit of KITS) {
    const destino = await novaPasta(`Kit ${kit.id}`);
    const res = await api('/api/presets/import', { method: 'POST', body: JSON.stringify({ parentId: destino.id, presets: kitItems(kit, 'Pasta do kit') }) });
    assert.strictEqual(res.status, 200, kit.id);
  }
});

test('focar app inexistente responde 404', async () => {
  const res = await api('/api/apps/999999/focus', { method: 'POST' });
  assert.strictEqual(res.status, 404);
  assert.strictEqual((await res.json()).error, 'app não encontrado');
});

function fakeLrclib(t: { after: (fn: () => void) => void }, reply: () => Response | Promise<Response>): { calls: () => number } {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).startsWith(baseUrl)) return original(input, init);
    calls++;
    return reply();
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = original;
  });
  return { calls: () => calls };
}

test('GET /api/media/lyrics valida a música, busca no LRCLIB e guarda a resposta', async (t) => {
  const lrclib = fakeLrclib(t, () => new Response(JSON.stringify({ plainLyrics: 'Letra de teste' }), { headers: { 'Content-Type': 'application/json' } }));
  assert.strictEqual((await api('/api/media/lyrics?title=&artist=Banda')).status, 400);
  const res = await api('/api/media/lyrics?title=Musica%20de%20teste&artist=Banda%20teste&duration=120');
  assert.deepStrictEqual(await res.json(), { synced: null, plain: 'Letra de teste' });
  await api('/api/media/lyrics?title=Musica%20de%20teste&artist=Banda%20teste&duration=120');
  assert.strictEqual(lrclib.calls(), 1);
});

test('GET /api/media/lyrics responde 502 com frase própria quando o LRCLIB não responde', async (t) => {
  fakeLrclib(t, () => {
    throw new Error('sem internet');
  });
  const res = await api('/api/media/lyrics?title=Outra%20musica%20de%20teste&artist=Banda');
  assert.strictEqual(res.status, 502);
  assert.strictEqual((await res.json()).error, 'Não consegui buscar a letra agora.');
});
