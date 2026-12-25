import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  choiceOf,
  dragMove,
  keepRead,
  normalizeVolumeOptions,
  optionsOfChoice,
  pathsOf,
  shownLevel,
  startDrag,
  stepLevel,
  volumeView,
  withTarget,
} from '../public/widgets/volume-core.js';
import { createLatestSender } from '../public/volume-sender.js';

const audio = {
  master: { volume: 40, muted: false },
  mic: { available: true, volume: 70, muted: true },
  sessions: [
    { pid: 10, processName: 'spotify', displayName: 'Spotify', exePath: null, volume: 55, muted: false },
    { pid: 11, processName: 'chrome', displayName: '', exePath: null, volume: 20, muted: true },
  ],
};

test('arrasto é relativo: começa no volume de antes e só anda com o dedo depois da distância mínima', () => {
  const parado = startDrag(40, 0, 100);
  assert.equal(dragMove(parado, 0, 103, 200).anchored, false);
  assert.equal(dragMove(parado, 0, 103, 200).level, 40);
  const encostou = dragMove(startDrag(70, 0, 100), 0, 100, 200);
  assert.equal(encostou.level, 70);
  const subiu = dragMove(dragMove(startDrag(40, 0, 100), 0, 94, 200), 0, 84, 200);
  assert.equal(subiu.level, 45);
});

test('movimento mais para o lado do que para cima ou para baixo não vira arrasto de volume', () => {
  assert.equal(dragMove(startDrag(40, 0, 100), 9, 94, 200).anchored, false);
});

test('arrastar para cima sobe e para baixo desce o volume, com limites 0 e 100', () => {
  const ancorado = dragMove(startDrag(50, 0, 100), 0, 94, 200);
  assert.equal(dragMove(ancorado, 0, -6, 200).level, 100);
  assert.equal(dragMove(ancorado, 0, 400, 200).level, 0);
  assert.equal(dragMove(ancorado, 0, 90, 200).level, 52);
});

test('a leitura do PC não puxa o valor enquanto a pessoa arrasta', () => {
  const view = volumeView(audio, { target: 'master' });
  assert.equal(shownLevel(view, null), 40);
  assert.equal(shownLevel(view, { level: 63 }), 63);
});

test('leitura é descartada com arrasto, com envio em andamento ou com envio feito durante a leitura', async () => {
  let done = () => {};
  const sender = createLatestSender(
    () => new Promise<void>((resolve) => (done = resolve)),
    () => {}
  );
  const before = sender.revision();
  assert.equal(keepRead(sender, before, false), true);
  assert.equal(keepRead(sender, before, true), false);
  sender.set('a', 50);
  assert.equal(keepRead(sender, sender.revision(), false), false);
  done();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(keepRead(sender, before, false), false);
  assert.equal(keepRead(sender, sender.revision(), false), true);
});

test('passos de 2 em 2 e nunca passam de 0 nem de 100', () => {
  assert.equal(stepLevel(50, 1), 52);
  assert.equal(stepLevel(50, -1), 48);
  assert.equal(stepLevel(99, 1), 100);
  assert.equal(stepLevel(1, -1), 0);
});

test('opção inválida ou incompleta vira Som do PC', () => {
  assert.deepEqual(normalizeVolumeOptions({ target: 'lixo' }), { target: 'master' });
  assert.deepEqual(normalizeVolumeOptions(undefined), { target: 'master' });
  assert.deepEqual(normalizeVolumeOptions({ target: 'session', name: '   ' }), { target: 'master' });
  assert.deepEqual(normalizeVolumeOptions({ target: 'session', name: ' Spotify ' }), { target: 'session', name: 'Spotify' });
  assert.deepEqual(optionsOfChoice('lixo'), { target: 'master' });
  assert.deepEqual(optionsOfChoice('s:Spotify'), { target: 'session', name: 'Spotify' });
  assert.equal(choiceOf({ target: 'session', name: 'Spotify' }), 's:Spotify');
});

test('programa fechado mostra Fechado e nome, sem valor', () => {
  const view = volumeView(audio, { target: 'session', name: 'Discord' });
  assert.equal(view.state, 'closed');
  assert.equal(view.value, 'Fechado');
  assert.equal(view.name, 'Discord');
});

test('microfone sem aparelho mostra Sem microfone', () => {
  const view = volumeView({ ...audio, mic: { available: false, volume: 0, muted: false } }, { target: 'mic' });
  assert.equal(view.state, 'unavailable');
  assert.equal(view.value, 'Sem microfone');
});

test('programa aberto é achado pelo nome que o mixer mostra, e o nome sem displayName usa o processo', () => {
  assert.deepEqual(volumeView(audio, { target: 'session', name: 'Spotify' }), { name: 'Spotify', state: 'ok', value: '55%', level: 55, muted: false });
  assert.equal(volumeView(audio, { target: 'session', name: 'chrome' }).muted, true);
});

test('mudar o volume de um programa não mexe nos outros', () => {
  const next = withTarget(audio, { target: 'session', name: 'Spotify' }, { volume: 90 });
  assert.equal(next.sessions[0].volume, 90);
  assert.equal(next.sessions[1].volume, 20);
  assert.equal(next.master.volume, 40);
});

test('sem leitura ainda, o botão mostra traço e nível zero', () => {
  assert.deepEqual(volumeView(null, { target: 'master' }), { name: 'Som do PC', state: 'idle', value: '--', level: 0, muted: false });
});

test('programa com dois processos de som muda nos dois', () => {
  const two = { ...audio, sessions: [...audio.sessions, { ...audio.sessions[0], pid: 12 }] };
  assert.deepEqual(pathsOf(two, { target: 'session', name: 'Spotify' }), ['/audio/session/10', '/audio/session/12']);
  assert.deepEqual(pathsOf(two, { target: 'session', name: 'Fechado' }), []);
  assert.deepEqual(pathsOf(null, { target: 'session', name: 'Spotify' }), []);
  assert.deepEqual(pathsOf(two, { target: 'mic' }), ['/audio/mic']);
  assert.deepEqual(pathsOf(null, { target: 'master' }), ['/audio/master']);
});
