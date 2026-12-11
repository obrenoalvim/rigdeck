import test from 'node:test';
import assert from 'node:assert';
import { applyGsi, cfgText, EMPTY_CS2, libraryPathsOf } from '../src/lib/cs2.js';

test('applyGsi: partes ausentes mantem o valor anterior', () => {
  const first = applyGsi(EMPTY_CS2, { map: { name: 'de_mirage', team_ct: { score: 3 }, team_t: { score: 2 } } }, 1000);
  const second = applyGsi(first, { player: { state: { health: 80 } } }, 2000);
  assert.strictEqual(second.connected, true);
  assert.strictEqual(second.map, 'de_mirage');
  assert.strictEqual(second.scoreCT, 3);
  assert.strictEqual(second.health, 80);
  assert.strictEqual(second.updatedAt, 2000);
});

test('applyGsi: bombPlantedAt so marca na transicao para planted e limpa depois', () => {
  const idle = applyGsi(EMPTY_CS2, { round: { phase: 'live' } }, 1000);
  assert.strictEqual(idle.bombPlantedAt, null);
  const planted = applyGsi(idle, { round: { bomb: 'planted' } }, 5000);
  assert.strictEqual(planted.bombPlantedAt, 5000);
  const still = applyGsi(planted, { round: { bomb: 'planted' } }, 9000);
  assert.strictEqual(still.bombPlantedAt, 5000);
  const exploded = applyGsi(still, { round: { bomb: 'exploded' } }, 12000);
  assert.strictEqual(exploded.bombPlantedAt, null);
});

test('cfgText: contem token e porta', () => {
  const text = cfgText('tok-123', 4321);
  assert.match(text, /"uri" "http:\/\/127\.0\.0\.1:4321\/api\/cs2\/gsi"/);
  assert.match(text, /"token" "tok-123"/);
  assert.ok(text.startsWith('"RigDeck"\n{\n'));
});

test('libraryPathsOf: le os caminhos do libraryfolders.vdf com barras escapadas', () => {
  const vdf = '"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Program Files\\\\Steam"\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\Jogos"\n\t}\n}';
  assert.deepStrictEqual(libraryPathsOf(vdf), ['C:\\Program Files\\Steam', 'D:\\Jogos']);
});
