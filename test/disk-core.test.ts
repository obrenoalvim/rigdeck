import { test } from 'node:test';
import assert from 'node:assert/strict';
import './pt-locale.js';
import { diskFace, formatBytes, isLow, pickDisk, usedPercent } from '../public/widgets/disk-core.js';

const GB = 1024 ** 3;
const TB = 1024 ** 4;

test('bytes em base 1024 com vírgula pt-BR', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512 * 1024 ** 2), '512 MB');
  assert.equal(formatBytes(128 * GB), '128 GB');
  assert.equal(formatBytes(1.2 * TB), '1,2 TB');
});

test('uso e alerta seguem o espaço livre', () => {
  assert.equal(usedPercent({ drive: 'C:', freeBytes: 250, totalBytes: 1000 }), 75);
  assert.equal(isLow({ drive: 'C:', freeBytes: 9, totalBytes: 100 }), true);
  assert.equal(isLow({ drive: 'C:', freeBytes: 10, totalBytes: 100 }), false);
});

test('escolhe a unidade salva ou, sem ela, a com menos espaço livre', () => {
  const disks = [
    { drive: 'C:', freeBytes: 50 * GB, totalBytes: 100 * GB },
    { drive: 'D:', freeBytes: 5 * GB, totalBytes: 100 * GB },
  ];
  assert.equal(pickDisk(disks, 'C:').drive, 'C:');
  assert.equal(pickDisk(disks, 'Z:').drive, 'D:');
  assert.equal(pickDisk(disks, undefined).drive, 'D:');
  assert.equal(pickDisk([...disks, { drive: 'E:', freeBytes: 0, totalBytes: 4 * GB }], undefined).drive, 'D:');
  assert.equal(pickDisk([], 'C:'), null);
});

test('rosto mostra letra, livre e alerta', () => {
  const disks = [{ drive: 'D:', freeBytes: 5 * GB, totalBytes: 100 * GB }];
  assert.deepEqual(diskFace(disks, undefined), { value: 'D:', sub: '5 GB livres', usedPercent: 95, low: true });
  assert.equal(diskFace([], undefined), null);
});
