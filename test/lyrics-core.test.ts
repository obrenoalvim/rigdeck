import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeIndex, parseLrc } from '../public/widgets/lyrics-core.js';

test('parseLrc lê vários tempos na mesma linha e ordena tudo pelo tempo', () => {
  const lines = parseLrc('[00:20.00][00:05.50]Refrão\n[00:10.00]Verso');
  assert.deepEqual(lines, [
    { time: 5.5, text: 'Refrão' },
    { time: 10, text: 'Verso' },
    { time: 20, text: 'Refrão' },
  ]);
});

test('parseLrc aceita centésimos, milésimos e linha vazia', () => {
  assert.deepEqual(parseLrc('[01:02.345]Oi\n[01:03.5]\n'), [
    { time: 62.345, text: 'Oi' },
    { time: 63.5, text: '♪' },
  ]);
});

test('parseLrc aplica [offset:] ao tempo de cada linha', () => {
  assert.deepEqual(parseLrc('[offset:+500]\n[00:10.00]Oi\n[offset:-1000]\n[00:01.00]Tchau'), [
    { time: 2, text: 'Tchau' },
    { time: 9.5, text: 'Oi' },
  ]);
});

test('parseLrc não deixa tempo negativo e ignora texto que não é LRC', () => {
  assert.deepEqual(parseLrc('[offset:+5000]\n[00:01.00]Oi\nsem tempo nenhum'), [{ time: 0, text: 'Oi' }]);
  assert.deepEqual(parseLrc('lixo [xx:yy] quebrado\n\n'), []);
  assert.deepEqual(parseLrc(null), []);
});

test('activeIndex devolve a última linha já começada e -1 antes da primeira', () => {
  const lines = parseLrc('[00:05.00]A\n[00:10.00]B\n[00:15.00]C');
  assert.equal(activeIndex(lines, 0), -1);
  assert.equal(activeIndex(lines, 5), 0);
  assert.equal(activeIndex(lines, 12.4), 1);
  assert.equal(activeIndex(lines, 999), 2);
  assert.equal(activeIndex([], 3), -1);
});
