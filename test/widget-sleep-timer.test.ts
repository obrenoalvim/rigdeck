import test from 'node:test';
import assert from 'node:assert/strict';
import { createSleepTimer, sleepRequestError, type SleepEvent } from '../src/lib/sleep-timer.js';

const MIN = 60_000;

function fake() {
  const clock = { wall: 1_700_000_000_000, mono: 0 };
  const events: SleepEvent[] = [];
  const ran: string[] = [];
  let outcome: { ok: boolean; error?: string } = { ok: true };
  const sleep = createSleepTimer({
    run: async (action) => {
      ran.push(action);
      return { ...outcome };
    },
    emit: (event) => events.push(event),
    wall: () => clock.wall,
    mono: () => clock.mono,
  });
  const advance = (ms: number) => {
    clock.wall += ms;
    clock.mono += ms;
  };
  return { sleep, events, ran, clock, advance, refuse: (error: string) => (outcome = { ok: false, error }) };
}

test('marcar mostra a contagem e, ao trocar, devolve o que foi trocado', () => {
  const { sleep } = fake();
  assert.equal(sleep.start('lock', 30).replaced, null);
  const second = sleep.start('shutdown', 60);
  assert.deepEqual(second.replaced, { action: 'lock', dueIn: 30 * MIN, warning: false });
  assert.deepEqual(second.timer, { action: 'shutdown', dueIn: 60 * MIN, warning: false });
});

test('somar 15 minutos estende a contagem e zera o aviso', async () => {
  const { sleep, advance, events } = fake();
  sleep.start('sleep', 2);
  advance(MIN);
  await sleep.tick();
  assert.equal(events.filter((e) => e.type === 'sleep-warn').length, 1);
  assert.deepEqual(sleep.add(), { action: 'sleep', dueIn: 16 * MIN, warning: false });
  assert.equal(sleep.add()?.dueIn, 31 * MIN);
});

test('sem nada marcado, somar e cancelar não fazem nada', () => {
  const { sleep, events } = fake();
  assert.equal(sleep.add(), null);
  assert.equal(sleep.cancel(), false);
  assert.deepEqual(events, []);
});

test('aviso sai uma vez, 60 segundos antes', async () => {
  const { sleep, advance, events } = fake();
  sleep.start('shutdown', 2);
  advance(MIN - 1);
  await sleep.tick();
  assert.equal(events.filter((e) => e.type === 'sleep-warn').length, 0);
  advance(1);
  await sleep.tick();
  await sleep.tick();
  assert.deepEqual(events.filter((e) => e.type === 'sleep-warn'), [{ type: 'sleep-warn', timer: { action: 'shutdown', dueIn: MIN, warning: true } }]);
});

test('cancelar no último instante impede a ação', async () => {
  const { sleep, advance, ran, events } = fake();
  sleep.start('shutdown', 1);
  advance(MIN - 1);
  assert.equal(sleep.cancel(), true);
  advance(1);
  await sleep.tick();
  assert.deepEqual(ran, []);
  assert.deepEqual(events.at(-1), { type: 'sleep-timer', timer: null });
});

test('no prazo, executa a ação uma vez e guarda o resultado', async () => {
  const { sleep, advance, ran, events } = fake();
  sleep.start('lock', 1);
  advance(MIN);
  await sleep.tick();
  await sleep.tick();
  assert.deepEqual(ran, ['lock']);
  assert.deepEqual(events.at(-1), { type: 'sleep-timer', timer: null, notice: { kind: 'ran', ok: true, error: undefined } });
  assert.equal(sleep.last()?.action, 'lock');
  assert.equal(sleep.last()?.ok, true);
});

test('se o Windows recusar, o aviso sai com o erro e o registro guarda a falha', async () => {
  const { sleep, advance, refuse, events } = fake();
  refuse('shutdown.exe saiu com codigo 1');
  sleep.start('shutdown', 1);
  advance(MIN);
  await sleep.tick();
  assert.deepEqual(events.at(-1), {
    type: 'sleep-timer',
    timer: null,
    notice: { kind: 'ran', ok: false, error: 'shutdown.exe saiu com codigo 1' },
  });
  assert.equal(sleep.last()?.ok, false);
});

