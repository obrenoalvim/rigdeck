import { test } from 'node:test';
import assert from 'node:assert/strict';

test('mixer carrega mesmo com o localStorage cheio', async () => {
  const node: any = new Proxy(function () {}, {
    get: (_, key) => (key === 'querySelectorAll' ? () => [] : key === 'then' ? undefined : node),
    apply: () => node,
    set: () => true,
  });
  Object.assign(globalThis, {
    document: node,
    window: node,
    localStorage: {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    },
  });
  const modulo: string = '../public/audio-mixer.js';
  await assert.doesNotReject(import(modulo));
});
