import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { clipboardHandler, clipboardReply, readClipboardText, type ClipboardScriptOutput } from '../src/lib/clipboard.js';

const MAX = 10;

test('clipboardReply devolve texto, vazio, protegido e texto cortado no limite', () => {
  assert.deepEqual(clipboardReply({ ok: true, text: 'oi' }, MAX), { ok: true, text: 'oi', truncated: false });
  assert.deepEqual(clipboardReply({ ok: true, text: '' }, MAX), { ok: true, text: '' });
  assert.deepEqual(clipboardReply({ ok: true, text: 'segredo', protected: true }, MAX), { ok: false, protected: true });
  assert.deepEqual(clipboardReply({ ok: true, text: 'a'.repeat(15) }, MAX), { ok: true, text: 'a'.repeat(MAX), truncated: true });
});

test('clipboardReply trata área ocupada e falha de leitura como erro em português', () => {
  const ocupada = clipboardReply({ ok: false, busy: true }, MAX);
  assert.ok('error' in ocupada && ocupada.error.includes('ocupada'));
  const falha = clipboardReply({ ok: false, error: 'qualquer coisa' }, MAX);
  assert.ok('error' in falha && falha.error.includes('Não foi possível ler'));
});

test('readClipboardText tenta de novo quando a área está ocupada, no máximo 3 vezes', async () => {
  let calls = 0;
  const sempreOcupada = async (): Promise<ClipboardScriptOutput> => {
    calls++;
    return { ok: false, busy: true };
  };
  const desistiu = await readClipboardText(sempreOcupada, MAX);
  assert.equal(calls, 3);
  assert.ok('error' in desistiu);

  calls = 0;
  const liberaNaSegunda = async (): Promise<ClipboardScriptOutput> => {
    calls++;
    return calls < 2 ? { ok: false, busy: true } : { ok: true, text: 'oi' };
  };
  assert.deepEqual(await readClipboardText(liberaNaSegunda, MAX), { ok: true, text: 'oi', truncated: false });
  assert.equal(calls, 2);
});

test('POST /api/widgets/clipboard responde sem cache, cortado ou protegido, e nunca loga o texto', async () => {
  const linhas: string[] = [];
  const { log, error } = console;
  console.log = (...args: unknown[]) => linhas.push(args.map(String).join(' '));
  console.error = (...args: unknown[]) => linhas.push(args.map(String).join(' '));
  const app = Fastify();
  try {
    app.post('/api/widgets/clipboard', clipboardHandler(async () => ({ ok: true, text: 'segredo-copiado-no-pc' }), MAX));
    const cortado = await app.inject({ method: 'POST', url: '/api/widgets/clipboard' });
    assert.equal(cortado.statusCode, 200);
    assert.equal(cortado.headers['cache-control'], 'no-store');
    assert.deepEqual(cortado.json(), { ok: true, text: 'segredo-co', truncated: true });

    const app2 = Fastify();
    app2.post('/api/widgets/clipboard', clipboardHandler(async () => ({ ok: true, text: 'senha-123', protected: true }), MAX));
    const protegido = await app2.inject({ method: 'POST', url: '/api/widgets/clipboard' });
    assert.deepEqual(protegido.json(), { ok: false, protected: true });
    await app2.close();

    const app3 = Fastify();
    app3.post('/api/widgets/clipboard', clipboardHandler(async () => { throw new Error('falha de script'); }, MAX));
    const falhou = await app3.inject({ method: 'POST', url: '/api/widgets/clipboard' });
    assert.equal(falhou.statusCode, 500);
    assert.equal(falhou.headers['cache-control'], 'no-store');
    await app3.close();
  } finally {
    console.log = log;
    console.error = error;
    await app.close();
  }
  assert.ok(linhas.some((l) => l.includes('falha de script')));
  assert.ok(!linhas.some((l) => l.includes('segredo-copiado') || l.includes('senha-123')));
});
