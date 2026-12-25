import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planWindow, type WindowState } from '../src/lib/window-place.js';
import type { Monitor } from '../src/types.js';

const principal: Monitor = { x: 0, y: 0, width: 1920, height: 1080, primary: true, work: { x: 0, y: 0, width: 1920, height: 1040 } };
const direita: Monitor = { x: 1920, y: 0, width: 2560, height: 1440, primary: false, work: { x: 1920, y: 0, width: 2560, height: 1400 } };
const esquerda: Monitor = { x: -1920, y: 0, width: 1920, height: 1080, primary: false, work: { x: -1920, y: 0, width: 1920, height: 1040 } };

function estado(left: number, top: number, right: number, bottom: number, extra: Partial<WindowState> = {}): WindowState {
  return { found: true, hwnd: 1, left, top, right, bottom, zoomed: false, minimized: false, topmost: false, ...extra };
}

test('metade esquerda ocupa a metade da área de trabalho do monitor onde a janela está', () => {
  const plano = planWindow('left', estado(100, 100, 900, 700), [principal, direita]);
  assert.deepEqual(plano, { ok: true, op: { op: 'place', rect: { left: 0, top: 0, right: 960, bottom: 1040 } } });
});

test('metade direita num monitor com coordenada negativa', () => {
  const plano = planWindow('right', estado(-1500, 100, -900, 700), [esquerda, principal]);
  assert.deepEqual(plano, { ok: true, op: { op: 'place', rect: { left: -960, top: 0, right: 0, bottom: 1040 } } });
});

test('mandar para o próximo monitor mantém a posição e o tamanho relativos', () => {
  const plano = planWindow('next-monitor', estado(100, 100, 900, 700), [principal, direita]);
  assert.deepEqual(plano, { ok: true, op: { op: 'place', rect: { left: 2053, top: 135, right: 3120, bottom: 943 } } });
});

test('próximo monitor volta para o primeiro da lista, inclusive com coordenada negativa', () => {
  const plano = planWindow('next-monitor', estado(2000, 100, 2800, 500), [esquerda, principal, direita]);
  assert.deepEqual(plano, { ok: true, op: { op: 'place', rect: { left: -1860, top: 74, right: -1260, bottom: 371 } } });
});

test('próximo monitor com um monitor só não faz nada e diz isso', () => {
  const plano = planWindow('next-monitor', estado(100, 100, 900, 700), [principal]);
  assert.deepEqual(plano, { ok: false, error: 'só existe um monitor, a janela ficou onde estava' });
});

test('maximizar alterna com restaurar', () => {
  assert.deepEqual(planWindow('maximize', estado(0, 0, 10, 10), [principal]), { ok: true, op: { op: 'maximize' } });
  assert.deepEqual(planWindow('maximize', estado(0, 0, 10, 10, { zoomed: true }), [principal]), { ok: true, op: { op: 'restore' } });
});

test('maximizar uma janela minimizada que estava maximizada maximiza, em vez de restaurar', () => {
  const plano = planWindow('maximize', estado(-32000, -32000, -31840, -31972, { zoomed: true, minimized: true }), [principal]);
  assert.deepEqual(plano, { ok: true, op: { op: 'maximize' } });
});

test('sempre visível alterna a janela', () => {
  assert.deepEqual(planWindow('topmost', estado(0, 0, 10, 10), [principal]), { ok: true, op: { op: 'topmost', on: true } });
  assert.deepEqual(planWindow('topmost', estado(0, 0, 10, 10, { topmost: true }), [principal]), { ok: true, op: { op: 'topmost', on: false } });
});

test('minimizar não depende da posição da janela', () => {
  assert.deepEqual(planWindow('minimize', estado(0, 0, 10, 10), [principal]), { ok: true, op: { op: 'minimize' } });
});
