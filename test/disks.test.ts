import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDiskReader } from '../src/lib/disks.js';

type Entry = { blocks: number; bavail: number; bsize: number } | 'fail' | 'hang';

function fakeStatfs(drives: Record<string, Entry>) {
  const calls: string[] = [];
  const statfs = async (path: string) => {
    calls.push(path);
    const entry = drives[path.slice(0, 2)] ?? 'fail';
    if (entry === 'fail') throw new Error('ENOENT');
    if (entry === 'hang') return new Promise<never>(() => {});
    return entry;
  };
  return { statfs, calls };
}

const C_DRIVE = { blocks: 1000, bavail: 250, bsize: 4096 };

test('lista só as unidades que respondem, com bytes livres e totais', async () => {
  const { statfs, calls } = fakeStatfs({ 'C:': C_DRIVE, 'D:': 'fail' });
  const readDisks = createDiskReader(statfs);
  const disks = await readDisks();
  assert.deepEqual(disks, [{ drive: 'C:', freeBytes: 250 * 4096, totalBytes: 1000 * 4096 }]);
  assert.equal(calls.length, 26);
  assert.ok(calls.includes('A:\\'));
});

test('unidade que não responde no tempo não segura as outras', async () => {
  const { statfs } = fakeStatfs({ 'C:': C_DRIVE, 'F:': 'hang' });
  const readDisks = createDiskReader(statfs, { timeoutMs: 20 });
  const disks = await readDisks();
  assert.deepEqual(disks.map((d) => d.drive), ['C:']);
});

test('unidade que estourou o tempo fica de fora por 5 minutos', async () => {
  let clock = 0;
  const { statfs, calls } = fakeStatfs({ 'C:': C_DRIVE, 'F:': 'hang' });
  const readDisks = createDiskReader(statfs, { now: () => clock, timeoutMs: 20, cacheMs: 0 });
  const hangCalls = () => calls.filter((p) => p.startsWith('F:')).length;

  await readDisks();
  assert.equal(hangCalls(), 1);
  clock += 60_000;
  await readDisks();
  assert.equal(hangCalls(), 1);
  clock += 300_000;
  await readDisks();
  assert.equal(hangCalls(), 2);
});

test('cache vale 30 segundos', async () => {
  let clock = 0;
  const { statfs, calls } = fakeStatfs({ 'C:': C_DRIVE });
  const readDisks = createDiskReader(statfs, { now: () => clock });
  await readDisks();
  const after = calls.length;
  clock += 29_000;
  await readDisks();
  assert.equal(calls.length, after);
  clock += 1_000;
  await readDisks();
  assert.equal(calls.length, after * 2);
});

test('pedidos simultâneos viram uma só leitura', async () => {
  const { statfs, calls } = fakeStatfs({ 'C:': C_DRIVE });
  const readDisks = createDiskReader(statfs);
  const [a, b] = await Promise.all([readDisks(), readDisks()]);
  assert.equal(calls.length, 26);
  assert.deepEqual(a, b);
});
