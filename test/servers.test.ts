import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkKill, createServersReader, parseKill, parseScan, serverRows, serversDeps, type Scan } from '../src/lib/servers.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-servers-'));
process.env.APPROVALS_FILE = path.join(dir, 'aparelhos.json');
process.env.NODE_ENV = 'test';
const { app } = await import('../src/server.js');
test.after(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const DONO = 'PC-EXEMPLO\\usuario';
const WINDOWS = 'C:\\Windows';

function processo(over: Record<string, unknown> = {}) {
  return {
    port: 3000,
    address: '127.0.0.1',
    pid: 100,
    name: 'node',
    started: '133000000000000000',
    path: 'C:\\Projetos\\app\\node.exe',
    user: DONO,
    session: 1,
    ...over,
  };
}

function texto(listeners: unknown, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ me: { user: DONO, session: 1 }, windows: WINDOWS, ancestors: [900, 800], listeners, ...extra });
}

function scanDe(...listeners: Record<string, unknown>[]): Scan {
  return parseScan(texto(listeners));
}

test('lê a saída do script, com lista ou objeto único, e devolve vazio sem saída', () => {
  const scan = parseScan(texto([processo()]));
  assert.deepEqual(scan.me, { user: DONO, session: 1 });
  assert.equal(scan.windows, WINDOWS);
  assert.deepEqual(scan.ancestors, [900, 800]);
  assert.equal(scan.listeners.length, 1);
  assert.equal(parseScan(texto(processo())).listeners.length, 1);
  assert.deepEqual(parseScan('').listeners, []);
});

test('escuta com porta ou início quebrados é descartada', () => {
  const scan = scanDe(processo({ started: 12 }), processo({ port: 'x' }), processo({ port: 4000 }));
  assert.deepEqual(scan.listeners.map((l) => l.port), [4000]);
});

test('IPv4 e IPv6 do mesmo processo na mesma porta aparecem uma vez, e a linha vai para a rede se um deles estiver aberto', () => {
  const scan = scanDe(processo({ address: '127.0.0.1' }), processo({ address: '::1' }), processo({ address: '::' }));
  const rows = serverRows(scan, false);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].network, true);
  const so = serverRows(scanDe(processo({ address: '127.0.0.1' }), processo({ address: '::1' })), false);
  assert.equal(so[0].network, false);
});

test('por padrão só mostra servidor do próprio usuário, na mesma sessão, fora da pasta do Windows, de 1024 para cima', () => {
  const scan = scanDe(
    processo({ port: 3000 }),
    processo({ port: 80, pid: 101 }),
    processo({ port: 3001, pid: 102, user: 'OUTRO\\pessoa' }),
    processo({ port: 3002, pid: 103, session: 0 }),
    processo({ port: 3003, pid: 104, path: 'C:\\Windows\\System32\\algo.exe' }),
  );
  assert.deepEqual(serverRows(scan, false).map((r) => r.port), [3000]);
  assert.deepEqual(serverRows(scan, true).map((r) => r.port), [80, 3000, 3001, 3002, 3003]);
});

test('processo de outro usuário, do sistema ou da pasta do Windows aparece em Mostrar todas, mas sem Encerrar', () => {
  const rows = serverRows(
    scanDe(
      processo({ port: 3000 }),
      processo({ port: 3001, pid: 102, user: 'OUTRO\\pessoa' }),
      processo({ port: 135, pid: 4, name: 'svchost', path: null }),
      processo({ port: 3003, pid: 104, path: 'C:\\Windows\\System32\\algo.exe' }),
    ),
    true
  );
  assert.deepEqual(rows.map((r) => [r.port, r.closable]), [
    [135, false],
    [3000, true],
    [3001, false],
    [3003, false],
  ]);
});

test('o próprio RigDeck e os processos pais dele nunca podem ser encerrados', () => {
  const scan = scanDe(processo({ port: 4321, pid: 900, name: 'node' }), processo({ port: 4322, pid: 800, name: 'cmd' }));
  assert.deepEqual(serverRows(scan, false).map((r) => r.closable), [false, false]);
  const recusado = checkKill(scan, { port: 4321, pid: 900, started: '133000000000000000' });
  assert.deepEqual(recusado, { ok: false, status: 403, error: 'processo protegido, nada foi encerrado' });
});

test('pid reaproveitado por outro programa é recusado, e a lista é atualizada', () => {
  const scan = scanDe(processo({ started: '133999999999999999' }));
  const recusado = checkKill(scan, { port: 3000, pid: 100, started: '133000000000000000' });
  assert.equal(recusado.ok, false);
  assert.equal(recusado.ok === false && recusado.status, 409);
});

test('porta que já fechou é recusada, e o mesmo processo ainda dono da porta pode ser encerrado', () => {
  const scan = scanDe(processo());
  assert.equal(checkKill(scan, { port: 5000, pid: 100, started: '133000000000000000' }).ok, false);
  assert.deepEqual(checkKill(scan, { port: 3000, pid: 100, started: '133000000000000000' }), { ok: true, name: 'node' });
});

