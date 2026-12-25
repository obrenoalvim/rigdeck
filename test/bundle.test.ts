import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planBundle } from '../src/lib/bundle.js';
import type { Preset } from '../src/types.js';

function counterIds() {
  let n = 0;
  return () => `new-${++n}`;
}

test('planBundle refaz os ids e aponta os filhos para as novas pastas', () => {
  const items: Preset[] = [
    { id: 'raiz', name: 'Jogos', kind: 'folder', parentId: null },
    { id: 'sub', name: 'Indie', kind: 'folder', parentId: 'raiz' },
    { id: 'jogo', name: 'Hades', kind: 'launcher', parentId: 'sub' },
  ];
  const result = planBundle(items, 'destino', counterIds());
  assert.ok('presets' in result);
  const [raiz, sub, jogo] = result.presets;
  assert.deepEqual([raiz.id, sub.id, jogo.id], ['new-1', 'new-2', 'new-3']);
  assert.equal(raiz.parentId, 'destino');
  assert.equal(sub.parentId, raiz.id);
  assert.equal(jogo.parentId, sub.id);
  assert.equal(items[0].id, 'raiz');
});

test('planBundle recusa referência para pasta fora do arquivo', () => {
  const items: Preset[] = [{ id: 'a', name: 'Solto', kind: 'launcher', parentId: 'fora' }];
  assert.deepEqual(planBundle(items, null, counterIds()), { error: '"Solto" aponta para uma pasta fora do arquivo', errorKey: '"{nome}" aponta para uma pasta fora do arquivo', errorVars: { nome: 'Solto' } });
  const abaixo: Preset[] = [{ id: 'b', name: 'Filho', kind: 'launcher', parentId: 'a' }, ...items];
  assert.deepEqual(planBundle(abaixo, null, counterIds()), { error: '"Solto" aponta para uma pasta fora do arquivo', errorKey: '"{nome}" aponta para uma pasta fora do arquivo', errorVars: { nome: 'Solto' } });
});

test('planBundle recusa ciclo de pastas, inclusive pasta dentro de si mesma', () => {
  const dois: Preset[] = [
    { id: 'a', name: 'A', kind: 'folder', parentId: 'b' },
    { id: 'b', name: 'B', kind: 'folder', parentId: 'a' },
  ];
  assert.deepEqual(planBundle(dois, null, counterIds()), { error: '"A" forma um ciclo de pastas', errorKey: '"{nome}" forma um ciclo de pastas', errorVars: { nome: 'A' } });
  const si: Preset[] = [{ id: 'a', name: 'Eu', kind: 'folder', parentId: 'a' }];
  assert.deepEqual(planBundle(si, null, counterIds()), { error: '"Eu" forma um ciclo de pastas', errorKey: '"{nome}" forma um ciclo de pastas', errorVars: { nome: 'Eu' } });
});

test('planBundle recusa ids repetidos no arquivo', () => {
  const items: Preset[] = [
    { id: 'a', name: 'Um', kind: 'launcher', parentId: null },
    { id: 'a', name: 'Dois', kind: 'launcher', parentId: null },
  ];
  assert.deepEqual(planBundle(items, null, counterIds()), { error: 'há botões com o mesmo id no arquivo' });
});
