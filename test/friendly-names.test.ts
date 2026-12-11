import test from 'node:test';
import assert from 'node:assert';
import { prettifyProcessName, pickDisplayName } from '../src/lib/friendly-names.js';

test('prettifyProcessName tira sufixo, troca _ por espaco e capitaliza', () => {
  assert.strictEqual(prettifyProcessName('WhatsApp.Root'), 'WhatsApp');
  assert.strictEqual(prettifyProcessName('brave'), 'Brave');
  assert.strictEqual(prettifyProcessName('my_app'), 'My app');
});

test('pickDisplayName usa a descricao do exe quando util', () => {
  assert.strictEqual(pickDisplayName('Brave Browser', 'brave'), 'Brave Browser');
  assert.strictEqual(pickDisplayName('', 'WhatsApp.Root'), 'WhatsApp');
  assert.strictEqual(pickDisplayName('Application', 'Taskmgr'), 'Taskmgr');
  assert.strictEqual(pickDisplayName(null, 'brave'), 'Brave');
});
