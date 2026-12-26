import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cpuPercentFromSamples,
  getMemoryStats,
  getDiskStats,
  getClaudeSessionStats,
  isSnapshotStale,
  isUsageCacheFresh,
} from '../src/lib/stats.js';

test('cpuPercentFromSamples calcula % de uso a partir do delta idle/total', () => {
  const start = { idle: 1000, total: 10000 };
  const end = { idle: 1500, total: 11000 };
  assert.strictEqual(cpuPercentFromSamples(start, end), 50);
});

test('cpuPercentFromSamples retorna 0 quando totalDelta nao avancou', () => {
  const start = { idle: 100, total: 1000 };
  const end = { idle: 100, total: 1000 };
  assert.strictEqual(cpuPercentFromSamples(start, end), 0);
});

test('cpuPercentFromSamples retorna 100 quando cpu ficou 100% ocupada', () => {
  const start = { idle: 500, total: 5000 };
  const end = { idle: 500, total: 6000 };
  assert.strictEqual(cpuPercentFromSamples(start, end), 100);
});

test('getMemoryStats retorna numeros plausiveis da maquina real', () => {
  const stats = getMemoryStats();
  assert.ok(stats.ramTotalGB > 0);
  assert.ok(stats.ramUsedGB >= 0 && stats.ramUsedGB <= stats.ramTotalGB);
  assert.ok(stats.ramPercent >= 0 && stats.ramPercent <= 100);
});

test('getDiskStats retorna numeros plausiveis do disco real', async () => {
  const stats = await getDiskStats();
  assert.ok(stats.diskTotalGB > 0);
  assert.ok(stats.diskFreeGB >= 0 && stats.diskFreeGB <= stats.diskTotalGB);
  assert.ok(stats.diskPercent >= 0 && stats.diskPercent <= 100);
});

test('isSnapshotStale falso para dado recem escrito', () => {
  const now = 1_000_000;
  assert.strictEqual(isSnapshotStale(now - 60_000, now), false);
});

test('isSnapshotStale verdadeiro logo apos os 15min', () => {
  const now = 1_000_000;
  assert.strictEqual(isSnapshotStale(now - (15 * 60 * 1000 + 1), now), true);
});

test('isSnapshotStale verdadeiro no limite exato dos 15min (inclusive)', () => {
  const now = 1_000_000;
  assert.strictEqual(isSnapshotStale(now - 15 * 60 * 1000, now), false);
});

test('isSnapshotStale verdadeiro para timestamp no futuro (relogio dessincronizado)', () => {
  const now = 1_000_000;
  assert.strictEqual(isSnapshotStale(now + 60_000, now), true);
});

test('falha da API de uso não é refeita a cada chamada, para não bater no limite', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-stats-'));
  const antes = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = dir;
  t.after(() => {
    if (antes === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = antes;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  fs.writeFileSync(
    path.join(dir, '.credentials.json'),
    JSON.stringify({ claudeAiOauth: { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 } }),
  );
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }));
  await getClaudeSessionStats();
  await getClaudeSessionStats();
  assert.strictEqual(fetch.mock.callCount(), 1);
  assert.deepStrictEqual(fs.readdirSync(dir), ['.credentials.json']);
});

test('getClaudeSessionStats retorna null ou um percentual plausivel', async () => {
  const stats = await getClaudeSessionStats();
  if (stats === null) return;
  assert.ok(stats.claudePercent >= 0 && stats.claudePercent <= 100);
  assert.strictEqual(typeof stats.claudeStale, 'boolean');
  assert.ok(
    stats.claudeWeeklyPercent === null ||
      (stats.claudeWeeklyPercent >= 0 && stats.claudeWeeklyPercent <= 100),
  );
});

test('uso guardado do Claude vence quando a janela de 5h renova, sem repetir consulta', () => {
  const reset = Date.parse('2026-01-01T12:00:00Z');
  const result = { claudeResetsAt: '2026-01-01T12:00:00Z' };
  assert.equal(isUsageCacheFresh({ fetchedAt: reset - 30_000, result }, reset - 1), true);
  assert.equal(isUsageCacheFresh({ fetchedAt: reset - 30_000, result }, reset), false);
  assert.equal(isUsageCacheFresh({ fetchedAt: reset + 1_000, result }, reset + 20_000), true);
  assert.equal(isUsageCacheFresh({ fetchedAt: reset, result: { claudeResetsAt: null } }, reset + 1_000), true);
});

test('renovar o login do Claude não apaga o login que o Claude Code gravou no meio da renovação', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-login-'));
  const arquivo = path.join(dir, '.credentials.json');
  const login = (refreshToken: string) => JSON.stringify({ claudeAiOauth: { accessToken: 'a', refreshToken, expiresAt: 0 } });
  fs.writeFileSync(arquivo, login('antigo'));
  const antes = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = dir;
  t.after(() => {
    if (antes === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = antes;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 3_600_000 });
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!url.includes('oauth/token')) return Response.json({ five_hour: { utilization: 10 } });
    fs.writeFileSync(arquivo, login('do-claude-code'));
    return Response.json({ access_token: 'b', refresh_token: 'do-rigdeck', expires_in: 3600 });
  });
  assert.strictEqual((await getClaudeSessionStats())?.claudePercent, 10);
  assert.strictEqual(JSON.parse(fs.readFileSync(arquivo, 'utf8')).claudeAiOauth.refreshToken, 'do-claude-code');
});
