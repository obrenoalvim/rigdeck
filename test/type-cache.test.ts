import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const pastaCache = path.resolve('scripts', 'type-cache');
const cacheExistia = fs.existsSync(pastaCache);
const pastaTeste = fs.mkdtempSync(path.resolve('scripts', 'type-cache-teste-'));
fs.copyFileSync(path.resolve('scripts', 'type-cache.ps1'), path.join(pastaTeste, 'type-cache.ps1'));

function codigo(valor: number): string {
  return `using System; public static class TypeCacheTeste { public static int Valor() { return ${valor}; } }`;
}

function dllDe(valor: number): string {
  const hash = createHash('sha256').update(codigo(valor), 'utf8').digest('hex').slice(0, 16).toUpperCase();
  return path.join(pastaCache, `${hash}.dll`);
}

function rodar(valor: number): string {
  const driver = path.join(pastaTeste, 'driver.ps1');
  fs.writeFileSync(driver, [
    '. "$PSScriptRoot\\type-cache.ps1"',
    "Import-CachedType @'",
    codigo(valor),
    "'@",
    '[TypeCacheTeste]::Valor()',
  ].join('\r\n'));
  return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', driver], { encoding: 'utf8' }).trim();
}

test.after(() => {
  fs.rmSync(pastaTeste, { recursive: true, force: true });
  if (cacheExistia) {
    for (const valor of [42, 43, 7]) fs.rmSync(dllDe(valor), { force: true });
  } else {
    fs.rmSync(pastaCache, { recursive: true, force: true });
  }
});

test('primeira chamada compila uma DLL e o tipo funciona', () => {
  assert.equal(fs.existsSync(dllDe(42)), false);
  assert.equal(rodar(42), '42');
  assert.equal(fs.existsSync(dllDe(42)), true);
});

test('segunda chamada usa a DLL pronta e não a recompila', () => {
  const antes = fs.statSync(dllDe(42)).mtimeMs;
  assert.equal(rodar(42), '42');
  assert.equal(fs.statSync(dllDe(42)).mtimeMs, antes);
});

test('código diferente cria outra DLL', () => {
  assert.equal(rodar(43), '43');
  assert.notEqual(dllDe(43), dllDe(42));
  assert.equal(fs.existsSync(dllDe(43)), true);
});

test('DLL trocada por arquivo vazio ainda entrega o tipo funcionando', () => {
  assert.equal(rodar(7), '7');
  fs.writeFileSync(dllDe(7), Buffer.alloc(0));
  assert.equal(rodar(7), '7');
});
