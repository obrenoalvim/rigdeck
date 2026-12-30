import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { wirePress } from '../public/press.js';

function botao(t: TestContext, hasDouble = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ouvintes = new Map<string, ((e?: unknown) => void)[]>();
  const btn = {
    onclick: () => {},
    classList: { add: () => {}, remove: () => {} },
    addEventListener: (tipo: string, fn: (e?: unknown) => void) => ouvintes.set(tipo, [...(ouvintes.get(tipo) ?? []), fn]),
  };
  const acoes: string[] = [];
  wirePress(btn, {
    hasDouble,
    onTap: (variante?: string) => acoes.push(variante ?? 'simples'),
    onHold: () => acoes.push('encerrar'),
  });
  const evento = (tipo: string, e?: unknown) => ouvintes.get(tipo)?.forEach((fn) => fn(e));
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

const dedo = (clientX: number, clientY = 100) => ({ touches: [{ clientX, clientY }], cancelable: true, preventDefault: () => {} });

test('dedo que treme durante o segurar ainda encerra', (t) => {
  const { acoes, evento, passar } = botao(t);
  evento('touchstart', dedo(100));
  passar(200);
  evento('touchmove', dedo(112, 106));
  passar(200);
  evento('touchmove', dedo(95, 98));
  passar(300);
  assert.deepEqual(acoes, ['encerrar']);
});

test('deslizar o dedo ou começar a arrastar o botão não encerra', (t) => {
  const { acoes, evento, passar } = botao(t);
  evento('touchstart', dedo(100));
  passar(100);
  evento('touchmove', dedo(140));
  passar(1000);
  evento('touchstart', dedo(100));
  passar(300);
  evento('touchmove', {});
  passar(1000);
  assert.deepEqual(acoes, []);
});

test('segurar e soltar não abre de novo com o mouse simulado pelo toque', (t) => {
  const { btn, acoes, evento, passar } = botao(t);
  evento('touchstart', dedo(100));
  passar(700);
  evento('touchend');
  evento('mousedown');
  evento('mouseup');
  btn.onclick();
  passar(1000);
  assert.deepEqual(acoes, ['encerrar']);
});

test('segurar em cima do ícone não vira arraste de imagem', (t) => {
  const { evento } = botao(t);
  let cancelado = false;
  evento('dragstart', { preventDefault: () => (cancelado = true) });
  assert.equal(cancelado, true);
});
