import test from 'node:test';
import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';
import {
  parseAudioStateOutput,
  clampDb,
  eqBlock,
  parseEqBlock,
  buildVoiceArgs,
  normalizeEqPreset,
  toEqBands,
  createVoiceStateCache,
  createMeterStream,
} from '../src/lib/audio.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class FakeMeter extends EventEmitter {
  readonly stdout = new PassThrough();
  killed = false;
  kill() {
    this.killed = true;
    this.emit('exit', null);
    return true;
  }
}

test('normaliza master, mic e sessoes', () => {
  const out = parseAudioStateOutput(
    '{"ok":true,"master":{"volume":48,"muted":false},"mic":{"available":true,"volume":70,"muted":false},"sessions":[{"pid":123,"processName":"Brave","exePath":"C:\\\\brave.exe","volume":60,"muted":false}]}'
  );
  assert.deepStrictEqual(out, {
    master: { volume: 48, muted: false },
    mic: { available: true, volume: 70, muted: false },
    sessions: [{ pid: 123, processName: 'Brave', displayName: 'Brave', exePath: 'C:\\brave.exe', volume: 60, muted: false }],
  });
});

test('mic ausente vira available:false', () => {
  const out = parseAudioStateOutput('{"ok":true,"master":{"volume":10,"muted":true}}');
  assert.deepStrictEqual(out.mic, { available: false, volume: 0, muted: false });
});

test('sessions ausente vira array vazio', () => {
  const out = parseAudioStateOutput('{"ok":true,"master":{"volume":10,"muted":true}}');
  assert.deepStrictEqual(out.sessions, []);
});

test('exePath ausente vira null', () => {
  const out = parseAudioStateOutput(
    '{"ok":true,"master":{"volume":10,"muted":false},"sessions":[{"pid":1,"processName":"?","volume":50,"muted":false}]}'
  );
  assert.strictEqual(out.sessions[0].exePath, null);
});

test('ok:false lanca erro com a mensagem do script', () => {
  assert.throws(() => parseAudioStateOutput('{"ok":false,"error":"sem dispositivo de audio"}'), /sem dispositivo de audio/);
});

test('clampDb limita ao range e usa fallback pra valor invalido', () => {
  assert.strictEqual(clampDb(20, 0), 12);
  assert.strictEqual(clampDb(-20, 0), -12);
  assert.strictEqual(clampDb(5, 0), 5);
  assert.strictEqual(clampDb('abc', 7), 7);
  assert.strictEqual(clampDb(NaN, 3), 3);
});

test('clampDb aceita range customizado', () => {
  assert.strictEqual(clampDb(20, 0, -15, 15), 15);
  assert.strictEqual(clampDb(-20, 0, -15, 15), -15);
});

test('toEqBands de 8 bandas antigas vira 10 bandas ISO', () => {
  assert.deepStrictEqual(toEqBands([-6, -6, 3, 4, 5, 0, 0, -2]), [-6, -6, -6, -3, 3, 4, 3, 0, -1, -2]);
});