test('atraso de mais de 30 segundos depois de dormir descarta a contagem', async () => {
  const { sleep, advance, ran, events } = fake();
  sleep.start('shutdown', 5);
  advance(5 * MIN + 31_000);
  await sleep.tick();
  assert.deepEqual(ran, []);
  assert.deepEqual(events.at(-1), { type: 'sleep-timer', timer: null, notice: sleep.missed() });
  assert.equal(sleep.missed()?.kind, 'missed');
  assert.equal(sleep.view(), null);
});

test('o descarte fica guardado para quem conectar depois, até marcar outra contagem', async () => {
  const { sleep, advance } = fake();
  sleep.start('shutdown', 1);
  advance(5 * MIN);
  await sleep.tick();
  const notice = sleep.missed()!;
  assert.deepEqual(sleep.snapshot(), { type: 'sleep-timer', timer: null, notice });
  sleep.start('lock', 1);
  assert.equal(sleep.missed(), null);
  assert.deepEqual(sleep.snapshot(), { type: 'sleep-timer', timer: { action: 'lock', dueIn: MIN, warning: false } });
});

test('o descarte de ontem não aparece para quem conecta hoje', async () => {
  const { sleep, advance } = fake();
  sleep.start('shutdown', 1);
  advance(5 * MIN);
  await sleep.tick();
  advance(13 * 60 * MIN);
  assert.equal(sleep.missed(), null);
  assert.deepEqual(sleep.snapshot(), { type: 'sleep-timer', timer: null });
});

test('execução, recusa e descarte vão para o log com a ação', async (t) => {
  const lines: string[] = [];
  for (const method of ['log', 'error'] as const) t.mock.method(console, method, (...args: unknown[]) => lines.push(args.join(' ')));
  const { sleep, advance, refuse } = fake();
  const fire = async (action: 'lock' | 'sleep' | 'shutdown', late = 0) => {
    sleep.start(action, 1);
    advance(MIN + late);
    await sleep.tick();
  };
  await fire('lock');
  refuse('acesso negado');
  await fire('shutdown');
  await fire('sleep', 60_000);
  assert.match(lines[0], /\[INFO\].*lock executado/);
  assert.match(lines[1], /\[ERROR\].*shutdown falhou: acesso negado/);
  assert.match(lines[2], /\[ERROR\].*sleep descartado/);
});

test('relógio do Windows que pulou para frente também descarta a contagem', async () => {
  const { sleep, clock, ran, events } = fake();
  sleep.start('sleep', 5);
  clock.wall += 5 * MIN + 40_000;
  await sleep.tick();
  assert.deepEqual(ran, []);
  assert.deepEqual(events.at(-1), { type: 'sleep-timer', timer: null, notice: { kind: 'missed', at: clock.wall } });
});

test('atraso de até 30 segundos ainda executa', async () => {
  const { sleep, advance, ran } = fake();
  sleep.start('lock', 5);
  advance(5 * MIN + 20_000);
  await sleep.tick();
  assert.deepEqual(ran, ['lock']);
});

test('ação fora da lista, tempo fora do limite e valor quebrado são recusados', () => {
  assert.equal(sleepRequestError('restart', 10), 'ação inválida');
  assert.equal(sleepRequestError('display-off', 10), 'ação inválida');
  assert.equal(sleepRequestError('lock', 0), 'tempo precisa ser de 1 a 720 minutos');
  assert.equal(sleepRequestError('lock', 721), 'tempo precisa ser de 1 a 720 minutos');
  assert.equal(sleepRequestError('lock', 1.5), 'tempo precisa ser de 1 a 720 minutos');
  assert.equal(sleepRequestError('lock', '30'), 'tempo precisa ser de 1 a 720 minutos');
  assert.equal(sleepRequestError('lock', 1), null);
  assert.equal(sleepRequestError('shutdown', 720), null);
});
