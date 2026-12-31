import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, reorderSiblings } from '../src/lib/presets-store.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-presets-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

function tempFile(): string {
  return path.join(dir, `${Date.now()}-${Math.random()}.json`);
}

test('list retorna vazio quando arquivo nao existe', () => {
  const store = createStore(tempFile());
  assert.deepStrictEqual(store.list(), []);
});

test('create adiciona preset e persiste no arquivo', () => {
  const file = tempFile();
  const store = createStore(file);
  const preset = store.create({ id: 'a', name: 'Teste', steps: [] });
  assert.strictEqual(preset.id, 'a');
  assert.deepStrictEqual(store.list(), [{ id: 'a', name: 'Teste', steps: [] }]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), [{ id: 'a', name: 'Teste', steps: [] }]);
});

test('get retorna preset por id ou undefined', () => {
  const store = createStore(tempFile());
  store.create({ id: 'a', name: 'Teste', steps: [] });
  assert.strictEqual(store.get('a')?.name, 'Teste');
  assert.strictEqual(store.get('missing'), undefined);
});

test('update mescla dados mantendo o id', () => {
  const store = createStore(tempFile());
  store.create({ id: 'a', name: 'Velho', steps: [] });
  const updated = store.update('a', { name: 'Novo' });
  assert.strictEqual(updated?.name, 'Novo');
  assert.strictEqual(updated?.id, 'a');
  assert.strictEqual(store.update('missing', { name: 'x' }), null);
});

test('remove tira o preset da lista', () => {
  const store = createStore(tempFile());
  store.create({ id: 'a', name: 'Teste', steps: [] });
  assert.strictEqual(store.remove('a'), true);
  assert.deepStrictEqual(store.list(), []);
  assert.strictEqual(store.remove('a'), false);
});

test('reorderSiblings reordena so os irmaos, mantendo posicoes dos outros', () => {
  const list = [
    { id: 'A', parentId: null },
    { id: 'B', parentId: null },
    { id: 'X', parentId: 'F' },
    { id: 'C', parentId: null },
  ];
  assert.deepStrictEqual(
    reorderSiblings(list, null, ['C', 'A', 'B']).map((p) => p.id),
    ['C', 'A', 'X', 'B']
  );
  assert.deepStrictEqual(
    reorderSiblings(list, 'F', ['X']).map((p) => p.id),
    ['A', 'B', 'X', 'C']
  );
  assert.throws(() => reorderSiblings(list, null, ['A', 'B']), { message: 'lista nao bate com os itens da pasta' });
});

test('replaceAll troca a lista inteira (import)', () => {
  const file = tempFile();
  const store = createStore(file);
  store.create({ id: 'a', name: 'Velho', steps: [] });
  const novos = [{ id: 'b', name: 'Novo', steps: [] }];
  store.replaceAll(novos);
  assert.deepStrictEqual(store.list(), novos);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), novos);
});

test('replaceAll com arquivo cortado nao sobrescreve o .bak com o arquivo cortado', () => {
  const file = tempFile();
  const store = createStore(file);
  store.create({ id: 'a', name: 'Bom', steps: [] });
  store.create({ id: 'b', name: 'Tambem bom', steps: [] });
  fs.writeFileSync(file, '[{"id":"a","na');
  store.replaceAll([{ id: 'c', name: 'Novo', steps: [] }]);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')), [{ id: 'a', name: 'Bom', steps: [] }]);
});

test('arquivo cortado nao vira a copia do dia', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-copia-'));
  try {
    const file = path.join(dir, 'presets.json');
    fs.writeFileSync(file, '[{"id":"a","na');
    createStore(file, { dailyBackup: true }).replaceAll([{ id: 'c', name: 'Novo', steps: [] }]);
    assert.deepStrictEqual(fs.readdirSync(dir), ['presets.json']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
