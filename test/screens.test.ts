import test from 'node:test';
import assert from 'node:assert';
import { captureScreen, MonitorNotFoundError } from '../src/lib/screens.js';

test('captureScreen devolve um JPEG do monitor principal', async () => {
  const image = await captureScreen(0);
  assert.deepStrictEqual([...image.subarray(0, 3)], [0xff, 0xd8, 0xff]);
});

test('captureScreen rejeita com MonitorNotFoundError quando o indice nao existe', async () => {
  await assert.rejects(captureScreen(99), MonitorNotFoundError);
});
