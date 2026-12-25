import test from 'node:test';
import assert from 'node:assert';
import { applyGsi, cfgText, EMPTY_CS2, libraryPathsOf, liveBomb } from '../src/lib/cs2.js';
import { readBombStatus, signedSlack } from '../public/widgets/cs2-core.js';

const plantedBody = (phase: string, ends: string, kit = true) => ({
  round: { bomb: 'planted' },
  phase_countdowns: { phase, phase_ends_in: ends },
  player: { team: 'CT', state: { defusekit: kit } },
});

test('applyGsi: cada envio do jogo substitui o anterior, sem sobra de outra partida', () => {
  const first = applyGsi(EMPTY_CS2, { map: { name: 'de_mirage', round: 5, team_ct: { score: 3 }, team_t: { score: 2 } } }, 1000);
  assert.deepStrictEqual([first.map, first.round, first.scoreCT, first.scoreT], ['de_mirage', 5, 3, 2]);
  const menu = applyGsi(first, { player: {} }, 2000);
  assert.strictEqual(menu.connected, true);
  assert.strictEqual(menu.map, null);
});

test('bomba usa o tempo do jogo, guarda a explosao durante o defuse e some depois', () => {
  const planted = applyGsi(EMPTY_CS2, plantedBody('bomb', '20'), 1000);
  assert.strictEqual(planted.bomb?.blowAt, 21000);
  const defusing = applyGsi(planted, plantedBody('defuse', '4'), 11000);
  assert.strictEqual(defusing.bomb?.blowAt, 21000);
  assert.strictEqual(defusing.bomb?.defuseAt, 15000);
  assert.strictEqual(applyGsi(defusing, { round: { bomb: 'defused' } }, 15000).bomb, null);
  assert.strictEqual(applyGsi(EMPTY_CS2, { round: { bomb: 'planted' } }, 1000).bomb?.blowAt, 41000);
  assert.ok(liveBomb(planted.bomb, 23000));
  assert.strictEqual(liveBomb(planted.bomb, 24001), null);
});

test('conta do defuse: sem kit, so com kit, sem tempo e defusando', () => {
  const at = (leftMs: number, extra = {}) => readBombStatus({ blowAt: leftMs, defuseAt: null, kit: true, counter: true, ...extra }, 0);
  assert.strictEqual(at(10500).verdict, 'free');
  assert.strictEqual(at(9500).verdict, 'kit');
  assert.strictEqual(at(5000).verdict, 'late');
  assert.strictEqual(at(9500, { kit: false }).detail, 'você está sem kit');
  assert.strictEqual(at(10000, { defuseAt: 4000 }).detail, 'termina 6s antes');
  assert.strictEqual(at(10000, { defuseAt: 12000 }).verdict, 'lost');
  assert.strictEqual(signedSlack(2.9), '+2s');
  assert.strictEqual(signedSlack(-2.1), '−3s');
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
