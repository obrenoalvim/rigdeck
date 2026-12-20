import test from 'node:test';
import assert from 'node:assert';
import { parseAudioStateOutput, clampDb, eqBlock, parseEqBlock, buildVoiceArgs, normalizeEqPreset, toEqBands } from '../src/lib/audio.js';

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
