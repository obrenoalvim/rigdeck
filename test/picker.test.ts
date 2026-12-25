import test from 'node:test';
import assert from 'node:assert';
// @ts-expect-error módulo do front (JS puro, sem tipos)
import { acronymOf, matchesQuery, parentOf, iconSrcFor, targetsOnDeck, cleanFolderName } from '../public/picker.js';

test('cleanFolderName apara o nome e só vale com 2 ou mais programas', () => {
  assert.strictEqual(cleanFolderName('  Jogos  ', 2), 'Jogos');
  assert.strictEqual(cleanFolderName('a'.repeat(40), 3), 'a'.repeat(30));
  assert.strictEqual(cleanFolderName('Jogos', 1), undefined);
  assert.strictEqual(cleanFolderName('   ', 2), undefined);
});

test('nome com emoji não é cortado no meio do caractere', () => {
  assert.strictEqual(acronymOf('🎮 Jogo'), '🎮J');
  assert.strictEqual(cleanFolderName('a'.repeat(29) + '😀', 2), 'a'.repeat(29) + '😀');
});

test('acronymOf e matchesQuery acham jogo pela sigla', () => {
  assert.strictEqual(acronymOf('Counter-Strike 2'), 'CS2');
  assert.ok(matchesQuery('Counter-Strike 2', 'cs2'));
  assert.ok(matchesQuery('Counter-Strike 2', 'strike'));
  assert.ok(!matchesQuery('Counter-Strike 2', 'dota'));
});

test('parentOf sobe uma pasta e termina na lista de locais', () => {
  assert.strictEqual(parentOf('C:\\Users\\Ana\\Jogos'), 'C:\\Users\\Ana');
  assert.strictEqual(parentOf('C:\\Users'), 'C:\\');
  assert.strictEqual(parentOf('C:\\'), null);
});

test('targetsOnDeck junta os targets dos passos em minusculas e ignora vazios', () => {
  const presets = [{ steps: [{ type: 'launch', target: 'C:\\A\\B.exe' }, { type: 'key', key: 'F11' }] }, {}, { steps: [{ type: 'launch', target: '' }, { type: 'close', target: 'C:\\A\\C.exe' }] }];
  assert.deepStrictEqual([...targetsOnDeck(presets)], ['c:\\a\\b.exe']);
  assert.strictEqual(targetsOnDeck([]).size, 0);
});

test('iconSrcFor: steam usa CDN, qualquer arquivo usa /api/icon, resto sem icone', () => {
  assert.match(iconSrcFor('steam://rungameid/730'), /apps\/730\/header\.jpg$/);
  assert.match(iconSrcFor('C:\\a\\script.ahk'), /^\/api\/icon\?path=/);
  assert.match(iconSrcFor('C:\\a\\b.exe'), /^\/api\/icon\?path=/);
  assert.strictEqual(iconSrcFor('C:\\pasta\\'), null);
  assert.strictEqual(iconSrcFor('https://x.com'), null);
});