test('toEqBands com 10 bandas devolve igual; 8 zeros vira 10 zeros', () => {
  const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.deepStrictEqual(toEqBands(ten), ten);
  assert.deepStrictEqual(toEqBands([0, 0, 0, 0, 0, 0, 0, 0]), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('eqBlock gera GraphicEQ com preamp negativo do maior ganho', () => {
  assert.strictEqual(
    eqBlock([-6, -6, -6, -2, 3, 4, 3, 0, -1, -2]),
    '# rigdeck-eq (gerenciado pelo rigdeck, nao edite a mao)\nPreamp: -4 dB\nGraphicEQ: 31 -6; 62 -6; 125 -6; 250 -2; 500 3; 1000 4; 2000 3; 4000 0; 8000 -1; 16000 -2\n# /rigdeck-eq\n'
  );
});

test('eqBlock sem ganho positivo escreve Preamp: 0 dB', () => {
  assert.ok(eqBlock([-1, -2, 0, 0, 0, 0, 0, 0, 0, 0]).includes('Preamp: 0 dB\n'));
});

test('eqBlock/parseEqBlock roundtrip', () => {
  const gains = [-6, -6, -6, -2, 3, 4, 3, 0, -1, -2];
  assert.deepStrictEqual(parseEqBlock(eqBlock(gains)), gains);
});

test('parseEqBlock ignora conteudo fora do bloco marcado', () => {
  assert.deepStrictEqual(parseEqBlock('GraphicEQ: 100 9\n'), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('parseEqBlock de bloco antigo (LSC/HSC) devolve zeros', () => {
  const content = '# rigdeck-eq (gerenciado pelo rigdeck, nao edite a mao)\nFilter: ON LSC Fc 150 Hz Gain 3 dB\n# /rigdeck-eq\n';
  assert.deepStrictEqual(parseEqBlock(content), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test('parseEqBlock de bloco antigo de 8 bandas reamostra para 10', () => {
  const content =
    '# rigdeck-eq (gerenciado pelo rigdeck, nao edite a mao)\nPreamp: -4 dB\nGraphicEQ: 100 -4; 200 -3; 400 4; 800 4; 1600 2; 3200 -2; 6400 -4; 12800 -2\n# /rigdeck-eq\n';
  const bands = parseEqBlock(content);
  assert.strictEqual(bands.length, 10);
  assert.strictEqual(bands[0], -4);
  assert.strictEqual(bands[9], -2);
});

test('normalizeEqPreset trima nome e limita bands ao range', () => {
  assert.deepStrictEqual(normalizeEqPreset({ name: ' Jogo ', bands: [20, -6, -6, -6, -2, 3, 4, 3, 0, -2] }), {
    name: 'Jogo',
    bands: [12, -6, -6, -6, -2, 3, 4, 3, 0, -2],
  });
});

test('normalizeEqPreset rejeita nome vazio ou longo', () => {
  const bands = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  assert.throws(() => normalizeEqPreset({ name: '', bands }), /nome do preset obrigatorio/);
  assert.throws(() => normalizeEqPreset({ name: 'x'.repeat(41), bands }), /nome do preset obrigatorio/);
});

test('normalizeEqPreset rejeita bands com tamanho errado', () => {
  assert.throws(() => normalizeEqPreset({ name: 'x', bands: [1] }), /bands precisa ter 10 valores/);
});

test('buildVoiceArgs -- preset de voz', () => {
  assert.deepStrictEqual(buildVoiceArgs({ voice: 'robot' }), ['-Command', '3', '-Arg1', '12']);
});

test('buildVoiceArgs -- voz desconhecida lanca erro', () => {
  assert.throws(() => buildVoiceArgs({ voice: 'nao-existe' }), /efeito de voz desconhecido/);
});

test('buildVoiceArgs -- pitch customizado, com clamp', () => {
  assert.deepStrictEqual(buildVoiceArgs({ voice: 'customPitch', pitch: 5 }), ['-Command', '3', '-Arg1', '13', '-Arg2', '5']);
  assert.deepStrictEqual(buildVoiceArgs({ voice: 'customPitch', pitch: 999 }), ['-Command', '3', '-Arg1', '13', '-Arg2', '15']);
  assert.deepStrictEqual(buildVoiceArgs({ voice: 'customPitch' }), ['-Command', '3', '-Arg1', '13', '-Arg2', '0']);
});

test('buildVoiceArgs -- enabled tem prioridade sobre voice', () => {
  assert.deepStrictEqual(buildVoiceArgs({ enabled: true }), ['-Command', '2', '-Arg1', '0']);
  assert.deepStrictEqual(buildVoiceArgs({ enabled: false }), ['-Command', '2', '-Arg1', '1']);
});

test('cache de voz junta pedidos simultaneos numa so leitura', async () => {
  let reads = 0;
  let finish!: (value: { running: boolean }) => void;
  const cache = createVoiceStateCache(() => {
    reads++;
    return new Promise((resolve) => (finish = resolve));
  });
  const calls = [cache.get(), cache.get()];
  assert.strictEqual(reads, 1);
  finish({ running: true });
  assert.deepStrictEqual(await Promise.all(calls), [{ running: true }, { running: true }]);
});

test('cache de voz vale 3 segundos e depois relê', async () => {
  let clock = 0;
  let reads = 0;
  const cache = createVoiceStateCache(async () => ({ running: ++reads > 1 }), 3000, () => clock);
  assert.deepStrictEqual(await cache.get(), { running: false });
  clock = 2999;
  await cache.get();
  assert.strictEqual(reads, 1);
  clock = 3000;
  assert.deepStrictEqual(await cache.get(), { running: true });
  assert.strictEqual(reads, 2);
});

test('cache de voz junta à leitura pendente há mais que a validade e conta os 3 s da resposta', async () => {
  let clock = 0;
  let reads = 0;
  let finish!: (value: { running: boolean }) => void;
  const cache = createVoiceStateCache(
    () => {
      reads++;
      return new Promise((resolve) => (finish = resolve));
    },
    3000,
    () => clock
  );
  const first = cache.get();
  clock = 5000;
  assert.strictEqual(cache.get(), first);
  finish({ running: true });
  await first;
  clock = 7999;
  assert.strictEqual(cache.get(), first);
  assert.strictEqual(reads, 1);
  clock = 8000;
  cache.get();
  assert.strictEqual(reads, 2);
});

test('leitura descartada por clear não reativa o cache de voz', async () => {
  let clock = 0;
  const finishers: Array<(value: { running: boolean }) => void> = [];
  const cache = createVoiceStateCache(
    () => new Promise((resolve) => finishers.push(resolve)),
    3000,
    () => clock
  );
  const stale = cache.get();
  cache.clear();
  const fresh = cache.get();
  finishers[1]({ running: true });
  await fresh;
  clock = 2000;
  finishers[0]({ running: false });
  await stale;
  assert.strictEqual(cache.get(), fresh);
  clock = 3000;
  cache.get();
  assert.strictEqual(finishers.length, 3);
});

test('clear do cache de voz força nova leitura', async () => {
  let reads = 0;
  const cache = createVoiceStateCache(async () => ({ running: ++reads > 1 }));
  await cache.get();
  cache.clear();
  assert.deepStrictEqual(await cache.get(), { running: true });
});

test('medidor abre um processo, entrega dados e stop mata sem religar', async () => {
  const procs: FakeMeter[] = [];
  const meters = createMeterStream(() => {
    const proc = new FakeMeter();
    procs.push(proc);
    return proc as unknown as ChildProcess;
  });
  const received: unknown[] = [];
  meters.subscribe((data) => received.push(data));
  assert.strictEqual(procs.length, 1);
  procs[0].stdout.write('{"master":0.5}\n');
  await sleep(10);
  assert.deepStrictEqual(received, [{ master: 0.5 }]);
  meters.stop();
  assert.strictEqual(procs[0].killed, true);
  assert.strictEqual(procs.length, 1);
});

test('medidor reabre o processo quando ele cai sozinho com assinante ativo', () => {
  const procs: FakeMeter[] = [];
  const meters = createMeterStream(() => {
    const proc = new FakeMeter();
    procs.push(proc);
    return proc as unknown as ChildProcess;
  });
  meters.subscribe(() => {});
  procs[0].emit('exit', 1);
  assert.strictEqual(procs.length, 2);
});

test('medidor que falha ao subir nao derruba o processo e volta no proximo assinante', () => {
  const procs: FakeMeter[] = [];
  const meters = createMeterStream(() => {
    const proc = new FakeMeter();
    procs.push(proc);
    return proc as unknown as ChildProcess;
  });
  const sair = meters.subscribe(() => {});
  assert.doesNotThrow(() => procs[0].emit('error', new Error('spawn ENOENT')));
  sair();
  meters.subscribe(() => {});
  assert.strictEqual(procs.length, 2);
});

test('estado dos canais chega pelo stream e quem entra depois recebe o ultimo', async () => {
  const procs: FakeMeter[] = [];
  const state = { master: { volume: 40, muted: false }, mic: { available: false, volume: 0, muted: false }, sessions: [] };
  const meters = createMeterStream(
    () => {
      const proc = new FakeMeter();
      procs.push(proc);
      return proc as unknown as ChildProcess;
    },
    async () => state
  );
  const first: unknown[] = [];
  const late: unknown[] = [];
  meters.subscribe((data) => first.push(data));
  procs[0].stdout.write('{"type":"state","ok":true}\n');
  await sleep(10);
  meters.subscribe((data) => late.push(data));
  assert.deepStrictEqual(first, [{ type: 'state', state }]);
  assert.deepStrictEqual(late, first);
  meters.stop();
  const reopened: unknown[] = [];
  meters.subscribe((data) => reopened.push(data));
  assert.deepStrictEqual(reopened, []);
});

test('leitura de estado que demora nao passa por cima da mais nova', async () => {
  const proc = new FakeMeter();
  const waiting: Array<(volume: number) => void> = [];
  const meters = createMeterStream(
    () => proc as unknown as ChildProcess,
    () =>
      new Promise((resolve) =>
        waiting.push((volume) => resolve({ master: { volume, muted: false }, mic: { available: false, volume: 0, muted: false }, sessions: [] }))
      )
  );
  const volumes: number[] = [];
  meters.subscribe((data) => volumes.push((data.state as { master: { volume: number } }).master.volume));
  proc.stdout.write('{"type":"state"}\n{"type":"state"}\n');
  await sleep(10);
  waiting[1](60);
  waiting[0](40);
  await sleep(10);
  assert.deepStrictEqual(volumes, [60]);
});
