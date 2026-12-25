import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY_STALE_MS, MINUTES_MAX, createConfirmTap, createKeyQueue, presentationAdjust, presentationMinutes, presentationTime } from '../public/widgets/presentation-core.js';
import { reset, start } from '../public/widgets/time-core.js';

const T0 = 1_000_000;

test('minutos aceitam só inteiro de 0 a 180, o resto vira 0', () => {
  assert.equal(presentationMinutes(undefined), 0);
  assert.equal(presentationMinutes({ minutes: 45 }), 45);
  assert.equal(presentationMinutes({ minutes: MINUTES_MAX }), MINUTES_MAX);
  for (const bad of [181, -5, 2.5, '10', null]) assert.equal(presentationMinutes({ minutes: bad }), 0, String(bad));
});

test('ajuste de minutos anda de 5 em 5 e para nos limites', () => {
  assert.equal(presentationAdjust(0, -1), 0);
  assert.equal(presentationAdjust(0, 1), 5);
  assert.equal(presentationAdjust(178, 1), MINUTES_MAX);
  assert.equal(presentationAdjust(10, -1), 5);
});

test('sem tempo total, conta para cima desde o início', () => {
  assert.equal(presentationTime(reset(), 0, T0).value, '00:00');
  const running = start(reset(), T0);
  const view = presentationTime(running, 0, T0 + 65_000);
  assert.equal(view.value, '01:05');
  assert.equal(view.warn, false);
  assert.equal(view.done, false);
});

test('com tempo total, mostra o que falta e avisa nos últimos 5 minutos', () => {
  const running = start(reset(), T0);
  assert.equal(presentationTime(running, 10, T0 + 5 * 60_000).value, '05:00');
  assert.equal(presentationTime(running, 10, T0 + 5 * 60_000).warn, true);
  assert.equal(presentationTime(running, 10, T0 + 4 * 60_000).warn, false);
  assert.equal(presentationTime(running, 10, T0 + 5 * 60_000 + 1_000).value, '04:59');
  assert.equal(presentationTime(running, 10, T0 + 5 * 60_000 + 1_000).warn, true);
});

test('no fim do tempo fica em zero e marca como terminado, sem passar disso', () => {
  const running = start(reset(), T0);
  for (const later of [10 * 60_000, 12 * 60_000]) {
    const view = presentationTime(running, 10, T0 + later);
    assert.equal(view.value, '00:00');
    assert.equal(view.done, true);
    assert.equal(view.warn, false);
  }
});

test('relógio do aparelho que volta atrás nunca deixa tempo negativo', () => {
  const running = start(reset(), T0 + 60_000);
  assert.equal(presentationTime(running, 0, T0).value, '00:00');
  assert.equal(presentationTime(running, 1, T0).value, '01:00');
  assert.equal(presentationTime(running, 1, T0).done, false);
});

test('o tempo sobrevive a recarregar a página, porque o estado é só dados', () => {
  const saved = JSON.parse(JSON.stringify(start(reset(), T0)));
  assert.equal(presentationTime(saved, 10, T0 + 3 * 60_000).value, '07:00');
});

function exitSetup() {
  const log: string[] = [];
  const timers = new Map<number, () => void>();
  let nextId = 0;
  const confirm = createConfirmTap({
    ms: 3000,
    onArm: () => log.push('armou'),
    onDisarm: () => log.push('desarmou'),
    onConfirm: () => log.push('saiu'),
    schedule: ((fn: () => void) => {
      timers.set(++nextId, fn);
      return nextId;
    }) as unknown as typeof setTimeout,
    cancel: ((id: number) => timers.delete(id)) as unknown as typeof clearTimeout,
  });
  const expire = () => {
    for (const [id, fn] of [...timers]) {
      timers.delete(id);
      fn();
    }
  };
  return { confirm, log, timers, expire };
}

test('sair só acontece no segundo toque', () => {
  const { confirm, log, timers } = exitSetup();
  confirm.tap();
  assert.deepEqual(log, ['armou']);
  confirm.tap();
  assert.deepEqual(log, ['armou', 'desarmou', 'saiu']);
  assert.equal(timers.size, 0);
});

test('depois do tempo o sair desarma e o próximo toque só arma de novo', () => {
  const { confirm, log, expire } = exitSetup();
  confirm.tap();
  expire();
  confirm.tap();
  assert.deepEqual(log, ['armou', 'desarmou', 'armou']);
});

test('fechar o painel desarma o sair sem sair', () => {
  const { confirm, log, timers } = exitSetup();
  confirm.disarm();
  confirm.tap();
  confirm.disarm();
  assert.deepEqual(log, ['armou', 'desarmou']);
  assert.equal(timers.size, 0);
});

test('cada toque sai na ordem, sem perder nem repetir', async () => {
  const sent: string[] = [];
  const queue = createKeyQueue(async (key: string) => {
    await new Promise((resolve) => setTimeout(resolve, key === 'LEFT' ? 5 : 0));
    sent.push(key);
  }, () => assert.fail('não devia falhar'));
  const keys = ['RIGHT', 'RIGHT', 'LEFT', 'RIGHT', 'RIGHT', 'RIGHT'];
  let last: Promise<void> | undefined;
  for (const key of keys) last = queue(key);
  await last;
  assert.deepEqual(sent, keys);
});

test('uma tecla recusada avisa e não impede as próximas', async () => {
  const sent: string[] = [];
  const failed: string[] = [];
  const queue = createKeyQueue(async (key: string) => {
    if (key === 'LEFT') throw new Error('recusada');
    sent.push(key);
  }, (key, error) => failed.push(`${key}:${(error as Error).message}`));
  queue('RIGHT');
  queue('LEFT');
  await queue('RIGHT');
  assert.deepEqual(sent, ['RIGHT', 'RIGHT']);
  assert.deepEqual(failed, ['LEFT:recusada']);
});

test('toque que esperou demais é descartado em vez de pular slides depois', async () => {
  let clock = T0;
  const sent: string[] = [];
  const failed: string[] = [];
  const queue = createKeyQueue(async (key: string) => {
    sent.push(key);
    if (sent.length === 1) clock += KEY_STALE_MS + 1;
  }, (key) => failed.push(key), () => clock);
  queue('RIGHT');
  queue('RIGHT');
  await queue('LEFT');
  assert.deepEqual(sent, ['RIGHT']);
  assert.deepEqual(failed, ['RIGHT', 'LEFT']);
  await queue('B');
  assert.deepEqual(sent, ['RIGHT', 'B']);
});
