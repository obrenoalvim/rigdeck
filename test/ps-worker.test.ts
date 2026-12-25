import test from 'node:test';
import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';
import { createPsQueue } from '../src/lib/ps-worker.js';

class FakeProc extends EventEmitter {
  readonly stdout = new PassThrough();
  readonly written: string[] = [];
  readonly stdin = {
    setDefaultEncoding() {},
    on() {
      return this;
    },
    write: (chunk: string) => {
      this.written.push(chunk);
      return true;
    },
  };
  killed = false;
  kill() {
    this.killed = true;
    this.emit('exit', null);
    return true;
  }
}

function harness() {
  const procs: FakeProc[] = [];
  const queue = createPsQueue(() => {
    const proc = new FakeProc();
    procs.push(proc);
    return proc as unknown as ChildProcess;
  });
  return { queue, procs };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function reply(proc: FakeProc, index: number, stdout: string) {
  const id = JSON.parse(proc.written[index]).id;
  proc.stdout.write(`${JSON.stringify({ id, ok: true, stdout })}\n`);
  await sleep(10);
}

const stdoutOf = async (pending: Promise<string>) => JSON.parse(await pending).stdout;

test('pedidos da mesma lane rodam um por vez, na ordem de chegada', async () => {
  const { queue, procs } = harness();
  const calls = ['a', 'b', 'c'].map((op) => queue({ op }, 1000));
  assert.strictEqual(procs.length, 1);
  assert.strictEqual(procs[0].written.length, 1);
  await reply(procs[0], 0, 'A');
  assert.strictEqual(procs[0].written.length, 2);
  await reply(procs[0], 1, 'B');
  await reply(procs[0], 2, 'C');
  assert.deepStrictEqual(procs[0].written.map((line) => JSON.parse(line).op), ['a', 'b', 'c']);
  assert.deepStrictEqual(await Promise.all(calls.map(stdoutOf)), ['A', 'B', 'C']);
  assert.strictEqual(procs.length, 1);
});

test('pedido estourado rejeita so ele; os seguintes seguem num processo novo', async () => {
  const { queue, procs } = harness();
  const first = queue({ op: 'a' }, 50);
  const second = queue({ op: 'b' }, 1000);
  const third = queue({ op: 'c' }, 1000);
  await assert.rejects(first, /PowerShell nao respondeu em 0.05s/);
  assert.strictEqual(procs[0].killed, true);
  assert.strictEqual(procs.length, 2);
  await reply(procs[1], 0, 'B');
  await reply(procs[1], 1, 'C');
  assert.deepStrictEqual(await Promise.all([second, third].map(stdoutOf)), ['B', 'C']);
});

test('tempo na fila nao conta: o limite comeca quando o pedido vai ao processo', async () => {
  const { queue, procs } = harness();
  const first = queue({ op: 'a' }, 1000);
  const second = queue({ op: 'b' }, 200);
  await sleep(150);
  await reply(procs[0], 0, 'A');
  await first;
  await sleep(100);
  await reply(procs[0], 1, 'B');
  assert.strictEqual(await stdoutOf(second), 'B');
  assert.strictEqual(procs.length, 1);
});

test('falha ao escrever no stdin rejeita o pedido sem derrubar o processo', async () => {
  const queue = createPsQueue(() => {
    const stdin = new EventEmitter();
    const proc = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      stdin: Object.assign(stdin, {
        setDefaultEncoding() {},
        write() {
          process.nextTick(() => stdin.emit('error', new Error('write EPIPE')));
          return false;
        },
      }),
      kill: () => true,
    });
    return proc as unknown as ChildProcess;
  });
  await assert.rejects(queue({ op: 'a' }, 1000), /write EPIPE/);
});

test('processo que cai no meio rejeita so o pedido atual', async () => {
  const { queue, procs } = harness();
  const first = queue({ op: 'a' }, 1000);
  const second = queue({ op: 'b' }, 1000);
  procs[0].emit('exit', 1);
  await assert.rejects(first, /processo do PowerShell encerrou/);
  assert.strictEqual(procs.length, 2);
  await reply(procs[1], 0, 'B');
  assert.strictEqual(await stdoutOf(second), 'B');
});
