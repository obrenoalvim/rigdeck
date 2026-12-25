import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import {
  LINE_MAX,
  createTouchGestures,
  createTouchSender,
  createTypedLine,
  keyAction,
  scaleMove,
  textChunks,
  toggleMod,
  typedDiff,
  typedPlan,
} from '../public/widgets/touchpad-core.js';

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('tabulação colada vira espaço, no texto enviado e na linha', () => {
  assert.deepStrictEqual(typedPlan('', 'a\tb', []), { actions: [{ op: 'text', text: 'a b' }], line: 'a b' });
});

test('digitação perdida na rede zera a linha, e a próxima correção não apaga nada no PC', async () => {
  const fake = envioManual();
  const input = { value: '' };
  const typed = createTypedLine(input);
  const sender = createTouchSender({ send: fake.send, onError: () => {}, onLost: () => typed.clear() });
  input.value = 'oi';
  typed.flush(sender.route, [], false);
  fake.rejecters[0](new Error('sem rede'));
  await settle();
  assert.equal(input.value, '');
  input.value = 'x';
  typed.flush(sender.route, [], false);
  assert.deepStrictEqual(fake.calls[1], [{ op: 'text', text: 'x' }]);
});

test('texto vencido na fila interrompe os Backspaces da correção que o descobriu', async () => {
  const fake = envioManual();
  let relogio = 0;
  const input = { value: '' };
  const typed = createTypedLine(input);
  const sender = createTouchSender({ send: fake.send, onError: () => {}, onLost: () => typed.clear(), now: () => relogio });
  sender.route({ op: 'click', button: 'left' });
  input.value = 'abc';
  typed.flush(sender.route, [], false);
  relogio = 2001;
  input.value = '';
  typed.flush(sender.route, [], false);
  fake.resolvers[0]();
  await settle();
  assert.equal(input.value, '');
  assert.equal(fake.calls.length, 1);
});

function gestosComRelogio() {
  let t = 0;
  const emitted: Record<string, unknown>[] = [];
  const gestures = createTouchGestures({ emit: (a: Record<string, unknown>) => emitted.push(a), now: () => t });
  return { gestures, emitted, avance: (ms: number) => (t += ms) };
}

function envioManual() {
  const calls: Record<string, unknown>[][] = [];
  const resolvers: (() => void)[] = [];
  const rejecters: ((e: Error) => void)[] = [];
  const send = (batch: Record<string, unknown>[]) => {
    calls.push(batch);
    return new Promise<void>((resolve, reject) => {
      resolvers.push(resolve);
      rejecters.push(reject);
    });
  };
  return { send, calls, resolvers, rejecters };
}

test('velocidade lenta anda menos que a normal, e a rápida anda mais; movimento rápido ganha aceleração', () => {
  const lenta = scaleMove(10, 0, 'lenta').dx;
  const normal = scaleMove(10, 0, 'normal').dx;
  const rapida = scaleMove(10, 0, 'rapida').dx;
  assert.ok(lenta < normal && normal < rapida);
  assert.ok(scaleMove(40, 0, 'normal').dx / 40 > scaleMove(2, 0, 'normal').dx / 2);
});

test('um dedo que se move emite movimento', () => {
  const { gestures, emitted } = gestosComRelogio();
  gestures.down(1, 0, 0);
  gestures.move(1, 5, 2);
  assert.deepStrictEqual(emitted, [{ op: 'move', dx: 5, dy: 2 }]);
});

test('toque curto com um dedo clica com o esquerdo, e toque longo não clica', () => {
  const { gestures, emitted, avance } = gestosComRelogio();
  gestures.down(1, 0, 0);
  avance(100);
  gestures.up(1);
  assert.deepStrictEqual(emitted, [{ op: 'click', button: 'left' }]);
  avance(500);
  gestures.down(2, 0, 0);
  avance(400);
  gestures.up(2);
  assert.equal(emitted.length, 1);
});

