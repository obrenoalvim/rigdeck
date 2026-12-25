import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { receiveFile, RECEIVE_MAX, safeFileName } from '../src/lib/receive.js';
import { FILE_MAX } from '../public/widgets/send-core.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-receber-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const pasta = () => fs.mkdtempSync(path.join(dir, 'p-'));
const envio = (text: string) => Readable.from([Buffer.from(text)]);

test('nomes perigosos viram nomes seguros', () => {
  assert.equal(safeFileName('..\\..\\evil.exe'), 'evil.exe');
  assert.equal(safeFileName('a<b>:c?.jpg'), 'abc.jpg');
  assert.equal(safeFileName('CON.txt'), '_CON.txt');
  assert.equal(safeFileName('lpt1'), '_lpt1');
  assert.equal(safeFileName('CON.tar.gz'), '_CON.tar.gz');
  assert.equal(safeFileName('nul.a.txt'), '_nul.a.txt');
  assert.equal(safeFileName('aux .tar.gz'), '_aux .tar.gz');
  assert.equal(safeFileName('foto. '), 'foto');
  assert.equal(safeFileName('a\u0007b.png'), 'ab.png');
  assert.equal(safeFileName('   '), 'arquivo');
  assert.equal(safeFileName('...'), 'arquivo');
  const longo = safeFileName(`${'x'.repeat(300)}.jpg`);
  assert.equal(longo.length, 200);
  assert.ok(longo.endsWith('.jpg'));
});

test('nome repetido ganha (2) e nunca sobrescreve', async () => {
  const d = pasta();
  const primeiro = await receiveFile(d, 'foto.jpg', 3, envio('abc'));
  const segundo = await receiveFile(d, 'foto.jpg', 3, envio('xyz'));
  assert.equal(primeiro.name, 'foto.jpg');
  assert.equal(segundo.name, 'foto (2).jpg');
  assert.equal(fs.readFileSync(path.join(d, 'foto.jpg'), 'utf8'), 'abc');
});

test('dois envios ao mesmo tempo com o mesmo nome não se atropelam', async () => {
  const d = pasta();
  const [a, b] = await Promise.all([receiveFile(d, 'x.txt', 2, envio('aa')), receiveFile(d, 'x.txt', 2, envio('bb'))]);
  assert.deepEqual([a.name, b.name].sort(), ['x (2).txt', 'x.txt']);
});

test('o terceiro envio ao mesmo tempo é recusado', async () => {
  const d = pasta();
  const presos = [new PassThrough(), new PassThrough()];
  const em_andamento = presos.map((stream, i) => receiveFile(d, `p${i}.bin`, 1, stream));
  await assert.rejects(receiveFile(d, 'terceiro.bin', 1, envio('x')), /Muitos envios/);
  for (const stream of presos) stream.end(Buffer.from('z'));
  await Promise.all(em_andamento);
});

test('conexão cortada no meio apaga o temporário', async () => {
  const d = pasta();
  const meio = new Readable({ read() {} });
  meio.push(Buffer.from('parte'));
  setImmediate(() => meio.destroy(Object.assign(new Error('cortou'), { code: 'ECONNRESET' })));
  await assert.rejects(receiveFile(d, 'corte.bin', 10, meio), /conexão caiu/);
  assert.deepEqual(fs.readdirSync(d), []);
});

test('tamanho diferente do anunciado dá erro e não deixa arquivo', async () => {
  const d = pasta();
  await assert.rejects(receiveFile(d, 'curto.bin', 5, envio('abc')), /Tamanho recebido diferente/);
  await assert.rejects(receiveFile(d, 'longo.bin', 2, envio('abcd')), /Tamanho recebido diferente/);
  assert.deepEqual(fs.readdirSync(d), []);
});

test('acima do limite de 2 GB é recusado antes de gravar', async () => {
  const d = pasta();
  await assert.rejects(receiveFile(d, 'grande.bin', RECEIVE_MAX + 1, envio('x')), /limite de 2 GB/);
  assert.deepEqual(fs.readdirSync(d), []);
});

test('aparelho que some no meio solta a vaga e apaga o temporário', async () => {
  const d = pasta();
  for (let i = 0; i < 3; i++) {
    const mudo = new PassThrough();
    mudo.write('parte');
    await assert.rejects(receiveFile(d, 'sumiu.bin', 10, mudo, 20), /conexão caiu/);
  }
  assert.deepEqual(fs.readdirSync(d), []);
});

test('o limite do celular é o mesmo do PC', () => {
  assert.equal(FILE_MAX, RECEIVE_MAX);
});