test('pedido de Encerrar aceita só porta, pid e hora de início válidos', () => {
  assert.deepEqual(parseKill({ port: 3000, pid: 100, started: '133000000000000000' }), { port: 3000, pid: 100, started: '133000000000000000' });
  assert.equal(parseKill(undefined), null);
  assert.equal(parseKill({ port: 0, pid: 100, started: '1' }), null);
  assert.equal(parseKill({ port: 70000, pid: 100, started: '1' }), null);
  assert.equal(parseKill({ port: 3000, pid: -1, started: '1' }), null);
  assert.equal(parseKill({ port: 3000, pid: 100, started: 'abc' }), null);
  assert.equal(parseKill({ port: '3000', pid: 100, started: '1' }), null);
});

function leitor(...respostas: Array<string | Error>) {
  const chamadas = { total: 0 };
  const run = async () => {
    chamadas.total++;
    const r = respostas.shift() ?? texto([]);
    if (r instanceof Error) throw r;
    return r;
  };
  return { run, chamadas };
}

test('duas telas pedindo ao mesmo tempo viram uma só leitura do PC', async () => {
  let t = 0;
  const { run, chamadas } = leitor(texto([processo()]));
  const ler = createServersReader(run, () => t);
  const [a, b] = await Promise.all([ler.read(), ler.read()]);
  assert.equal(chamadas.total, 1);
  assert.equal(a, b);
  t = 1_000;
  await ler.read();
  assert.equal(chamadas.total, 1);
  t = 3_000;
  await ler.read();
  assert.equal(chamadas.total, 2);
});

test('falha de leitura mostra o último resultado marcado como falha, e sem resultado anterior a falha aparece', async () => {
  let t = 0;
  const { run } = leitor(texto([processo()]), new Error('PowerShell nao respondeu em 20s'));
  const ler = createServersReader(run, () => t);
  const primeira = await ler.read();
  t = 10_000;
  const depois = await ler.read();
  assert.equal(depois.failed, true);
  assert.equal(depois.at, primeira.at);
  assert.deepEqual(serverRows(depois.scan, false).map((r) => r.port), [3000]);
  const sem = createServersReader(leitor(new Error('falhou')).run, () => 0);
  await assert.rejects(sem.read(), /falhou/);
});

test('a lista guardada da falha vale por no máximo um minuto', async () => {
  let t = 0;
  const { run } = leitor(texto([processo()]), new Error('falhou'));
  const ler = createServersReader(run, () => t);
  await ler.read();
  t = 61_000;
  await assert.rejects(ler.read(0), /falhou/);
});

test('leitura iniciada antes de invalidar não é reaproveitada nem volta para o cache', async () => {
  const soltar: Array<(saida: string) => void> = [];
  const ler = createServersReader(() => new Promise<string>((resolve) => soltar.push(resolve)), () => 0);
  const antiga = ler.read();
  ler.forget();
  const nova = ler.read();
  assert.equal(soltar.length, 2);
  soltar[1](texto([]));
  await nova;
  soltar[0](texto([processo()]));
  await antiga;
  assert.deepEqual((await ler.read()).scan.listeners, []);
  assert.equal(soltar.length, 2);
});

async function comFalsos(saida: string, kill: typeof serversDeps.kill, pedido: Record<string, unknown>) {
  const original = { ...serversDeps };
  serversDeps.reader = createServersReader(async () => saida);
  serversDeps.kill = kill;
  try {
    return await app.inject({ method: 'POST', url: '/api/widgets/servers/kill', headers: { host: 'localhost:4321' }, payload: pedido });
  } finally {
    Object.assign(serversDeps, original);
  }
}

const PEDIDO = { port: 3000, pid: 100, started: '133000000000000000' };

test('a rota encerra o pid quando o mesmo processo ainda é o dono da porta', async () => {
  const encerrados: number[] = [];
  const res = await comFalsos(texto([processo()]), async (pid) => (encerrados.push(pid), { ok: true }), PEDIDO);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { ok: true });
  assert.deepEqual(encerrados, [100]);
});

test('por padrão fica de fora o programa instalado, mas não o runtime', () => {
  const scan = scanDe(
    processo({ port: 3001, pid: 1, path: 'C:\\Program Files\\nodejs\\node.exe' }),
    processo({ port: 3002, pid: 2, name: 'loja', path: 'C:\\Program Files\\Loja\\loja.exe' }),
    processo({ port: 3003, pid: 3, name: 'jogo', path: 'D:\\Jogos\\steamapps\\common\\Jogo\\jogo.exe' }),
    processo({ port: 3004, pid: 4, name: 'api', path: 'D:\\Projetos\\api\\api.exe' }),
    processo({ port: 3005, pid: 5, name: 'nodetudo', path: 'C:\\Program Files\\Notas\\nodetudo.exe' })
  );
  const programs = ['C:\\Program Files'];
  assert.deepEqual(serverRows(scan, false, programs).map((r) => r.port), [3001, 3004]);
  assert.equal(serverRows(scan, true, programs).length, 5);
});

