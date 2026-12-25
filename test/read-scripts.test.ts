import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

test('ler a janela ativa duas vezes na mesma sessao devolve o formato e nao acusa erro', () => {
  const script = path.resolve('scripts/get-foreground-process.ps1').replaceAll("'", "''");
  const res = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `& '${script}'; & '${script}'`], {
    encoding: 'utf8',
  });
  assert.equal(res.stderr.trim(), '');
  const linhas = res.stdout.trim().split(/\r?\n/);
  assert.equal(linhas.length, 2);
  for (const linha of linhas) {
    const out = JSON.parse(linha);
    assert.equal(out.ok, true);
    assert.ok('processName' in out);
  }
});
