import test from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseProgramsOutput } from '../src/lib/programs.js';

const SCRIPTS = path.resolve('scripts');
const WHERE = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'where.exe');

function psTexto(valor: string): string {
  return valor.replaceAll("'", "''");
}

function ambiente(trocas: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [chave, valor] of Object.entries(process.env)) {
    if (!Object.keys(trocas).some((t) => t.toUpperCase() === chave.toUpperCase())) env[chave] = valor;
  }
  return { ...env, ...trocas };
}

function rodaPs(script: string, args: string[], env?: NodeJS.ProcessEnv): string {
  return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(SCRIPTS, script), ...args], {
    encoding: 'utf8',
    stdio: 'pipe',
    env,
  });
}

function pastaComColchetes(raiz: string): string {
  const pasta = path.join(raiz, 'Jogo [v1.2]');
  fs.mkdirSync(pasta, { recursive: true });
  return pasta;
}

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

test('programa com exe em pasta com colchetes aparece na lista de programas', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-colchetes-'));
  try {
    const exe = path.join(pastaComColchetes(raiz), 'jogo.exe');
    fs.copyFileSync(WHERE, exe);
    const nome = `Atalho Colchetes ${Date.now()}`;
    const menu = path.join(raiz, 'ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    fs.mkdirSync(menu, { recursive: true });
    const lnk = path.join(menu, `${nome}.lnk`);
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
      `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${psTexto(lnk)}'); $s.TargetPath = '${psTexto(exe)}'; $s.Save()`], { stdio: 'pipe' });
    const env = ambiente({
      ProgramData: path.join(raiz, 'ProgramData'),
      APPDATA: path.join(raiz, 'AppData'),
      USERPROFILE: path.join(raiz, 'Usuario'),
    });
    const programas = [JSON.parse(rodaPs('get-programs.ps1', [], env).trim())].flat();
    assert.ok(programas.some((p) => p.name === nome && p.target.endsWith('Jogo [v1.2]\\jogo.exe')), JSON.stringify(programas));
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});

test('ícone de programa em pasta com colchetes é extraído', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-colchetes-'));
  try {
    const exe = path.join(pastaComColchetes(raiz), 'jogo.exe');
    fs.copyFileSync(WHERE, exe);
    assert.match(rodaPs('get-icon.ps1', ['-Path', exe]).trim(), /^[A-Za-z0-9+/]+=*$/);
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});

test('som em pasta com colchetes não responde arquivo não encontrado', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-colchetes-'));
  try {
    const wav = path.join(pastaComColchetes(raiz), 'som.wav');
    fs.writeFileSync(wav, 'texto qualquer');
    const resposta = JSON.parse(rodaPs('play-sound.ps1', ['-Path', wav]).trim());
    assert.notStrictEqual(resposta.error, 'arquivo nao encontrado');
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});