test('processo que não deixa ler a hora de início aparece em todas as portas, sem Encerrar', () => {
  const scan = scanDe(processo({ started: null, user: null }));
  assert.deepEqual(serverRows(scan, false), []);
  assert.deepEqual(serverRows(scan, true).map((r) => [r.port, r.closable]), [[3000, false]]);
});

test('programa protegido, sem caminho, fica fora da lista padrão e sem Encerrar', () => {
  const scan = scanDe(processo({ name: 'protegido', path: null }));
  assert.deepEqual(serverRows(scan, false), []);
  assert.deepEqual(serverRows(scan, true).map((r) => r.closable), [false]);
});

test('a rota recusa sem chamar o encerramento quando o processo mudou ou é protegido', async () => {
  const encerrados: number[] = [];
  const kill = async (pid: number) => (encerrados.push(pid), { ok: true });
  const mudou = await comFalsos(texto([processo({ started: '133999999999999999' })]), kill, PEDIDO);
  const protegido = await comFalsos(texto([processo({ pid: 900 })]), kill, { ...PEDIDO, pid: 900 });
  assert.equal(mudou.statusCode, 409);
  assert.equal(protegido.statusCode, 403);
  assert.deepEqual(encerrados, []);
});

test('falha ao encerrar não manda o detalhe para o celular', async () => {
  const fixa = 'não consegui encerrar o programa, veja o registro no PC';
  const detalhe = 'C:\\Projetos\\segredo';
  const recusou = await comFalsos(texto([processo()]), async () => ({ ok: false, error: detalhe }), PEDIDO);
  const quebrou = await comFalsos(
    texto([processo()]),
    async () => {
      throw new Error(detalhe);
    },
    PEDIDO
  );
  assert.deepEqual(recusou.json(), { ok: false, error: fixa });
  assert.equal(quebrou.statusCode, 500);
  assert.deepEqual(quebrou.json(), { error: fixa });
});

test('abrir no PC passa o endereço local para a função de abertura', async () => {
  const original = serversDeps.open;
  const abertos: string[] = [];
  serversDeps.open = (url) => void abertos.push(url);
  try {
    await app.inject({ method: 'POST', url: '/api/widgets/servers/open-pc', headers: { host: 'localhost:4321' }, payload: { port: 3000 } });
  } finally {
    serversDeps.open = original;
  }
  assert.deepEqual(abertos, ['http://localhost:3000']);
});

function rodaScript(conexoes: string): string {
  const script = path.resolve('scripts/get-listening-ports.ps1').replaceAll("'", "''");
  const comando = [
    "function Get-CimInstance { [CmdletBinding()] param($ClassName, $Property) [pscustomobject]@{ ProcessId = $PID; ParentProcessId = 0; ExecutablePath = 'C:\\Projetos\\app\\loja.exe'; SessionId = 1; Name = 'loja.exe' } }",
    `function Get-NetTCPConnection { [CmdletBinding()] param($State) ${conexoes} }`,
    `& '${script}'`,
  ].join('; ');
  return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', comando], { encoding: 'utf8', stdio: 'pipe' });
}

test('o script devolve o que escuta, e falha com erro quando o Windows não responde', () => {
  const scan = parseScan(rodaScript("[pscustomobject]@{ OwningProcess = $PID; LocalPort = 3000; LocalAddress = '127.0.0.1' }"));
  assert.deepEqual(scan.listeners.map((l) => [l.port, l.name]), [[3000, 'loja']]);
  assert.match(scan.listeners[0].started ?? '', /^\d+$/);
  assert.equal(scan.listeners[0].user, scan.me.user);
  assert.throws(() => rodaScript("Write-Error 'consulta falhou'"));
});

test('pedido de Encerrar de outro site é recusado antes de tocar em qualquer processo', async () => {
  const res = await app.inject({
    method: 'POST',
    url: '/api/widgets/servers/kill',
    headers: { host: 'localhost:4321', origin: 'http://outro-site.example' },
    payload: { port: 3000, pid: 100, started: '133000000000000000' },
  });
  assert.equal(res.statusCode, 403);
});

test('pedido de Encerrar com corpo inválido é recusado com 400', async () => {
  const res = await app.inject({
    method: 'POST',
    url: '/api/widgets/servers/kill',
    headers: { host: 'localhost:4321' },
    payload: { port: 'tres mil', pid: 100, started: '1' },
  });
  assert.equal(res.statusCode, 400);
});

test('abrir no PC recusa porta fora da faixa antes de abrir qualquer coisa', async () => {
  const res = await app.inject({
    method: 'POST',
    url: '/api/widgets/servers/open-pc',
    headers: { host: 'localhost:4321' },
    payload: { port: 99999 },
  });
  assert.equal(res.statusCode, 400);
});
