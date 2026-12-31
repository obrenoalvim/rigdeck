import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { isLocalHost, isSameOrigin, parseAllowedHosts } from '../src/lib/origin.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-origin-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
process.env.APPROVALS_FILE = path.join(dir, 'aparelhos.json');
process.env.NODE_ENV = 'test';
const { app } = await import('../src/server.js');

test('isLocalHost aceita ip, nome da máquina e sufixo de rede local', () => {
  for (const host of ['localhost:4321', '127.0.0.1:4321', '192.168.0.10:4321', '[::1]:4321', 'meu-pc:4321', 'meu-pc.local', 'pc.rede.ts.net', undefined]) {
    assert.strictEqual(isLocalHost(host), true, String(host));
  }
});

test('isLocalHost recusa domínio público, mesmo que aponte para o PC', () => {
  for (const host of ['evil.example.com:4321', '127.0.0.1.example.com', 'local.example.com', 'a b']) {
    assert.strictEqual(isLocalHost(host), false, host);
  }
  assert.strictEqual(isLocalHost('deck.example.com', parseAllowedHosts(' Deck.example.com , ')), true);
});

test('isSameOrigin só aceita a própria página ou domínio liberado', () => {
  assert.strictEqual(isSameOrigin(undefined, 'localhost:4321'), true);
  assert.strictEqual(isSameOrigin('http://192.168.0.10:4321', '192.168.0.10:4321'), true);
  assert.strictEqual(isSameOrigin('https://deck.example.com', 'deck.example.com'), true);
  assert.strictEqual(isSameOrigin('https://deck.example.com', '127.0.0.1:4321', ['deck.example.com']), true);
  assert.strictEqual(isSameOrigin('https://example.com', 'localhost:4321'), false);
  assert.strictEqual(isSameOrigin('http://localhost:3000', 'localhost:4321'), false);
  assert.strictEqual(isSameOrigin('null', 'localhost:4321'), false);
});

test('o servidor barra outro site e domínio que aponta para o PC', async () => {
  const inject = (headers: http.OutgoingHttpHeaders, method: 'GET' | 'POST' = 'GET') =>
    app.inject({ method, url: '/api/version', headers: headers as Record<string, string> }).then((r) => r.statusCode);
  assert.strictEqual(await inject({ host: 'localhost:4321' }), 200);
  assert.strictEqual(await inject({ host: 'evil.example.com:4321' }), 403);
  assert.strictEqual(await inject({ host: 'localhost:4321', origin: 'https://example.com' }, 'POST'), 403);
  assert.strictEqual(await inject({ host: 'localhost:4321', origin: 'http://localhost:4321' }), 200);
  await app.close();
});
