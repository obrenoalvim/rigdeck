import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(root, 'public', 'style.css'), 'utf8');
const themeCore = fs.readFileSync(path.join(root, 'public', 'theme-core.js'), 'utf8');

const THEME_IDS = [...themeCore.matchAll(/\{ id: '([a-z-]+)'/g)].map((m) => m[1]);

function blockVars(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start === -1) return {};
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const rootVars = blockVars(':root {');

test('todo tema da lista, exceto padrao, tem bloco data-theme', () => {
  for (const id of THEME_IDS.filter((t) => t !== 'padrao' && t !== 'auto')) {
    assert.ok(css.includes(`:root[data-theme="${id}"]`), `falta o bloco do tema ${id}`);
  }
});

for (const id of THEME_IDS.filter((t) => t !== 'padrao' && t !== 'auto')) {
  test(`contraste do tema ${id} sobre --bg e --panel`, () => {
    const vars = { ...rootVars, ...blockVars(`:root[data-theme="${id}"]`) };
    const minimo = id === 'contraste' ? 7 : 4.5;
    const checks: Array<[string, number]> = [
      ['text', 7],
      ['text-dim', minimo],
      ['accent', minimo],
      ['ok', minimo],
      ['fail', minimo],
    ];
    for (const fundo of [vars.bg, vars.panel]) {
      for (const [name, min] of checks) {
        const cor = vars[name];
        assert.ok(
          contrast(cor, fundo) >= min,
          `${id}: --${name} ${cor} contra ${fundo} = ${contrast(cor, fundo).toFixed(2)}, mínimo ${min}`
        );
      }
    }
  });
}

test('claros: destaque legível sobre o fundo suave da aba escolhida', () => {
  const canal = (cor: string, i: number) => parseInt(cor.slice(i, i + 2), 16);
  for (const id of ['papel', 'lavanda', 'menta']) {
    const { accent, bg } = blockVars(`:root[data-theme="${id}"]`);
    const suave = '#' + [1, 3, 5].map((i) => Math.round(canal(accent, i) * 0.14 + canal(bg, i) * 0.86).toString(16).padStart(2, '0')).join('');
    assert.ok(contrast(accent, suave) >= 4.5, `${id}: ${accent} contra ${suave} = ${contrast(accent, suave).toFixed(2)}`);
  }
});

test('claros: cor de destaque forte legível sobre --panel', () => {
  for (const id of ['papel', 'lavanda', 'menta']) {
    const vars = { ...rootVars, ...blockVars(`:root[data-theme="${id}"]`) };
    assert.ok(contrast(vars['accent-strong'], vars.panel) >= 4.5, `${id}: --accent-strong abaixo de 4.5 sobre --panel`);
  }
});
