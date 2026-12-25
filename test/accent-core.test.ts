import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accentVars, contrast, fitAccent, isHexColor, textOn } from '../public/accent-core.js';

const LIGHT = '#fffdf8';
const DARK = '#15181c';
const CORES = { preto: '#000000', branco: '#ffffff', amarelo: '#ffe600', azulEscuro: '#0b1f4d' };

test('cor escolhida fica com pelo menos 4,5:1 contra fundo claro e escuro', () => {
  for (const background of [LIGHT, DARK]) {
    for (const [nome, cor] of Object.entries(CORES)) {
      const ajustada = fitAccent(cor, background);
      assert.ok(contrast(ajustada, background) >= 4.5, `${nome} sobre ${background}`);
    }
  }
});

test('cor ajustada contra a superfície escura mais clara do mixer serve nas outras', () => {
  for (const [nome, cor] of Object.entries(CORES)) {
    const ajustada = fitAccent(cor, '#23272d');
    for (const fundo of ['#0c0d10', '#0f1114', '#1b1e23', '#23272d']) {
      assert.ok(contrast(ajustada, fundo) >= 4.5, `${nome} sobre ${fundo}`);
    }
  }
});

test('no Alto contraste a cor chega a 7:1 e o fundo suave do tema não é trocado', () => {
  for (const [nome, cor] of Object.entries(CORES)) {
    const vars = accentVars(cor, 'contraste', '#000000', '#262626');
    for (const fundo of ['#000000', '#262626']) {
      assert.ok(contrast(vars['--accent'], fundo) >= 7, `${nome} sobre ${fundo}`);
    }
    assert.equal(vars['--accent-strong'], vars['--accent']);
    assert.equal('--accent-soft' in vars, false);
  }
});

test('nos outros temas o mínimo continua 4,5:1 e o fundo suave acompanha a cor', () => {
  const vars = accentVars('#ff8a1e', undefined, DARK, '');
  assert.equal(vars['--accent'], '#ff8a1e');
  assert.equal(vars['--accent-soft'], 'color-mix(in srgb, #ff8a1e 16%, transparent)');
});

test('cor que já tem contraste suficiente não muda', () => {
  assert.equal(fitAccent('#ff8a1e', DARK), '#ff8a1e');
  assert.equal(fitAccent('#a34a00', LIGHT), '#a34a00');
});

test('amarelo sobre fundo claro é escurecido só o necessário, sem virar preto', () => {
  const ajustada = fitAccent(CORES.amarelo, LIGHT);
  assert.notEqual(ajustada, '#000000');
  assert.ok(contrast(ajustada, LIGHT) >= 4.5);
});

test('texto em cima da cor de destaque é preto ou branco, o que contrasta mais', () => {
  assert.equal(textOn('#ffe600'), '#000000');
  assert.equal(textOn('#0b1f4d'), '#ffffff');
  assert.equal(textOn('#a34a00'), '#ffffff');
});

test('aceita só #rrggbb', () => {
  assert.equal(isHexColor('#A1b2C3'), true);
  for (const valor of ['red', '#abc', '#gggggg', '#1234567', '', null, 123, undefined]) {
    assert.equal(isHexColor(valor), false, String(valor));
  }
});
