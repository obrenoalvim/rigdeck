import test from 'node:test';
import assert from 'node:assert/strict';
import { noneText, batteryFace, isLow, lowAlerts, tileRows } from '../public/widgets/battery-core.js';

const aparelho = (key: string, percent: number, charging = false) => ({ key, name: `Aparelho ${key}`, percent, charging });

test('aviso de bateria baixa dispara uma vez por queda', () => {
  const primeiro = lowAlerts([aparelho('a', 18)], []);
  assert.deepEqual(primeiro.fire.map((d) => d.key), ['a']);
  const depois = lowAlerts([aparelho('a', 15)], primeiro.alerted);
  assert.deepEqual(depois.fire, []);
});

test('depois de 30% o aviso volta a valer, e carregando não avisa', () => {
  const alertado = ['a'];
  assert.deepEqual(lowAlerts([aparelho('a', 25)], alertado).fire, []);
  const rearmado = lowAlerts([aparelho('a', 31)], alertado);
  assert.deepEqual(rearmado.alerted, []);
  assert.deepEqual(lowAlerts([aparelho('a', 18)], rearmado.alerted).fire.map((d) => d.key), ['a']);
  assert.deepEqual(lowAlerts([aparelho('b', 10, true)], []).fire, []);
});

test('20% ou menos e não carregando é baixo', () => {
  assert.equal(isLow(aparelho('a', 20)), true);
  assert.equal(isLow(aparelho('a', 21)), false);
  assert.equal(isLow(aparelho('a', 5, true)), false);
});

test('1x1 mostra a menor carga com o número escrito', () => {
  assert.deepEqual(batteryFace([aparelho('a', 12), aparelho('b', 80)]), { value: '12%', sub: 'Aparelho a', low: true });
});

test('tecla larga mostra as menores cargas e diz quantas faltam', () => {
  const lista = [10, 20, 30, 40, 50].map((n) => aparelho(String(n), n));
  assert.deepEqual(tileRows(lista, '2x1'), { shown: lista.slice(0, 2), more: 3 });
  assert.deepEqual(tileRows(lista.slice(0, 3), '2x1'), { shown: lista.slice(0, 3), more: 0 });
  assert.deepEqual(tileRows(lista, '2x2'), { shown: lista, more: 0 });
});

test('sem aparelho com bateria a frase diz isso, sem parecer erro', () => {
  assert.deepEqual(batteryFace([]), { value: 'Baterias', sub: noneText(), low: false });
});
