import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BrightnessError, createBrightness } from '../src/lib/brightness.js';

type Args = Record<string, string | number | boolean>;

const LISTA = JSON.stringify([
  { index: 0, name: 'Monitor 1', level: 40 },
  { index: 1, name: 'Monitor 2', level: null },
]);

function fakeRun(lista = LISTA) {
  const chamadas: Args[] = [];
  const run = async (args: Args) => {
    chamadas.push(args);
    return 'Index' in args ? '{"ok":true}' : lista;
  };
  return { run, chamadas };
}

test('lista os monitores lidos pelo script', async () => {
  const { run } = fakeRun();
  const brilho = createBrightness(run);
  assert.deepEqual(await brilho.list(), JSON.parse(LISTA));
});

test('leitura vale 10 segundos e é descartada ao mudar', async () => {
  let relogio = 0;
  const { run, chamadas } = fakeRun();
  const brilho = createBrightness(run, () => relogio);
  await brilho.list();
  relogio += 9_000;
  await brilho.list();
  assert.equal(chamadas.length, 1);
  relogio += 1_000;
  await brilho.list();
  assert.equal(chamadas.length, 2);
  await brilho.setLevel(0, 50);
  await brilho.list();
  assert.equal(chamadas.length, 4);
});

test('mudança chama o script com índice e nível', async () => {
  const { run, chamadas } = fakeRun();
  const brilho = createBrightness(run);
  await brilho.setLevel(0, 50);
  assert.deepEqual(chamadas[chamadas.length - 1], { Index: 0, Level: 50 });
});

test('monitor que não aceita responde 409 sem chamar o script de mudança', async () => {
  const { run, chamadas } = fakeRun();
  const brilho = createBrightness(run);
  await assert.rejects(brilho.setLevel(1, 50), (err: unknown) => {
    assert.ok(err instanceof BrightnessError);
    assert.equal(err.status, 409);
    assert.equal(err.message, 'Este monitor não aceita mudar o brilho pelo PC.');
    return true;
  });
  assert.ok(!chamadas.some((args) => 'Index' in args));
});

test('índice que não existe na leitura responde 400', async () => {
  const { run } = fakeRun();
  const brilho = createBrightness(run);
  await assert.rejects(brilho.setLevel(9, 50), (err: unknown) => err instanceof BrightnessError && err.status === 400);
});

test('fila faz uma mudança por vez e vale só o último valor de cada monitor', async () => {
  const mudancas: Array<{ Index: number; Level: number }> = [];
  let soltar!: () => void;
  const segurando = new Promise<void>((resolve) => (soltar = resolve));
  const run = async (args: Args) => {
    if (!('Index' in args)) return LISTA;
    mudancas.push({ Index: args.Index as number, Level: args.Level as number });
    if (mudancas.length === 1) await segurando;
    return '{"ok":true}';
  };
  const brilho = createBrightness(run);
  const pedidos = [brilho.setLevel(0, 10), brilho.setLevel(0, 20), brilho.setLevel(0, 30)];
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(mudancas.length, 1);
  soltar();
  await Promise.all(pedidos);
  assert.deepEqual(mudancas, [
    { Index: 0, Level: 10 },
    { Index: 0, Level: 30 },
  ]);
});

test('falha do script chega a quem pediu a mudança', async () => {
  const run = async (args: Args) => {
    if (!('Index' in args)) return LISTA;
    throw new Error('falha de teste');
  };
  const brilho = createBrightness(run);
  await assert.rejects(brilho.setLevel(0, 50), /falha de teste/);
});
