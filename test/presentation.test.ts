import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESENTATION_KEYS, isPresentationKey, presentationSendKey } from '../src/lib/presentation.js';

test('a tela preta manda b minúsculo, sem Shift, e as outras teclas seguem iguais', () => {
  assert.deepEqual(PRESENTATION_KEYS.map(presentationSendKey), ['LEFT', 'RIGHT', 'F5', 'ESC', 'b']);
});

test('a lista fechada tem só as teclas do controle de slides', () => {
  assert.deepEqual([...PRESENTATION_KEYS], ['LEFT', 'RIGHT', 'F5', 'ESC', 'B']);
});

test('aceita só as teclas da lista, em maiúsculas', () => {
  for (const key of ['LEFT', 'RIGHT', 'F5', 'ESC', 'B']) assert.equal(isPresentationKey(key), true, key);
  for (const bad of ['F11', 'ENTER', 'ALT+F4', 'left', 'b', ' LEFT', '', undefined, null, 42, ['LEFT']]) {
    assert.equal(isPresentationKey(bad), false, String(bad));
  }
});
