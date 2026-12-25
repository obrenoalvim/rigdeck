import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { wirePress } from '../public/press.js';

function botao(t: TestContext, hasDouble = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ouvintes = new Map<string, (e?: unknown) => void>();
  const btn = {
    onclick: () => {},
    classList: { add: () => {}, remove: () => {} },
    addEventListener: (tipo: string, fn: (e?: unknown) => void) => ouvintes.set(tipo, fn),
  };
  const acoes: string[] = [];
  wirePress(btn, {
    hasDouble,
    onTap: (variante?: string) => acoes.push(variante ?? 'simples'),
    onHold: () => acoes.push('encerrar'),
  });
  const evento = (tipo: string, e?: unknown) => ouvintes.get(tipo)?.(e);
  const toque = () => {
    evento('touchstart');
    evento('touchend');
    btn.onclick();
  };
  return { btn, acoes, evento, toque, passar: (ms: number) => t.mock.timers.tick(ms) };
}

for (const cancelamento of ['touchcancel', 'pointercancel']) {
  test(`${cancelamento} durante o segurar não encerra o programa`, (t) => {
    const { acoes, evento, passar } = botao(t);
    evento('touchstart');
    passar(300);
    evento(cancelamento);
    passar(1000);
    assert.deepEqual(acoes, []);
  });
}

test('segundo dedo não deixa um temporizador de encerrar órfão', (t) => {
  const { acoes, evento, passar } = botao(t);
  evento('touchstart');
  passar(100);
  evento('touchstart');
  evento('touchend');
  passar(1000);
  assert.deepEqual(acoes, []);
});

test('toque e depois segurar o botão de toque duplo só encerra', (t) => {
  const { btn, acoes, evento, toque, passar } = botao(t, true);
  toque();
  passar(100);
  evento('touchstart');
  passar(700);
  evento('touchend');
  btn.onclick();
  passar(1000);
  assert.deepEqual(acoes, ['encerrar']);
});

test('toque duplo roda só a ação dupla e toque único só a simples', (t) => {
  const { acoes, toque, passar } = botao(t, true);
  toque();
  passar(100);
  toque();
  passar(1000);
  toque();
  passar(280);
  assert.deepEqual(acoes, ['double', 'simples']);
});

test('segundo toque cancelado não faz o primeiro sumir', (t) => {
  const { acoes, evento, toque, passar } = botao(t, true);
  toque();
  passar(100);
  evento('touchstart');
  evento('touchcancel');
  passar(1000);
  assert.deepEqual(acoes, ['simples']);
});

test('Enter preso cancela a repetição do teclado no botão do deck', (t) => {
  const { evento } = botao(t);
  const cancelados: boolean[] = [];
  for (const repeat of [false, true]) {
    let cancelado = false;
    evento('keydown', { repeat, preventDefault: () => (cancelado = true) });
    cancelados.push(cancelado);
  }
  assert.deepEqual(cancelados, [false, true]);
});