test('toque curto com dois dedos clica com o direito', () => {
  const { gestures, emitted, avance } = gestosComRelogio();
  gestures.down(1, 0, 0);
  gestures.down(2, 50, 0);
  avance(100);
  gestures.up(1);
  gestures.up(2);
  assert.deepStrictEqual(emitted, [{ op: 'click', button: 'right' }]);
});

test('dois dedos arrastados rolam a página e não clicam ao soltar', () => {
  const { gestures, emitted, avance } = gestosComRelogio();
  gestures.down(1, 0, 0);
  gestures.down(2, 50, 0);
  gestures.move(1, 0, 10);
  avance(100);
  gestures.up(1);
  gestures.up(2);
  assert.deepStrictEqual(emitted, [{ op: 'scroll', dy: 10 }]);
});

test('toque duplo segurando no segundo arrasta com o esquerdo até soltar', () => {
  const { gestures, emitted, avance } = gestosComRelogio();
  gestures.down(1, 0, 0);
  avance(50);
  gestures.up(1);
  avance(100);
  gestures.down(2, 0, 0);
  gestures.move(2, 8, 0);
  avance(500);
  gestures.up(2);
  assert.deepStrictEqual(emitted, [
    { op: 'click', button: 'left' },
    { op: 'down', button: 'left' },
    { op: 'move', dx: 8, dy: 0 },
    { op: 'up', button: 'left' },
  ]);
});

test('cancelar um arrasto solta o esquerdo', () => {
  const { gestures, emitted, avance } = gestosComRelogio();
  gestures.down(1, 0, 0);
  avance(50);
  gestures.up(1);
  avance(50);
  gestures.down(2, 0, 0);
  gestures.cancel();
  assert.deepStrictEqual(emitted.at(-1), { op: 'up', button: 'left' });
});

test('movimentos seguidos enquanto um envio está em voo viram um total só no próximo pedido', async () => {
  const fake = envioManual();
  const sender = createTouchSender({ send: fake.send, onError: () => {} });
  sender.route({ op: 'move', dx: 10, dy: 0 });
  sender.route({ op: 'move', dx: 4, dy: 2 });
  sender.route({ op: 'move', dx: 6, dy: -2 });
  fake.resolvers[0]();
  await settle();
  assert.equal(fake.calls.length, 2);
  assert.deepStrictEqual(fake.calls[1], [{ op: 'move', dx: 11, dy: 0 }]);
});

test('clique não troca de ordem com o movimento que veio antes e depois dele', async () => {
  const fake = envioManual();
  const sender = createTouchSender({ send: fake.send, onError: () => {} });
  sender.route({ op: 'move', dx: 5, dy: 0 });
  sender.route({ op: 'click', button: 'left' });
  sender.route({ op: 'move', dx: 3, dy: 0 });
  fake.resolvers[0]();
  await settle();
  fake.resolvers[1]();
  await settle();
  assert.deepStrictEqual(fake.calls[0], [{ op: 'move', dx: 5, dy: 0 }]);
  assert.deepStrictEqual(fake.calls[1], [{ op: 'click', button: 'left' }, { op: 'move', dx: 3, dy: 0 }]);
});

test('resto fracionado do movimento não se perde e sai no próximo passo inteiro', async () => {
  const fake = envioManual();
  const sender = createTouchSender({ send: fake.send, onError: () => {} });
  sender.setSpeed('lenta');
  sender.route({ op: 'move', dx: 1, dy: 0 });
  assert.equal(fake.calls.length, 0);
  sender.route({ op: 'move', dx: 1, dy: 0 });
  assert.deepStrictEqual(fake.calls, [[{ op: 'move', dx: 1, dy: 0 }]]);
});

