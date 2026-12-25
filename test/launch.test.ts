import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../src/lib/launch.js';

test('falha ao abrir endereço oculto não vai para o log', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const url = 'https://exemplo.com/segredo';
  launch(url, true, async () => {
    throw new Error(`não abriu ${url}`);
  });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(log.mock.callCount(), 1);
  assert.ok(!log.mock.calls[0].arguments.join(' ').includes('segredo'));
});

test('atalho abre na própria pasta e sem herdar o ambiente do servidor', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck ação & '));
  t.after(() => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const bat = path.join(dir, 'abrir.bat');
  fs.writeFileSync(path.join(dir, 'ajudante.cmd'), '@echo achou> ajudante.txt\r\n');
  fs.writeFileSync(bat, '@echo off\r\ncall ajudante.cmd\r\necho [%RIGDECK_VAZOU%]> env.txt\r\nren env.txt pronto.txt\r\nexit\r\n');
  process.env.NoDefaultCurrentDirectoryInExePath = '1';
  process.env.RIGDECK_VAZOU = 'sim';

  launch(bat);

  const done = path.join(dir, 'pronto.txt');
  for (let i = 0; i < 100 && !fs.existsSync(done); i++) await new Promise((r) => setTimeout(r, 150));
  assert.strictEqual(fs.readFileSync(done, 'utf8').trim(), '[]');
  assert.ok(fs.existsSync(path.join(dir, 'ajudante.txt')));
});
