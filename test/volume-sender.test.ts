import test from 'node:test';
import assert from 'node:assert';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { createLatestSender } from '../public/volume-sender.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));

function fakeSend() {
  const calls: [string, number][] = [];
  const resolvers: (() => void)[] = [];
  const rejecters: ((e: Error) => void)[] = [];
  const send = (key: string, value: number) => {
    calls.push([key, value]);
    return new Promise<void>((resolve, reject) => {
      resolvers.push(resolve);
      rejecters.push(reject);
    });
  };
  return { send, calls, resolvers, rejecters };
}

test('valor mais recente vence: intermediarios descartados enquanto um envio esta em voo', async () => {
  const fake = fakeSend();
  const sender = createLatestSender(fake.send, () => {});
  sender.set('a', 10);
  sender.set('a', 20);
  sender.set('a', 30);
  fake.resolvers[0]();
  await settle();
  fake.resolvers[1]();
  await settle();
  assert.deepStrictEqual(fake.calls, [['a', 10], ['a', 30]]);
});

test('chaves diferentes nao bloqueiam uma a outra', () => {
  const fake = fakeSend();
  const sender = createLatestSender(fake.send, () => {});
  sender.set('a', 1);
  sender.set('b', 2);
  assert.deepStrictEqual(fake.calls, [['a', 1], ['b', 2]]);
});

test('busy() reflete envios em voo e valores na fila', async () => {
  const fake = fakeSend();
  const sender = createLatestSender(fake.send, () => {});
  assert.strictEqual(sender.busy(), false);
  sender.set('a', 1);
  assert.strictEqual(sender.busy(), true);
  fake.resolvers[0]();
  await settle();
  assert.strictEqual(sender.busy(), false);
});

test('revision() muda a cada ajuste, para descartar leitura que chegou depois dele', () => {
  const fake = fakeSend();
  const sender = createLatestSender(fake.send, () => {});
  const antes = sender.revision();
  sender.set('a', 10);
  assert.notStrictEqual(sender.revision(), antes);
});

test('envio rejeitado chama onError e a fila continua', async () => {
  const fake = fakeSend();
  const errors: unknown[] = [];
  const sender = createLatestSender(fake.send, (e: unknown) => errors.push(e));
  const boom = new Error('falhou');
  sender.set('a', 1);
  fake.rejecters[0](boom);
  await settle();
  assert.deepStrictEqual(errors, [boom]);
  sender.set('a', 5);
  assert.deepStrictEqual(fake.calls, [['a', 1], ['a', 5]]);
  fake.resolvers[1]();
  await settle();
  assert.strictEqual(sender.busy(), false);
});
