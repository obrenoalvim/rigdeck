import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProfiles } from '../src/lib/profiles.js';

test('perfis guardam botões separados, copiam pasta com o conteúdo e o padrão não pode ser apagado', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-perfis-'));
  const profiles = createProfiles(path.join(dir, 'presets.json'));
  profiles.store.create({ id: 'pasta', name: 'Jogos', kind: 'folder' });
  profiles.store.create({ id: 'cs', name: 'CS2', parentId: 'pasta' });
  const work = profiles.create('Trabalho', false);
  assert.equal(profiles.read().active, work.id);
  assert.deepEqual(profiles.store.list(), []);
  assert.ok(profiles.activate('default'));
  assert.equal(profiles.store.list().length, 2);
  assert.equal(profiles.remove('default'), false);
  assert.ok(profiles.copyTo('pasta', work.id));
  assert.ok(profiles.activate(work.id));
  const copied = profiles.store.list();
  assert.equal(copied.length, 2);
  assert.equal(copied.find((p) => p.name === 'CS2')?.parentId, copied.find((p) => p.name === 'Jogos')?.id);
  assert.ok(profiles.remove(work.id));
  assert.equal(profiles.read().active, 'default');
  fs.rmSync(dir, { recursive: true, force: true });
});
