import { test, mock, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProfiles } from '../src/lib/profiles.js';

function setup(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-indice-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { file: path.join(dir, 'presets.json'), base: path.join(dir, 'presets') };
}

test('renomeia perfil, inclusive o padrão, e recusa perfil inexistente', (t) => {
  const { file } = setup(t);
  const profiles = createProfiles(file);
  const work = profiles.create('Trabalho', false);
  assert.equal(profiles.rename(work.id, 'Escritório'), true);
  assert.equal(profiles.rename('default', 'Principal'), true);
  assert.equal(profiles.rename('naoexiste', 'X'), false);
  assert.deepEqual(createProfiles(file).read().profiles.map((p) => p.name), ['Principal', 'Escritório']);
});

test('índice cortado no meio volta para a cópia .bak', (t) => {
  const { file, base } = setup(t);
  const profiles = createProfiles(file);
  profiles.create('Trabalho', false);
  profiles.create('Jogos', false);
  const index = `${base}.profiles.json`;
  const text = fs.readFileSync(index, 'utf8');
  fs.writeFileSync(index, text.slice(0, text.length / 2));
  assert.deepEqual(profiles.read().profiles.map((p) => p.name), ['Padrão', 'Trabalho', 'Jogos']);
});

test('índice vazio sem .bak monta os perfis pelos arquivos e mantém os botões', (t) => {
  const { file, base } = setup(t);
  const profiles = createProfiles(file);
  const first = profiles.create('Trabalho', false);
  const second = profiles.create('Jogos', false);
  const buttons = '[{"id":"b1","name":"Botão"}]';
  fs.writeFileSync(`${base}.${second.id}.json`, buttons);
  fs.writeFileSync(`${base}.notas.json`, '[]');
  fs.rmSync(`${base}.profiles.json.bak`);
  fs.writeFileSync(`${base}.profiles.json`, '');
  const [a, b] = [first.id, second.id].sort();
  assert.deepEqual(createProfiles(file).read().profiles, [
    { id: 'default', name: 'Padrão' },
    { id: a, name: 'Perfil 1' },
    { id: b, name: 'Perfil 2' },
  ]);
  assert.equal(fs.readFileSync(`${base}.${second.id}.json`, 'utf8'), buttons);
});

test('registra no log uma vez ao usar a cópia de recuperação', (t) => {
  const { file, base } = setup(t);
  const profiles = createProfiles(file);
  profiles.create('Trabalho', false);
  profiles.create('Jogos', false);
  fs.writeFileSync(`${base}.profiles.json`, '{');
  const logSpy = mock.method(console, 'log', () => {});
  t.after(() => logSpy.mock.restore());
  profiles.read();
  profiles.read();
  profiles.read();
  const messages = logSpy.mock.calls.filter((c) => c.arguments.some((a) => typeof a === 'string' && a.startsWith('perfis:')));
  assert.equal(messages.length, 1);
});
