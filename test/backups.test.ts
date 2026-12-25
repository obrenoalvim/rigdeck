import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backupDaily, backupDirOf, backupFileOf, keepBeforeRestore, localDate, readBackups } from '../src/lib/backups.js';
import { createStore } from '../src/lib/presets-store.js';

function setup(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-backups-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, file: path.join(dir, 'presets.json') };
}

const botoes = (...ids: string[]) => JSON.stringify(ids.map((id) => ({ id, name: id, kind: 'launcher' })));

test('a copia do dia guarda o conteudo anterior a mudanca', (t) => {
  const { file } = setup(t);
  const store = createStore(file, { dailyBackup: true });
  store.create({ id: 'a', name: 'a' });
  store.create({ id: 'b', name: 'b' });
  assert.deepEqual(JSON.parse(fs.readFileSync(backupFileOf(file, localDate()), 'utf8')), [{ id: 'a', name: 'a' }]);
});

test('no mesmo dia a copia nao e sobrescrita', (t) => {
  const { file } = setup(t);
  fs.writeFileSync(file, botoes('v1'));
  backupDaily(file, '2026-12-23');
  fs.writeFileSync(file, botoes('v2'));
  backupDaily(file, '2026-12-23');
  assert.equal(fs.readFileSync(backupFileOf(file, '2026-12-23'), 'utf8'), botoes('v1'));
});

test('guarda so as 14 copias mais novas', (t) => {
  const { file } = setup(t);
  fs.writeFileSync(file, botoes('hoje'));
  fs.mkdirSync(backupDirOf(file), { recursive: true });
  for (let dia = 1; dia <= 14; dia++) fs.writeFileSync(backupFileOf(file, `2026-12-${String(dia).padStart(2, '0')}`), botoes('antiga'));
  backupDaily(file, '2026-12-23');
  const nomes = fs.readdirSync(backupDirOf(file));
  assert.equal(nomes.length, 14);
  assert.ok(!nomes.includes('2026-12-01.json'));
  assert.ok(nomes.includes('2026-12-23.json'));
});

test('arquivo que nao tem o formato do nome nao e apagado', (t) => {
  const { file } = setup(t);
  fs.writeFileSync(file, botoes('hoje'));
  const dir = backupDirOf(file);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'anotacoes.json'), 'oi');
  fs.writeFileSync(path.join(dir, '2026-12-01.txt'), 'oi');
  for (let dia = 1; dia <= 14; dia++) fs.writeFileSync(backupFileOf(file, `2026-12-${String(dia + 1).padStart(2, '0')}`), botoes('antiga'));
  backupDaily(file, '2026-12-23');
  assert.ok(fs.existsSync(path.join(dir, 'anotacoes.json')));
  assert.ok(fs.existsSync(path.join(dir, '2026-12-01.txt')));
});

test('falha ao copiar vai para o log e nao impede a gravacao', (t) => {
  const { dir, file } = setup(t);
  const log = t.mock.method(console, 'error', () => {});
  fs.writeFileSync(path.join(dir, 'backups'), 'nao sou pasta');
  fs.writeFileSync(file, botoes('a'));
  const store = createStore(file, { dailyBackup: true });
  store.create({ id: 'b', name: 'b' });
  assert.deepEqual(store.list(), [{ id: 'a', name: 'a', kind: 'launcher' }, { id: 'b', name: 'b' }]);
  assert.equal(log.mock.callCount(), 1);
});

test('rename com EPERM grava direto e apaga o temporario', (t) => {
  const { dir, file } = setup(t);
  t.mock.method(fs, 'renameSync', () => {
    throw Object.assign(new Error('bloqueado'), { code: 'EPERM' });
  });
  const store = createStore(file);
  store.create({ id: 'a', name: 'a' });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), [{ id: 'a', name: 'a' }]);
  assert.deepEqual(fs.readdirSync(dir), ['presets.json']);
});

test('data invalida e recusada', (t) => {
  const { file } = setup(t);
  fs.writeFileSync(file, botoes('a'));
  for (const data of ['2026-02-30', '2026-13-01', '../23', '2026-12-23T00']) {
    assert.throws(() => backupDaily(file, data), { message: 'data inválida' });
  }
});

test('restauracao guarda o estado atual antes de voltar', (t) => {
  const { file } = setup(t);
  fs.writeFileSync(file, botoes('atual'));
  keepBeforeRestore(file);
  assert.equal(fs.readFileSync(path.join(backupDirOf(file), 'antes-de-restaurar.json'), 'utf8'), botoes('atual'));
});

test('lista vem da mais nova e deixa de fora copia ilegivel', (t) => {
  const { file } = setup(t);
  fs.mkdirSync(backupDirOf(file), { recursive: true });
  fs.writeFileSync(backupFileOf(file, '2026-12-20'), botoes('a', 'b'));
  fs.writeFileSync(backupFileOf(file, '2026-12-22'), JSON.stringify([{ id: 'p', kind: 'folder' }, { id: 'q' }]));
  fs.writeFileSync(backupFileOf(file, '2026-12-21'), '{ quebrado');
  assert.deepEqual(readBackups(file), [
    { date: '2026-12-22', buttons: 1 },
    { date: '2026-12-20', buttons: 2 },
  ]);
});
