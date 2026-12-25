import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { attachmentOf, codeOf, openOutbox, OUTBOX_CONCURRENT, rangeOf, scanOutbox, takeOutboxSlot } from '../src/lib/outbox.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-outbox-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const pasta = () => fs.mkdtempSync(path.join(dir, 'p-'));
const todos = async (d: string) => fs.readdirSync(d);
const lista = (d: string) => scanOutbox(d, todos);
const abre = (d: string, code: string) => openOutbox(d, code, todos);
const codigoDe = (arquivo: string) => codeOf(path.basename(arquivo), fs.lstatSync(arquivo));

test('lista só traz arquivos comuns, mais novos primeiro', async () => {
  const d = pasta();
  for (const [nome, quando] of [['antigo.txt', 1_000], ['novo.txt', 3_000], ['meio.txt', 2_000]] as const) {
    fs.writeFileSync(path.join(d, nome), 'x');
    fs.utimesSync(path.join(d, nome), quando, quando);
  }
  fs.writeFileSync(path.join(d, '.oculto'), 'x');
  fs.writeFileSync(path.join(d, 'desktop.ini'), 'x');
  fs.writeFileSync(path.join(d, '.rigdeck-123.part'), 'x');
  fs.mkdirSync(path.join(d, 'sub'));
  assert.deepEqual((await lista(d)).map((f) => f.name), ['novo.txt', 'meio.txt', 'antigo.txt']);
});

test('atalho simbólico para fora da pasta não aparece nem abre', async (t) => {
  const d = pasta();
  const fora = path.join(dir, 'fora.txt');
  const atalho = path.join(d, 'atalho.txt');
  fs.writeFileSync(fora, 'segredo');
  try {
    fs.symlinkSync(fora, atalho);
  } catch {
    return t.skip('sem permissão para criar atalho simbólico');
  }
  assert.deepEqual(await lista(d), []);
  await assert.rejects(abre(d, codigoDe(atalho)), /não está mais na pasta/);
});

test('código inventado e caminho com .. não abrem nada', async () => {
  const d = pasta();
  fs.writeFileSync(path.join(d, 'a.txt'), 'x');
  for (const code of ['inventado', '../fora.txt', '..']) await assert.rejects(abre(d, code), /não está mais na pasta/, code);
});

test('arquivo apagado entre a lista e o toque dá erro em palavras', async () => {
  const d = pasta();
  const arquivo = path.join(d, 'sumiu.txt');
  fs.writeFileSync(arquivo, 'x');
  const code = codigoDe(arquivo);
  fs.rmSync(arquivo);
  await assert.rejects(abre(d, code), /atualize a lista/);
});

test('arquivo trocado com o mesmo nome muda o código, e o antigo não abre', async () => {
  const d = pasta();
  const arquivo = path.join(d, 'troca.txt');
  fs.writeFileSync(arquivo, 'antes');
  fs.utimesSync(arquivo, 1_000, 1_000);
  const code = codigoDe(arquivo);
  fs.writeFileSync(arquivo, 'outro');
  fs.utimesSync(arquivo, 2_000, 2_000);
  assert.notEqual(codigoDe(arquivo), code);
  await assert.rejects(abre(d, code), /atualize a lista/);
});

test('arquivo de 0 byte abre com nome e tamanho zero', async () => {
  const d = pasta();
  const arquivo = path.join(d, 'vazio.bin');
  fs.writeFileSync(arquivo, '');
  const aberto = await abre(d, codigoDe(arquivo));
  fs.closeSync(aberto.fd);
  assert.equal(aberto.name, 'vazio.bin');
  assert.equal(aberto.size, 0);
});

test('Range aceita um intervalo só e recusa o resto', () => {
  assert.equal(rangeOf(undefined, 10), undefined);
  assert.deepEqual(rangeOf('bytes=2-5', 10), { start: 2, end: 5 });
  assert.deepEqual(rangeOf('bytes=7-', 10), { start: 7, end: 9 });
  assert.deepEqual(rangeOf('bytes=-3', 10), { start: 7, end: 9 });
  assert.deepEqual(rangeOf('bytes=2-99', 10), { start: 2, end: 9 });
  for (const header of ['bytes=5-2', 'bytes=10-', 'bytes=-0', 'bytes=0-1,3-4', 'bytes=-', 'items=0-1', 'bytes=x-y']) {
    assert.equal(rangeOf(header, 10), 'invalid', header);
  }
});

test('nome com acento, aspas e apóstrofo vai codificado no cabeçalho', () => {
  assert.equal(
    attachmentOf('relatório "final".pdf'),
    `attachment; filename="relat_rio _final_.pdf"; filename*=UTF-8''relat%C3%B3rio%20%22final%22.pdf`,
  );
  assert.ok(attachmentOf("d'água.txt").includes("filename*=UTF-8''d%27%C3%A1gua.txt"));
});

test('no máximo três downloads ao mesmo tempo, e a vaga volta quando um termina', () => {
  const soltam = Array.from({ length: OUTBOX_CONCURRENT }, () => takeOutboxSlot() as () => void);
  assert.equal(takeOutboxSlot(), null);
  soltam[0]();
  soltam[0]();
  const nova = takeOutboxSlot() as () => void;
  assert.equal(takeOutboxSlot(), null);
  for (const soltar of [...soltam.slice(1), nova]) soltar();
  assert.ok(takeOutboxSlot());
});
