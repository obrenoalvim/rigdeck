import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const fsFolderDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-fsfolder-'));
fs.writeFileSync(path.join(fsFolderDir, 'nota.txt'), 'oi');
fs.mkdirSync(path.join(fsFolderDir, 'sub'));

const tempFile = path.join(os.tmpdir(), `server-test-presets-${Date.now()}.json`);
process.env.PRESETS_FILE = tempFile;
const eqPresetsTempFile = path.join(os.tmpdir(), `server-test-eq-presets-${Date.now()}.json`);
process.env.EQ_PRESETS_FILE = eqPresetsTempFile;
const eqRulesTempFile = path.join(os.tmpdir(), `server-test-eq-rules-${Date.now()}.json`);
process.env.EQ_RULES_FILE = eqRulesTempFile;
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
  fs.rmSync(tempFile, { force: true });
  fs.rmSync(eqPresetsTempFile, { force: true });
  fs.rmSync(eqRulesTempFile, { force: true });
  fs.rmSync(fsFolderDir, { recursive: true, force: true });
});

async function api(pathName: string, opts?: RequestInit): Promise<Response> {
  return fetch(baseUrl + pathName, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
}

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

test('POST /api/import substitui a lista inteira; rejeita corpo que nao e array', async () => {
  const bad = await api('/api/import', { method: 'POST', body: JSON.stringify({ not: 'array' }) });
  assert.strictEqual(bad.status, 400);

  const novos = [{ id: 'a', name: 'Importado', steps: [] }];
  const ok = await api('/api/import', { method: 'POST', body: JSON.stringify(novos) });
  assert.strictEqual(ok.status, 200);

  const list = await (await api('/api/presets')).json();
  assert.deepStrictEqual(list, novos);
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

test('POST /api/fs/kill 400 sem path', async () => {
  const res = await api('/api/fs/kill', { method: 'POST', body: JSON.stringify({}) });
  assert.strictEqual(res.status, 400);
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
