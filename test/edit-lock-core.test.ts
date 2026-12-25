import test from 'node:test';
import assert from 'node:assert/strict';
import { EDIT_LOCK_KEY, blockedByLock, readEditLock, writeEditLock } from '../public/edit-lock-core.js';

function fakeStorage(value: string | null | 'throw') {
  const map = new Map<string, string>();
  if (value !== null && value !== 'throw') map.set(EDIT_LOCK_KEY, value);
  return {
    getItem(key: string) {
      if (value === 'throw') throw new Error('indisponível');
      return map.get(key) ?? null;
    },
    setItem(key: string, v: string) {
      map.set(key, v);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('trava só com o valor "1"; ausente, estragado ou sem localStorage conta como destravado', () => {
  assert.equal(readEditLock(fakeStorage('1') as Storage), true);
  assert.equal(readEditLock(fakeStorage(null) as Storage), false);
  assert.equal(readEditLock(fakeStorage('{não é valor}') as Storage), false);
  assert.equal(readEditLock(fakeStorage('throw') as Storage), false);
});

test('ligar e desligar grava e apaga a chave', () => {
  const storage = fakeStorage(null);
  writeEditLock(storage as Storage, true);
  assert.equal(readEditLock(storage as Storage), true);
  writeEditLock(storage as Storage, false);
  assert.equal(readEditLock(storage as Storage), false);
});

test('travado bloqueia mover, redimensionar, menu de edição, adicionar aba/botão e escrever perfil', () => {
  for (const action of ['move', 'resize', 'edit-menu', 'add-tab', 'add-button', 'profile-write']) {
    assert.equal(blockedByLock(true, action), true, action);
    assert.equal(blockedByLock(false, action), false, action);
  }
});

test('ações de execução nunca são bloqueadas, travado ou não', () => {
  for (const action of ['run', 'kill', 'open-panel', 'profile-switch']) {
    assert.equal(blockedByLock(true, action), false, action);
  }
});
