import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';
import { createTouchpad, parseTouchActions } from '../src/lib/touchpad.js';

interface FakeChild extends EventEmitter {
  written: string[];
  ended: boolean;
  killed: boolean;
  stdout: PassThrough;
  stdin: EventEmitter & { write(line: string): boolean; end(): void };
  kill(): void;
}

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeChild(): FakeChild {
  const child = new EventEmitter() as FakeChild;
  child.written = [];
  child.ended = false;
  child.killed = false;
  child.stdout = new PassThrough();
  child.stdin = Object.assign(new EventEmitter(), {
    write(line: string) {
      child.written.push(line);
      return true;
    },
    end() {
      child.ended = true;
    },
  });
  child.kill = () => {
    child.killed = true;
  };
  return child;
}

function spawnsOf(list: FakeChild[]) {
  return () => {
    const child = fakeChild();
    list.push(child);
    return child as unknown as ChildProcess;
  };
}

function responde(child: FakeChild, indice: number, ok = true): void {
  const { id } = JSON.parse(child.written[indice]);
  child.stdout.write(`${JSON.stringify({ id, ok })}\n`);
}

test('aceita texto e tecla com modificadores, e recusa o que não está na lista', () => {
  assert.deepStrictEqual(
    parseTouchActions({
      actions: [
        { op: 'text', text: 'Olá 👍' },
        { op: 'key', key: 'ENTER', mods: [] },
        { op: 'key', key: 'C', mods: ['ctrl'] },
        { op: 'key', key: '5', mods: ['win', 'shift'] },
      ],
    }),
    [
      { op: 'text', text: 'Olá 👍' },
      { op: 'key', key: 'ENTER', mods: [] },
      { op: 'key', key: 'C', mods: ['ctrl'] },
      { op: 'key', key: '5', mods: ['win', 'shift'] },
    ]
  );
  const invalidos: unknown[] = [
    { actions: [{ op: 'text', text: '' }] },
    { actions: [{ op: 'text', text: 'a'.repeat(201) }] },
    { actions: [{ op: 'text', text: '😀'.repeat(201) }] },
    { actions: [{ op: 'text', text: 'linha\nnova' }] },
    { actions: [{ op: 'text', text: 'tab\there' }] },
    { actions: [{ op: 'text' }] },
    { actions: [{ op: 'key', key: 'DELETE', mods: [] }] },
    { actions: [{ op: 'key', key: 'enter', mods: [] }] },
    { actions: [{ op: 'key', key: 'L', mods: ['win'] }] },
    { actions: [{ op: 'key', key: 'ENTER', mods: ['ctrl', 'ctrl'] }] },
    { actions: [{ op: 'key', key: 'ENTER', mods: ['meta'] }] },
    { actions: [{ op: 'key', key: 'ENTER' }] },
  ];
  for (const corpo of invalidos) {
    assert.throws(() => parseTouchActions(corpo), undefined, JSON.stringify(corpo));
  }
});

test('o erro de texto recusado não repete o texto digitado', () => {
  assert.throws(() => parseTouchActions({ actions: [{ op: 'text', text: 'segredo\n' }] }), (e: Error) => !e.message.includes('segredo'));
});
test('texto e clique vão na mesma ordem para o processo do PC', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 1000, replyMs: 1000 });
  const pedido = pad.send([
    { op: 'click', button: 'left' },
    { op: 'text', text: 'oi' },
    { op: 'key', key: 'C', mods: ['ctrl'] },
  ]);
  await tick();
  responde(spawns[0], 0);
  await pedido;
  assert.deepStrictEqual(JSON.parse(spawns[0].written[0]).actions, [
    { op: 'click', button: 'left' },
    { op: 'text', text: 'oi' },
    { op: 'key', key: 'C', mods: ['ctrl'] },
  ]);
  pad.close();
});

test('parseTouchActions aceita ações válidas e recusa o resto', () => {
  assert.deepStrictEqual(
    parseTouchActions({ actions: [{ op: 'move', dx: 3, dy: -4 }, { op: 'click', button: 'right' }, { op: 'scroll', dy: -120 }] }),
    [{ op: 'move', dx: 3, dy: -4 }, { op: 'click', button: 'right' }, { op: 'scroll', dy: -120 }]
  );
  assert.deepStrictEqual(parseTouchActions({ actions: [] }), []);
  const invalidos: unknown[] = [
    undefined,
    {},
    { actions: 'x' },
    { actions: Array.from({ length: 51 }, () => ({ op: 'scroll', dy: 1 })) },
    { actions: [{ op: 'move', dx: 1.5, dy: 0 }] },
    { actions: [{ op: 'move', dx: 501, dy: 0 }] },
    { actions: [{ op: 'scroll', dy: 1201 }] },
    { actions: [{ op: 'click', button: 'middle' }] },
    { actions: [{ op: 'explode' }] },
    { actions: [null] },
  ];
  for (const corpo of invalidos) {
    assert.throws(() => parseTouchActions(corpo));
  }
});

