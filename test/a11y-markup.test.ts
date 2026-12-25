import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openerOf, staysActive } from '../public/modal-focus.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = ['index.html', path.join('config', 'index.html')].map((file) => ({
  file,
  html: fs.readFileSync(path.join(root, 'public', file), 'utf8'),
}));

function openingTagOf(html: string, id: string) {
  const match = html.match(new RegExp(`<[^>]*\\bid="${id}"[^>]*>`));
  assert.ok(match, `#${id} não encontrado`);
  return match[0];
}

test('o aviso (toast) é anunciado pelo leitor de tela em todas as telas', () => {
  for (const { file, html } of pages) {
    assert.match(openingTagOf(html, 'toast'), /role="status"|aria-live="(polite|assertive)"/, file);
  }
});

test('as telas sobrepostas do deck são diálogos modais para o leitor de tela', () => {
  const { html } = pages[0];
  for (const id of ['audio-mixer', 'screens', 'apps', 'widget-panel']) {
    const tag = openingTagOf(html, id);
    assert.match(tag, /role="dialog"/, id);
    assert.match(tag, /aria-modal="true"/, id);
  }
});

test('com uma tela aberta, só ela, o aviso e a confirmação continuam ativos', () => {
  const top = { id: 'apps', tagName: 'SECTION' };
  const ativo = (node: object, modal: object | undefined = top) => staysActive(node as Element, modal as Element);
  assert.equal(ativo({ id: 'grid', tagName: 'MAIN' }), false);
  assert.equal(ativo(top), true);
  assert.equal(ativo({ id: 'toast', tagName: 'DIV' }), true);
  assert.equal(ativo({ id: '', tagName: 'DIALOG' }), true);
  assert.equal(staysActive({ id: 'grid', tagName: 'MAIN' } as Element, undefined), true);
});

test('o aviso de desligar depois é um dialog modal: fica ativo com painel aberto e acima da confirmação', () => {
  const source = fs.readFileSync(path.join(root, 'public', 'sleep-warn.js'), 'utf8');
  assert.match(source, /createElement\('dialog'\)/);
  assert.match(source, /\.showModal\(\)/);
  assert.equal(staysActive({ id: '', tagName: 'DIALOG' } as Element, { id: 'widget-panel' } as Element), true);
});

test('o foco volta para o último botão de fora que ainda existe', () => {
  const dentro = { isConnected: true };
  const fora = { isConnected: true };
  const sumiu = { isConnected: false };
  const modal = { contains: (n: unknown) => n === dentro } as Element;
  assert.equal(openerOf([fora, sumiu, dentro] as never[], modal), fora);
  assert.equal(openerOf([dentro] as never[], modal), null);
});
