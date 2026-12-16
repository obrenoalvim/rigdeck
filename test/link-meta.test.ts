import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateAddress, parseTitle } from '../src/lib/link-meta.js';

test('isPrivateAddress barra rede local e loopback e libera endereço público', () => {
  for (const ip of ['127.0.0.1', '10.20.20.15', '192.168.0.1', '172.16.5.4', '169.254.1.1', '::1', 'fd00::1', '::ffff:192.168.1.2']) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
});

test('parseTitle lê o título e decodifica entidades', () => {
  assert.equal(parseTitle('<html><title> YouTube &amp; Música </title></html>'), 'YouTube & Música');
  assert.equal(parseTitle('<html></html>'), null);
  assert.equal(parseTitle('<title>GitHub · A mudança é constante · GitHub</title>'), 'GitHub');
  assert.equal(parseTitle('<title>Notion – The all-in-one workspace</title>'), 'Notion');
});