test('falha de envio avisa uma vez só e não repete nem acumula cliques', async () => {
  const fake = envioManual();
  const erros: Error[] = [];
  const sender = createTouchSender({ send: fake.send, onError: (e: Error) => erros.push(e) });
  const boom = new Error('O Windows não aceitou o comando nesta janela');
  sender.route({ op: 'click', button: 'left' });
  sender.route({ op: 'click', button: 'left' });
  fake.rejecters[0](boom);
  await settle();
  assert.equal(fake.calls.length, 1);
  sender.route({ op: 'move', dx: 1, dy: 0 });
  fake.rejecters[1](boom);
  await settle();
  assert.deepStrictEqual(erros, [boom]);
  assert.deepStrictEqual(fake.calls[1], [{ op: 'move', dx: 1, dy: 0 }]);
  assert.equal(fake.calls.length, 2);
});

test('soltar que falha é reenviado poucas vezes, sem o clique, e o sinal de vida continua', async () => {
  const fake = envioManual();
  const sender = createTouchSender({ send: fake.send, onError: () => {} });
  sender.route({ op: 'down', button: 'right' });
  fake.resolvers[0]();
  await settle();
  sender.route({ op: 'down', button: 'left' });
  sender.route({ op: 'click', button: 'left' });
  sender.route({ op: 'up', button: 'left' });
  for (let i = 1; i <= 4; i++) {
    fake.rejecters[i](new Error('sem rede'));
    await settle();
  }
  assert.equal(fake.calls.length, 5);
  for (const call of fake.calls.slice(2)) assert.deepStrictEqual(call, [{ op: 'up', button: 'left' }]);
  sender.beat();
  assert.deepStrictEqual(fake.calls[5], []);
});

test('segurar botão manda sinal de vida vazio e soltar no fim libera o botão', async () => {
  const fake = envioManual();
  const sender = createTouchSender({ send: fake.send, onError: () => {} });
  sender.route({ op: 'down', button: 'left' });
  fake.resolvers[0]();
  await settle();
  sender.beat();
  assert.deepStrictEqual(fake.calls[1], []);
  fake.resolvers[1]();
  await settle();
  sender.releaseAll();
  assert.deepStrictEqual(fake.calls[2], [{ op: 'up', button: 'left' }]);
});

test('digitar manda o texto novo e apagar manda um Backspace por caractere', () => {
  assert.deepStrictEqual(typedPlan('', 'oi', []), { actions: [{ op: 'text', text: 'oi' }], line: 'oi' });
  assert.deepStrictEqual(typedPlan('oi', 'o', []), { actions: [keyAction('BACKSPACE')], line: 'o' });
});

test('trocar a palavra pela sugestão apaga só o que mudou e escreve o resto', () => {
  assert.deepStrictEqual(typedPlan('helo', 'hello ', []), {
    actions: [keyAction('BACKSPACE'), { op: 'text', text: 'lo ' }],
    line: 'hello ',
  });
});

test('acento composto conta como um caractere visível', () => {
  assert.deepStrictEqual(typedDiff('a', 'a\u0301'), { erase: 1, text: 'á' });
});

test('emoji com vários códigos apaga e escreve como um caractere só', () => {
  const familia = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
  assert.deepStrictEqual(typedDiff(`oi${familia}`, 'oi'), { erase: 1, text: '' });
  assert.deepStrictEqual(typedDiff('oi', `oi${familia}`), { erase: 0, text: familia });
});

test('colar um trecho manda o texto de uma vez, sem apagar nada', () => {
  assert.deepStrictEqual(typedPlan('', 'texto colado', []), { actions: [{ op: 'text', text: 'texto colado' }], line: 'texto colado' });
});

test('texto longo é partido em pedidos de até 200 caracteres', () => {
  assert.deepStrictEqual(textChunks('a'.repeat(450)).map((chunk) => chunk.length), [200, 200, 50]);
});

test('linha cheia esvazia sozinha e não apaga nada no PC', () => {
  const cheia = 'x'.repeat(LINE_MAX);
  const passou = typedPlan(cheia, `${cheia}y`, []);
  assert.deepStrictEqual(passou, { actions: [{ op: 'text', text: 'y' }], line: '' });
});

