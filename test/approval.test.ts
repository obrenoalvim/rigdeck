import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APPROVAL_COOKIE, cookieLine, cookieOf, createApprovals, deviceNameOf, isLoopback, isThisPc } from '../src/lib/approval.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-aparelhos-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const MINUTO = 60_000;
const UA = 'Mozilla/5.0 (Linux; Android 14) Mobile Chrome/120.0 Safari/537.36';
const PC_UA = 'Mozilla/5.0 (Windows NT 10.0) Edg/120.0 Safari/537.36';

function setup(initial?: string) {
  const file = path.join(dir, `aparelhos-${Math.random().toString(36).slice(2)}.json`);
  if (initial !== undefined) fs.writeFileSync(file, initial);
  let at = 1_000_000;
  const store = createApprovals(file, () => at);
  return { file, store, tick: (ms: number) => (at += ms) };
}

test('loopback IPv4, IPv6 e IPv4 mapeado passam; IP da rede não', () => {
  for (const ip of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal(isLoopback(ip), true, ip);
  for (const ip of ['192.168.0.20', '::ffff:192.168.0.20', '10.0.0.1', undefined]) assert.equal(isLoopback(ip), false, String(ip));
});

test('o PC aberto pelo próprio endereço da rede continua sendo o PC', () => {
  assert.equal(isThisPc({ remoteAddress: '192.168.0.10', localAddress: '192.168.0.10' }), true);
  assert.equal(isThisPc({ remoteAddress: '192.168.0.20', localAddress: '192.168.0.10' }), false);
  assert.equal(isThisPc({}), false);
});

test('recusar um pedido abre vaga para outro', () => {
  const { store } = setup();
  store.setEnabled(true);
  for (let i = 0; i < 10; i++) store.status(false, undefined, UA);
  assert.equal(store.status(false, undefined, UA), null);
  store.refuse(store.pendingList()[0].id);
  assert.ok(store.status(false, undefined, UA));
});

test('disco que não grava não tira o acesso do aparelho aprovado', () => {
  const { file, store, tick } = setup();
  store.setEnabled(true);
  const secret = store.trust(undefined, UA);
  fs.rmSync(file);
  fs.mkdirSync(file);
  tick(10 * MINUTO);
  assert.equal(store.gate(false, secret, '/api/presets').pass, true);
});

test('cookie do aparelho é lido do cabeçalho e sai com HttpOnly e SameSite=Strict', () => {
  assert.equal(cookieOf(`a=1; ${APPROVAL_COOKIE}=segredo; b=2`, APPROVAL_COOKIE), 'segredo');
  assert.equal(cookieOf('a=1', APPROVAL_COOKIE), undefined);
  assert.match(cookieLine('x'), /HttpOnly/);
  assert.match(cookieLine('x'), /SameSite=Strict/);
});

test('nome do aparelho vem do navegador, sem dado pessoal', () => {
  assert.equal(deviceNameOf(UA), 'Celular (Chrome)');
  assert.equal(deviceNameOf(PC_UA), 'Computador (Edge)');
});

test('desligada deixa passar tudo, inclusive pedido da rede', () => {
  const { store } = setup();
  assert.equal(store.enabled(), false);
  assert.deepEqual(store.gate(false, undefined, '/api/presets'), { pass: true });
});

test('ligada: PC passa; aparelho sem aprovação só abre a página de espera e o status', () => {
  const { store } = setup();
  store.setEnabled(true);
  assert.equal(store.gate(true, undefined, '/api/presets').pass, true);
  assert.equal(store.gate(false, undefined, '/api/presets').pass, false);
  assert.equal(store.gate(false, undefined, '/index.html').pass, false);
  assert.equal(store.gate(false, undefined, '/style.css').pass, false);
  assert.equal(store.gate(false, undefined, '/aprovacao.html').pass, true);
  assert.equal(store.gate(false, undefined, '/api/approval/status').pass, true);
});

test('pedido vira código de 4 dígitos, não duplica ao recarregar e libera ao aprovar', () => {
  const { store } = setup();
  store.setEnabled(true);
  const first = store.status(false, undefined, UA);
  assert.ok(first?.secret);
  assert.equal(first.state, 'pending');
  assert.equal(first.created, true);
  assert.match(first.code ?? '', /^\d{4}$/);
  const again = store.status(false, first.secret, UA);
  assert.equal(again?.code, first.code);
  assert.equal(again?.created, false);
  assert.equal(again?.secret, undefined);
  assert.equal(store.pendingList().length, 1);
  assert.equal(store.gate(false, first.secret, '/api/presets').pass, false);
  const [pedido] = store.pendingList();
  assert.equal(store.approve(pedido.id), true);
  const gate = store.gate(false, first.secret, '/api/presets');
  assert.equal(gate.pass, true);
  assert.ok(gate.device);
  assert.equal(store.status(false, first.secret, UA)?.state, 'ok');
  assert.equal(store.pendingList().length, 0);
});

test('recusado fica recusado até o pedido expirar, em 10 minutos', () => {
  const { store, tick } = setup();
  store.setEnabled(true);
  const first = store.status(false, undefined, UA);
  const [pedido] = store.pendingList();
  assert.equal(store.refuse(pedido.id), true);
  assert.equal(store.pendingList().length, 0);
  assert.equal(store.status(false, first?.secret, UA)?.state, 'refused');
  assert.equal(store.approve(pedido.id), false);
  tick(10 * MINUTO);
  const novo = store.status(false, first?.secret, UA);
  assert.equal(novo?.state, 'pending');
  assert.equal(novo?.created, true);
});

test('limite de 10 pedidos pendentes: o 11º não é criado', () => {
  const { store } = setup();
  store.setEnabled(true);
  for (let i = 0; i < 10; i++) assert.ok(store.status(false, undefined, UA));
  assert.equal(store.status(false, undefined, UA), null);
  assert.equal(store.pendingList().length, 10);
});

test('remover aparelho tira o acesso e derruba as conexões abertas dele', () => {
  const { store } = setup();
  store.setEnabled(true);
  const secret = store.trust(undefined, UA);
  const device = store.gate(false, secret, '/api/events').device;
  assert.ok(device);
  let closed = 0;
  store.track(device, () => closed++);
  assert.equal(store.remove(device), true);
  assert.equal(closed, 1);
  assert.equal(store.gate(false, secret, '/api/events').pass, false);
  assert.equal(store.remove(device), false);
});

test('o arquivo guarda só o hash, e a lista nunca mostra o segredo', () => {
  const { file, store, tick } = setup();
  store.setEnabled(true);
  const secret = store.trust(undefined, UA);
  assert.equal(fs.readFileSync(file, 'utf8').includes(secret), false);
  assert.equal(JSON.stringify(store.devicesList()).includes(secret), false);
  const [antes] = store.devicesList();
  assert.equal(antes.name, 'Celular (Chrome)');
  tick(10 * MINUTO);
  store.gate(false, secret, '/api/presets');
  assert.ok(store.devicesList()[0].lastUsed > antes.lastUsed);
  const salvo = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(salvo.devices[0].lastUsed > antes.lastUsed);
});

test('confiar no aparelho que liga a opção dá acesso na hora', () => {
  const { store } = setup();
  const secret = store.trust(undefined, UA);
  store.setEnabled(true);
  assert.equal(store.gate(false, secret, '/api/presets').pass, true);
});

test('ligar a opção derruba só as conexões de quem não foi aprovado', () => {
  const { store } = setup();
  const secret = store.trust(undefined, UA);
  const device = store.gate(false, secret, '/api/events').device;
  let anonimo = 0;
  let aprovado = 0;
  store.track(undefined, () => anonimo++);
  store.track(device, () => aprovado++);
  store.setEnabled(true);
  assert.equal(anonimo, 1);
  assert.equal(aprovado, 0);
  assert.equal(store.remove(device ?? ''), true);
  assert.equal(aprovado, 1);
});

test('com a opção desligada o aparelho aprovado continua identificado pelo cookie', () => {
  const { store } = setup();
  const secret = store.trust(undefined, UA);
  const gate = store.gate(false, secret, '/api/approval');
  assert.equal(gate.pass, true);
  assert.ok(gate.device);
});

test('convite serve uma vez só e aprova o aparelho que o usou', () => {
  const { store } = setup();
  store.setEnabled(true);
  const convite = store.createInvite();
  const secret = store.redeemInvite(convite, UA);
  assert.ok(secret);
  assert.equal(store.gate(false, secret, '/api/presets').pass, true);
  assert.equal(store.redeemInvite(convite, UA), undefined);
  assert.equal(store.devicesList().length, 1);
});

test('desligar a opção invalida convite já emitido, mesmo se religar', () => {
  const { store } = setup();
  store.setEnabled(true);
  const convite = store.createInvite();
  store.setEnabled(false);
  assert.equal(store.redeemInvite(convite, UA), undefined);
  store.setEnabled(true);
  assert.equal(store.redeemInvite(convite, UA), undefined);
  assert.equal(store.devicesList().length, 0);
});

test('aparelho já aprovado que usa outro convite não entra duas vezes na lista', () => {
  const { store } = setup();
  store.setEnabled(true);
  const secret = store.redeemInvite(store.createInvite(), UA);
  assert.equal(store.redeemInvite(store.createInvite(), UA, secret), secret);
  assert.equal(store.devicesList().length, 1);
});

test('convite vence em 5 minutos', () => {
  const { store, tick } = setup();
  store.setEnabled(true);
  const convite = store.createInvite();
  tick(5 * MINUTO);
  assert.equal(store.redeemInvite(convite, UA), undefined);
});

test('convite não é gravado no arquivo, só o aparelho que ele abriu', () => {
  const { file, store } = setup();
  store.setEnabled(true);
  const convite = store.createInvite();
  assert.equal(fs.readFileSync(file, 'utf8').includes(convite), false);
});

test('depois de 10 tentativas erradas, nem convite válido é aceito por um tempo', () => {
  const { store, tick } = setup();
  store.setEnabled(true);
  const convite = store.createInvite();
  for (let i = 0; i < 10; i++) assert.equal(store.redeemInvite('errado', UA), undefined);
  assert.equal(store.redeemInvite(convite, UA), undefined);
  tick(10 * MINUTO);
  assert.ok(store.redeemInvite(store.createInvite(), UA));
});

test('arquivo ilegível não abre a porta nem tranca o PC', () => {
  const { store } = setup('{ isto não é json');
  assert.equal(store.enabled(), true);
  assert.equal(store.gate(true, undefined, '/api/presets').pass, true);
  assert.equal(store.gate(false, undefined, '/api/presets').pass, false);
});

test('relógio que volta para trás não trava os pedidos pendentes', () => {
  const { store, tick } = setup();
  store.setEnabled(true);
  for (let i = 0; i < 10; i++) assert.ok(store.status(false, undefined, UA));
  tick(-60 * MINUTO);
  assert.ok(store.status(false, undefined, UA));
});

test('relógio que volta para trás não estende a validade do convite', () => {
  const { store, tick } = setup();
  store.setEnabled(true);
  const convite = store.createInvite();
  tick(-10 * MINUTO);
  assert.equal(store.redeemInvite(convite, UA), undefined);
});

test('página de espera aberta por horas mantém o mesmo código e não vira pedido novo', () => {
  const { store, tick } = setup();
  store.setEnabled(true);
  const first = store.status(false, undefined, UA);
  for (let i = 0; i < 6; i++) {
    tick(2 * MINUTO);
    const again = store.status(false, first?.secret, UA);
    assert.equal(again?.code, first?.code);
    assert.equal(again?.created, false);
  }
  assert.equal(store.pendingList().length, 1);
});

test('item sem campo ou de tipo errado no arquivo não derruba o acesso dos outros aparelhos', () => {
  const segredo = 'segredo-do-aparelho';
  const hash = createHash('sha256').update(segredo).digest('hex');
  const bom = { id: 'bom', name: 'Celular (Chrome)', hash, createdAt: 1, lastUsed: 1 };
  const { store } = setup(JSON.stringify({ enabled: true, devices: [bom, { id: 'quebrado', name: 'x' }, { ...bom, id: 'tipo', hash: 42 }] }));
  assert.equal(store.gate(false, segredo, '/api/presets').pass, true);
  assert.doesNotThrow(() => store.gate(false, 'outro', '/api/presets'));
  assert.equal(store.gate(false, 'outro', '/api/presets').pass, false);
  assert.deepEqual(
    store.devicesList().map((d) => d.id),
    ['bom']
  );
});

test('gravação que falha ao remover mantém o aparelho aprovado e as conexões dele', () => {
  const sub = fs.mkdtempSync(path.join(dir, 'falha-'));
  const store = createApprovals(path.join(sub, 'aparelhos.json'), () => 1_000_000);
  store.setEnabled(true);
  const secret = store.trust(undefined, UA);
  const device = store.gate(false, secret, '/api/events').device ?? '';
  let closed = 0;
  store.track(device, () => closed++);
  fs.rmSync(sub, { recursive: true, force: true });
  assert.throws(() => store.remove(device));
  assert.equal(store.devicesList().length, 1);
  assert.equal(store.gate(false, secret, '/api/events').pass, true);
  assert.equal(closed, 0);
  fs.mkdirSync(sub);
  assert.equal(store.remove(device), true);
  assert.equal(closed, 1);
});

test('gravação que falha ao desligar mantém a opção ligada, os pedidos e os convites', () => {
  const sub = fs.mkdtempSync(path.join(dir, 'falha-'));
  const store = createApprovals(path.join(sub, 'aparelhos.json'), () => 1_000_000);
  store.setEnabled(true);
  store.status(false, undefined, UA);
  const convite = store.createInvite();
  fs.rmSync(sub, { recursive: true, force: true });
  assert.throws(() => store.setEnabled(false));
  assert.equal(store.enabled(), true);
  assert.equal(store.pendingList().length, 1);
  fs.mkdirSync(sub);
  assert.ok(store.redeemInvite(convite, UA));
});

test('gravação que falha ao ligar mantém a opção desligada e não derruba conexões', () => {
  const sub = fs.mkdtempSync(path.join(dir, 'falha-'));
  const store = createApprovals(path.join(sub, 'aparelhos.json'), () => 1_000_000);
  let closed = 0;
  store.track(undefined, () => closed++);
  fs.rmSync(sub, { recursive: true, force: true });
  assert.throws(() => store.setEnabled(true));
  assert.equal(store.enabled(), false);
  assert.equal(closed, 0);
  fs.mkdirSync(sub);
  store.setEnabled(true);
  assert.equal(closed, 1);
});

test('gravação que falha ao aprovar não deixa o aparelho aprovado só na memória', () => {
  const sub = fs.mkdtempSync(path.join(dir, 'falha-'));
  const store = createApprovals(path.join(sub, 'aparelhos.json'), () => 1_000_000);
  store.setEnabled(true);
  const novo = store.status(false, undefined, UA);
  const [pedido] = store.pendingList();
  fs.rmSync(sub, { recursive: true, force: true });
  assert.throws(() => store.approve(pedido.id));
  assert.equal(store.devicesList().length, 0);
  assert.equal(store.pendingList().length, 1);
  assert.equal(novo?.state, 'pending');
});
