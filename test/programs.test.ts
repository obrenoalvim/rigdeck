import test from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseProgramsOutput } from '../src/lib/programs.js';

function atalhos(raiz: string) {
  for (const arquivo of ['atalho-raiz.lnk', 'Maiusculo.LNK', 'zeta.lnk', 'nao-atalho.txt', 'oculto.lnk']) {
    fs.writeFileSync(path.join(raiz, arquivo), '');
  }
  for (const pasta of ['sub', 'sub/sub2', 'pasta-oculta']) fs.mkdirSync(path.join(raiz, pasta), { recursive: true });
  for (const arquivo of ['sub/atalho-sub.lnk', 'sub/a-antes.lnk', 'sub/sub2/atalho-sub2.lnk', 'pasta-oculta/escondido.lnk']) {
    fs.writeFileSync(path.join(raiz, arquivo), '');
  }
  execFileSync('attrib', ['+h', path.join(raiz, 'oculto.lnk')]);
  execFileSync('attrib', ['+h', path.join(raiz, 'pasta-oculta')]);
}

function psSaida(comando: string): string[] {
  return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', comando], { encoding: 'utf8', stdio: 'pipe' })
    .split(/\r?\n/)
    .filter(Boolean);
}

test('varredura de atalhos devolve os mesmos caminhos, na mesma ordem, do Get-ChildItem recursivo', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-atalhos-'));
  try {
    atalhos(raiz);
    const origem = path.resolve('scripts/shortcut-scan.ps1').replaceAll("'", "''");
    const alvo = raiz.replaceAll("'", "''");
    const nova = psSaida(`. '${origem}'; [ShortcutScan]::Find([string[]]@('${alvo}'))`);
    const antiga = psSaida(`Get-ChildItem -LiteralPath '${alvo}' -Filter *.lnk -Recurse -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }`);
    assert.ok(antiga.length > 0);
    assert.deepStrictEqual(nova, antiga);
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});

test('normaliza objeto unico em array de 1', () => {
  const out = parseProgramsOutput('{"name":"Discord","target":"C:\\\\Discord\\\\Discord.exe"}');
  assert.deepStrictEqual(out, [{ name: 'Discord', target: 'C:\\Discord\\Discord.exe' }]);
});

test('mantem array quando ja e array', () => {
  const out = parseProgramsOutput('[{"name":"Discord","target":"C:\\\\a.exe"},{"name":"Steam","target":"C:\\\\b.exe"}]');
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[1].name, 'Steam');
});

test('string vazia retorna array vazio', () => {
  assert.deepStrictEqual(parseProgramsOutput(''), []);
});
