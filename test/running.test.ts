import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runningPresetIds } from '../src/lib/running.js';
import type { Preset } from '../src/types.js';

const presets: Preset[] = [
  { id: 's', name: 'Spotify', steps: [{ type: 'launch', target: 'C:\\x\\Spotify.exe' }] },
  { id: 'f', name: 'Jogos', kind: 'folder' },
  { id: 'g', name: 'CS2', parentId: 'f', steps: [{ type: 'launch', target: 'C:\\g\\cs2.exe' }] },
  { id: 'k', name: 'Tecla', steps: [{ type: 'key', key: 'X' }] },
];

test('preset de app aparece quando o processo roda', () => {
  assert.deepEqual(runningPresetIds(presets, new Set(['spotify'])), ['s']);
});

test('pasta acende quando um descendente roda', () => {
  assert.deepEqual(runningPresetIds(presets, new Set(['cs2'])), ['f', 'g']);
});

test('processo digitado com .exe também acende o preset', () => {
  const comExe: Preset[] = [{ id: 'x', name: 'Spotify', steps: [{ type: 'launch', target: 'C:\\x\\spotify.exe', processName: 'Spotify.exe' }] }];
  assert.deepEqual(runningPresetIds(comExe, new Set(['spotify'])), ['x']);
});

test('nada acende sem processo rodando', () => {
  assert.deepEqual(runningPresetIds(presets, new Set()), []);
});