test('letra com Ctrl armado vira combinação e a linha volta ao que era', () => {
  assert.deepStrictEqual(typedPlan('', 'c', ['ctrl']), { actions: [keyAction('C', ['ctrl'])], line: '' });
  assert.deepStrictEqual(typedPlan('', 'c', []), { actions: [{ op: 'text', text: 'c' }], line: 'c' });
});

test('modificador armado vale até ser solto, e tocar de novo desarma', () => {
  const armado = toggleMod([], 'alt');
  assert.deepStrictEqual(armado, ['alt']);
  assert.deepStrictEqual(toggleMod(armado, 'alt'), []);
  assert.deepStrictEqual(toggleMod(['ctrl'], 'shift'), ['ctrl', 'shift']);
});

test('Enter sai como tecla, com os modificadores armados', () => {
  assert.deepStrictEqual(keyAction('ENTER', ['shift']), { op: 'key', key: 'ENTER', mods: ['shift'] });
});

test('durante a composição cada letra vai na hora, e a linha cheia só esvazia quando ela termina', () => {
  let line = '';
  const enviados: unknown[] = [];
  for (const value of ['c', 'ca', 'caza', 'casa']) {
    const plan = typedPlan(line, value, [], true);
    enviados.push(...plan.actions);
    line = plan.line;
  }
  assert.deepStrictEqual(enviados, [
    { op: 'text', text: 'c' },
    { op: 'text', text: 'a' },
    { op: 'text', text: 'za' },
    keyAction('BACKSPACE'),
    keyAction('BACKSPACE'),
    { op: 'text', text: 'sa' },
  ]);
  const cheia = 'x'.repeat(LINE_MAX + 1);
  assert.equal(typedPlan('', cheia, [], true).line, cheia);
  assert.deepStrictEqual(typedPlan(cheia, cheia, []), { actions: [], line: '' });
});

test('Ctrl armado no meio de uma composição vira combinação na própria letra', () => {
  assert.deepStrictEqual(typedPlan('oi', 'oic', ['ctrl'], true), { actions: [keyAction('C', ['ctrl'])], line: 'oi' });
});

test('emoji na fronteira dos 200 caracteres não é partido ao meio', () => {
  assert.deepStrictEqual(textChunks(`${'a'.repeat(199)}\u{1F600}b`), [`${'a'.repeat(199)}\u{1F600}`, 'b']);
});

test('texto parado mais de 2 segundos na fila é descartado com aviso, e o clique e a tecla nova seguem', async () => {
  const fake = envioManual();
  let relogio = 0;
  let perdas = 0;
  const sender = createTouchSender({ send: fake.send, onError: () => {}, onLost: () => perdas++, now: () => relogio });
  sender.route({ op: 'click', button: 'left' });
  sender.route({ op: 'text', text: 'velho' });
  sender.route({ op: 'click', button: 'right' });
  relogio = 1500;
  sender.beat();
  assert.equal(perdas, 0);
  relogio = 2001;
  sender.beat();
  assert.equal(perdas, 1);
  sender.route(keyAction('ENTER'));
  fake.resolvers[0]();
  await settle();
  assert.deepStrictEqual(fake.calls[1], [{ op: 'click', button: 'right' }, keyAction('ENTER')]);
});

test('perder texto avisa mesmo depois de outra falha já avisada', async () => {
  const fake = envioManual();
  const erros: Error[] = [];
  const sender = createTouchSender({ send: fake.send, onError: (e: Error) => erros.push(e) });
  sender.route({ op: 'click', button: 'left' });
  fake.rejecters[0](new Error('sem rede'));
  await settle();
  sender.route({ op: 'text', text: 'oi' });
  fake.rejecters[1](new Error('sem rede'));
  await settle();
  assert.equal(erros.length, 2);
});
