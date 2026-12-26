import test from 'node:test';
import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-icon-cache-'));
process.env.ICON_CACHE_DIR = cacheDir;

const { lookupIcon, cacheKeyFor } = await import('../src/lib/icon-fetch.js');

test.after(() => {
  fs.rmSync(cacheDir, { recursive: true, force: true });
});

test('lookupIcon respeita negative-cache sem precisar de rede', async (t) => {
  const key = cacheKeyFor('Jogo Que Nao Existe De Verdade', null);
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, 'index.json'), JSON.stringify({ [key]: null }));

  const get = t.mock.method(https, 'get', () => {
    throw new Error('rede bloqueada no teste');
  });
  const result = await lookupIcon('Jogo Que Nao Existe De Verdade', null);
  assert.strictEqual(result, null);
  assert.strictEqual(get.mock.callCount(), 0);
});

test('lookupIcon retorna o caminho do arquivo ja cacheado sem bater rede', async () => {
  const key = cacheKeyFor('Jogo Cacheado', 'target-x');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, `${key}.jpg`), 'fake-jpg-bytes');
  fs.writeFileSync(path.join(cacheDir, 'index.json'), JSON.stringify({ [key]: `${key}.jpg` }));

  const result = await lookupIcon('Jogo Cacheado', 'target-x');
  assert.strictEqual(result, path.join(cacheDir, `${key}.jpg`));
});

test('lookupIcon desiste quando o Steam fica mudo, em vez de ficar preso para sempre', async (t) => {
  const pedido = new EventEmitter() as EventEmitter & { destroy: (err: Error) => void };
  pedido.destroy = (err) => pedido.emit('error', err);
  t.mock.method(https, 'get', () => pedido as never);
  const pending = lookupIcon('Jogo Sem Resposta Do Steam', null);
  pedido.emit('timeout');
  const resultado = await Promise.race([pending, new Promise((resolve) => setTimeout(() => resolve('preso'), 1000))]);
  assert.strictEqual(resultado, null);
});

test('cacheKeyFor prioriza target sobre name (games com mesmo nome, targets diferentes nao colidem)', () => {
  const a = cacheKeyFor('Mesmo Nome', 'target-a');
  const b = cacheKeyFor('Mesmo Nome', 'target-b');
  assert.notStrictEqual(a, b);
});

test('lookupIcon guarda o resultado de todos os ícones buscados ao mesmo tempo', async (t) => {
  fs.writeFileSync(path.join(cacheDir, 'index.json'), '{}');
  t.mock.method(https, 'get', (_url: string, _options: unknown, onResponse: (res: unknown) => void) => {
    const res = Object.assign(new EventEmitter(), { statusCode: 200, headers: {} });
    setImmediate(() => {
      onResponse(res);
      res.emit('data', '{"items":[]}');
      res.emit('end');
    });
    return new EventEmitter() as never;
  });
  await Promise.all([lookupIcon('Jogo A', null), lookupIcon('Jogo B', null), lookupIcon('Jogo C', null)]);
  const index = JSON.parse(fs.readFileSync(path.join(cacheDir, 'index.json'), 'utf8'));
  assert.deepEqual(Object.keys(index).sort(), ['Jogo A', 'Jogo B', 'Jogo C'].map((name) => cacheKeyFor(name, null)).sort());
});

test('lookupIcon acha a capa de jogo novo, que a Steam não serve mais no endereço antigo', async (t) => {
  const atual = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3764200/abc/header.jpg';
  t.mock.method(https, 'get', (url: string, _options: unknown, onResponse: (res: unknown) => void) => {
    const corpo = url.includes('storesearch')
      ? '{"items":[{"type":"app","id":1}]}'
      : url.includes('appdetails?filters=basic&appids=3764200')
        ? JSON.stringify({ 3764200: { success: true, data: { header_image: atual } } })
        : url === atual
          ? 'capa'
          : null;
    const res = Object.assign(Readable.from(corpo === null ? [] : [corpo]), { statusCode: corpo === null ? 404 : 200, headers: {} });
    setImmediate(() => onResponse(res));
    return new EventEmitter() as never;
  });
  const arquivo = await lookupIcon('Jogo Novo', 'steam://rungameid/3764200');
  assert.ok(arquivo);
  assert.strictEqual(fs.readFileSync(arquivo, 'utf8'), 'capa');
});
