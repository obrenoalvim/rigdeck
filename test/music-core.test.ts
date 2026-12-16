import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mmss, musicTime } from '../public/widgets/music-core.js';

test('mmss formata minutos e segundos', () => {
  assert.equal(mmss(0), '0:00');
  assert.equal(mmss(65.9), '1:05');
});

test('musicTime anda com o relógio só enquanto toca e não passa da duração', () => {
  const np = { title: 'X', duration: 200, position: 100, playing: true, at: 1000 };
  assert.deepEqual(musicTime(np, 11000), { ratio: 0.55, position: '1:50', duration: '3:20' });
  assert.equal(musicTime({ ...np, playing: false }, 11000)?.position, '1:40');
  assert.equal(musicTime(np, 1_000_000)?.position, '3:20');
  assert.equal(musicTime({ title: 'X', duration: 0, position: 0 }), null);
});
