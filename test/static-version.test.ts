import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { publicVersion, versionHtml } from '../src/lib/static-version.js';

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigdeck-static-'));
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'app.js'), 'export {};');
  fs.writeFileSync(path.join(dir, 'sub', 'a.js'), 'export {};');
  return dir;
}

test('publicVersion e estavel e tem 12 caracteres hexadecimais', () => {
  const dir = tempDir();
  try {
    const v = publicVersion(dir);
    assert.match(v, /^[0-9a-f]{12}$/);
    assert.strictEqual(publicVersion(dir), v);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('publicVersion muda quando um arquivo muda', () => {
  const dir = tempDir();
  try {
    const antes = publicVersion(dir);
    fs.writeFileSync(path.join(dir, 'sub', 'a.js'), 'export const x = 1;');
    assert.notStrictEqual(publicVersion(dir), antes);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('versionHtml troca so stylesheet, modulepreload e script module', () => {
  const html = [
    '<link rel="icon" href="/icon.svg" type="image/svg+xml">',
    '<link rel="manifest" href="/manifest.json" />',
    '<link rel="stylesheet" href="/style.css" />',
    '<link href="/style2.css" rel="stylesheet">',
    '<link rel="modulepreload" href="/api.js" />',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=X" />',
    '<script type="module" src="/app.js"></script>',
    '<script src="/classic.js"></script>',
    '<script>try{var t=1}catch(e){}</script>',
    '<a href="/api/export">x</a>',
    '<video src="/nosleep.mp4"></video>',
  ].join('\n');
  const out = versionHtml(html, 'abc123def456');
  assert.ok(out.includes('<link rel="stylesheet" href="/v/abc123def456/style.css" />'));
  assert.ok(out.includes('<link href="/v/abc123def456/style2.css" rel="stylesheet">'));
  assert.ok(out.includes('<link rel="modulepreload" href="/v/abc123def456/api.js" />'));
  assert.ok(out.includes('<script type="module" src="/v/abc123def456/app.js"></script>'));
  assert.ok(out.includes('<link rel="icon" href="/icon.svg"'));
  assert.ok(out.includes('<link rel="manifest" href="/manifest.json"'));
  assert.ok(out.includes('<script src="/classic.js"></script>'));
  assert.ok(out.includes('href="https://fonts.googleapis.com/css2?family=X"'));
  assert.ok(out.includes('<a href="/api/export">'));
  assert.ok(out.includes('<video src="/nosleep.mp4">'));
});
