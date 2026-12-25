import test from 'node:test';
import assert from 'node:assert';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { createSaveQueue, mergeReload } from '../public/config/save-queue.js';

type Patch = Record<string, unknown>;

function setup(send: (id: string, patch: Patch) => Promise<unknown>) {
  const states: string[] = [];
  const timers = new Map<number, () => void>();
  let lastTimer = 0;
  const queue = createSaveQueue({
    send,
    onState: (state: string) => states.push(state),
    setTimer: (fn: () => void) => {
      timers.set(++lastTimer, fn);
      return lastTimer;
    },
    clearTimer: (id: number) => timers.delete(id),
  });
  return { queue, states, timers };
}

function held() {
  const calls: { id: string; patch: Patch; done: (error?: Error) => void }[] = [];
  const send = (id: string, patch: Patch) =>
    new Promise<void>((resolve, reject) => calls.push({ id, patch, done: (e) => (e ? reject(e) : resolve()) }));
  return { calls, send };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('o que está pendente ou em voo continua na lista para enviar ao sair', () => {
  const { calls, send } = held();
  const { queue, timers } = setup(send);
  queue.push('a', { name: 'um' });
  assert.strictEqual(timers.size, 1);
  assert.deepStrictEqual([...queue.unsaved()], [['a', { name: 'um' }]]);
  queue.flush();
  queue.push('a', { icon: 'x' });
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual([...queue.unsaved()], [['a', { name: 'um', icon: 'x' }]]);
});

test('não dispara envios sobrepostos e respeita a ordem', async () => {
  const { calls, send } = held();
  const { queue, states } = setup(send);
  queue.push('a', { name: 'um' });
  queue.flush();
  queue.push('a', { name: 'dois' });
  queue.flush();
  assert.strictEqual(calls.length, 1);
  calls[0].done();
  await tick();
  assert.deepStrictEqual(calls[1].patch, { name: 'dois' });
  calls[1].done();
  await tick();
  assert.strictEqual(states.at(-1), 'saved');
  assert.strictEqual(queue.unsaved().size, 0);
});

test('o que falhou fica na fila, não bloqueia os outros botões e é reenviado', async () => {
  const sent: string[] = [];
  let offline = true;
  const { queue, states, timers } = setup(async (id) => {
    if (id === 'a' && offline) throw new Error('falhou');
    sent.push(id);
  });
  queue.push('a', { name: 'um' });
  queue.push('b', { name: 'dois' });
  await queue.flush();
  assert.deepStrictEqual(sent, ['b']);
  assert.deepStrictEqual([...queue.unsaved()], [['a', { name: 'um' }]]);
  assert.strictEqual(states.at(-1), 'error');
  offline = false;
  assert.strictEqual(timers.size, 1);
  [...timers.values()][0]();
  await tick();
  assert.deepStrictEqual(sent, ['b', 'a']);
  assert.strictEqual(states.at(-1), 'saved');
});

test('botão apagado sai da fila mesmo que o envio em voo falhe', async () => {
  const { calls, send } = held();
  const { queue } = setup(send);
  queue.push('a', { name: 'um' });
  queue.flush();
  queue.drop(['a']);
  calls[0].done(new Error('404'));
  await tick();
  assert.strictEqual(queue.unsaved().size, 0);
});

test('recarregar não troca o que ainda não foi salvo pelo valor antigo do servidor', () => {
  const local = [{ id: '1', name: 'novo' }];
  const [merged] = mergeReload(local, [{ id: '1', name: 'antigo' }], new Map([['1', { name: 'novo' }]]));
  assert.strictEqual(merged, local[0]);
});

test('mudança vinda de fora troca o objeto do botão, e a igual mantém o mesmo', () => {
  const local = [
    { id: '1', name: 'a', schedule: null, steps: [{ type: 'key', key: 'F11' }] },
    { id: '2', name: 'b', steps: [{ type: 'key', key: 'F1' }, { type: 'text', text: '' }] },
  ];
  const server = [
    { steps: [{ key: 'F11', type: 'key' }], name: 'a', id: '1' },
    { id: '2', name: 'b', steps: [{ type: 'key', key: 'F5' }] },
  ];
  const [same, changed] = mergeReload(local, server, new Map());
  assert.strictEqual(same, local[0]);
  assert.notStrictEqual(changed, local[1]);
  assert.deepStrictEqual(changed.steps, [{ type: 'key', key: 'F5' }]);
});