test('sobe o processo no primeiro pedido e reutiliza enquanto ele vive', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 1000, replyMs: 1000 });
  const primeiro = pad.send([{ op: 'move', dx: 1, dy: 1 }]);
  await tick();
  responde(spawns[0], 0);
  await primeiro;
  const segundo = pad.send([{ op: 'move', dx: 2, dy: 2 }]);
  await tick();
  responde(spawns[0], 1);
  await segundo;
  assert.equal(spawns.length, 1);
  pad.close();
});

test('encerra depois de ficar parado e sobe de novo no próximo pedido', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 20, holdMs: 1000, replyMs: 1000 });
  const primeiro = pad.send([{ op: 'move', dx: 1, dy: 0 }]);
  await tick();
  responde(spawns[0], 0);
  await primeiro;
  await tick(40);
  assert.equal(spawns[0].ended, true);
  const segundo = pad.send([]);
  await tick();
  assert.equal(spawns.length, 2);
  responde(spawns[1], 0);
  await segundo;
  pad.close();
});

test('SendInput recusado vira o aviso do Windows', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 1000, replyMs: 1000 });
  const pedido = pad.send([{ op: 'click', button: 'left' }]);
  await tick();
  responde(spawns[0], 0, false);
  await assert.rejects(pedido, { message: 'O Windows não aceitou o comando nesta janela' });
  pad.close();
});

test('processo mudo dentro do prazo é derrubado e o pedido falha', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 1000, replyMs: 20 });
  await assert.rejects(pad.send([{ op: 'move', dx: 1, dy: 0 }]), { message: 'O PC não respondeu a tempo.' });
  assert.equal(spawns[0].killed, true);
  pad.close();
});

test('botão apertado sem sinal de vida é solto pelo servidor', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 30, replyMs: 1000 });
  const pedido = pad.send([{ op: 'down', button: 'left' }]);
  await tick();
  responde(spawns[0], 0);
  await pedido;
  await tick(60);
  const ultimo = JSON.parse(spawns[0].written[spawns[0].written.length - 1]);
  assert.deepStrictEqual(ultimo.actions, [{ op: 'up', button: 'left' }]);
  pad.close();
});

test('down de um lote recusado ainda é solto pelo servidor', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 30, replyMs: 1000 });
  const pedido = pad.send([{ op: 'down', button: 'left' }, { op: 'move', dx: 1, dy: 0 }]);
  await tick();
  responde(spawns[0], 0, false);
  await assert.rejects(pedido);
  await tick(60);
  assert.deepStrictEqual(JSON.parse(spawns[0].written[1]).actions, [{ op: 'up', button: 'left' }]);
  pad.close();
});

test('down sem resposta é solto por um processo novo', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 30, replyMs: 200 });
  await assert.rejects(pad.send([{ op: 'down', button: 'left' }]));
  await tick(60);
  assert.deepStrictEqual(JSON.parse(spawns[1].written[0]).actions, [{ op: 'up', button: 'left' }]);
  pad.close();
});

test('sinal de vida sem movimento mantém o botão apertado', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 400, replyMs: 1000 });
  const pedido = pad.send([{ op: 'down', button: 'left' }]);
  await tick();
  responde(spawns[0], 0);
  await pedido;
  for (let i = 0; i < 4; i++) {
    await tick(120);
    const vida = pad.send([]);
    await tick();
    responde(spawns[0], spawns[0].written.length - 1);
    await vida;
  }
  assert.ok(spawns[0].written.every((linha) => !JSON.parse(linha).actions.some((a: { op: string }) => a.op === 'up')));
  pad.close();
});

test('se o processo morre, o próximo pedido sobe outro', async () => {
  const spawns: FakeChild[] = [];
  const pad = createTouchpad(spawnsOf(spawns), { idleMs: 1000, holdMs: 1000, replyMs: 1000 });
  const primeiro = pad.send([]);
  await tick();
  responde(spawns[0], 0);
  await primeiro;
  spawns[0].emit('exit');
  const segundo = pad.send([]);
  await tick();
  assert.equal(spawns.length, 2);
  responde(spawns[1], 0);
  await segundo;
  pad.close();
});
