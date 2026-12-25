import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { createHoldRepeat } from '../public/hold-repeat.js';

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function fakeSend(falha?: Error) {
  const chamadas = { total: 0 };
  const send = async () => {
    chamadas.total++;
    if (falha) throw falha;
  };
  return { send, chamadas };
}

test('toque curto manda uma vez, mesmo com o clique depois', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { send, chamadas } = fakeSend();
  const hold = createHoldRepeat({ send, onError: () => {} });
  hold.press();
  t.mock.timers.tick(100);
  hold.release();
  await hold.click({ detail: 1 });
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(chamadas.total, 1);
});

test('segurar 1 segundo manda no 400 ms e a cada 120 ms', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { send, chamadas } = fakeSend();
  const hold = createHoldRepeat({ send, onError: () => {} });
  hold.press();
  for (let i = 0; i < 1000; i += 10) {
    t.mock.timers.tick(10);
    await flush();
  }
  assert.equal(chamadas.total, 6);
  hold.release();
});

test('resposta lenta não empilha pedidos', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let liberar = () => {};
  let chamadas = 0;
  const send = () => {
    chamadas++;
    return new Promise<void>((resolve) => {
      liberar = resolve;
    });
  };
  const hold = createHoldRepeat({ send, onError: () => {} });
  hold.press();
  t.mock.timers.tick(400);
  t.mock.timers.tick(1000);
  assert.equal(chamadas, 1);
  liberar();
  await flush();
  t.mock.timers.tick(120);
  assert.equal(chamadas, 2);
  hold.release();
});

test('apertar de novo com envio pendente não duplica o ciclo nem envia depois de soltar', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const liberar: (() => void)[] = [];
  const send = () => new Promise<void>((resolve) => liberar.push(resolve));
  const hold = createHoldRepeat({ send, onError: () => {} });
  const avancar = async (ms: number) => {
    await flush();
    for (let i = 0; i < ms; i += 10) {
      t.mock.timers.tick(10);
      await flush();
    }
  };
  hold.press();
  await avancar(400);
  hold.release();
  hold.press();
  await avancar(1000);
  assert.equal(liberar.length, 1);
  liberar[0]();
  await avancar(120);
  assert.equal(liberar.length, 2);
  liberar[1]();
  await avancar(120);
  assert.equal(liberar.length, 3);
  hold.release();
  liberar[2]();
  await avancar(1000);
  assert.equal(liberar.length, 3);
});

test('erro para a repetição e mostra o aviso uma vez', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { send, chamadas } = fakeSend(new Error('falhou'));
  const erros: Error[] = [];
  const hold = createHoldRepeat({ send, onError: (e: Error) => erros.push(e) });
  hold.press();
  t.mock.timers.tick(400);
  await flush();
  t.mock.timers.tick(1000);
  await flush();
  assert.equal(chamadas.total, 1);
  assert.equal(erros.length, 1);
  assert.equal(erros[0].message, 'falhou');
});

test('soltar para a repetição e o clique depois dela não manda de novo, mesmo atrasado', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { send, chamadas } = fakeSend();
  const hold = createHoldRepeat({ send, onError: () => {} });
  hold.press();
  t.mock.timers.tick(400);
  await flush();
  hold.release();
  t.mock.timers.tick(1000);
  await flush();
  await hold.click({ detail: 1 });
  assert.equal(chamadas.total, 1);
});

test('segurar com envio anterior ainda pendente não manda um toque extra ao soltar', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const liberar: (() => void)[] = [];
  const send = () => new Promise<void>((resolve) => liberar.push(resolve));
  const hold = createHoldRepeat({ send, onError: () => {} });
  hold.click({ detail: 1 });
  hold.press();
  t.mock.timers.tick(400);
  await flush();
  t.mock.timers.tick(1000);
  hold.release();
  hold.click({ detail: 1 });
  assert.equal(liberar.length, 1);
  liberar.forEach((resolve) => resolve());
});

test('tecla presa no botão: a repetição do teclado é cancelada e o primeiro toque passa', () => {
  const hold = createHoldRepeat({ send: async () => {}, onError: () => {} });
  const evento = (repeat: boolean) => ({ repeat, cancelado: false, preventDefault() { this.cancelado = true; } });
  const primeiro = evento(false);
  const repetido = evento(true);
  hold.keydown(primeiro);
  hold.keydown(repetido);
  assert.equal(primeiro.cancelado, false);
  assert.equal(repetido.cancelado, true);
});

test('depois de repetir, o clique do teclado volta a funcionar', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { send, chamadas } = fakeSend();
  const hold = createHoldRepeat({ send, onError: () => {} });
  hold.press();
  t.mock.timers.tick(400);
  await flush();
  hold.release();
  await hold.click({ detail: 0 });
  assert.equal(chamadas.total, 2);
});
