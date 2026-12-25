import { test } from 'node:test';
import assert from 'node:assert/strict';
import './pt-locale.js';
import { HISTORY_SIZE, chartLabel, normalizeMetric, percentOf, perfFace, perfRows, pushSample, sparkPath } from '../public/widgets/perf-core.js';

const stats = {
  cpuPercent: 34,
  ramPercent: 35,
  ramUsedGB: 11.2,
  ramTotalGB: 32,
  diskPercent: 95,
  diskFreeGB: 210,
  diskTotalGB: 4000,
};

test('medida desconhecida ou ausente vira cpu', () => {
  assert.equal(normalizeMetric(undefined), 'cpu');
  assert.equal(normalizeMetric('toString'), 'cpu');
  assert.equal(normalizeMetric('ram'), 'ram');
});

test('percentual sem dado é null e fica entre 0 e 100', () => {
  assert.equal(percentOf({}, 'ram'), null);
  assert.equal(percentOf(null, 'cpu'), null);
  assert.equal(percentOf({ cpuPercent: 150 }, 'cpu'), 100);
  assert.equal(percentOf({ cpuPercent: -5 }, 'cpu'), 0);
});

test('linhas trazem valor, detalhe com vírgula pt-BR e alerta acima de 90%', () => {
  const rows = perfRows(stats);
  assert.deepEqual(
    rows.map((row) => [row.metric, row.value, row.detail, row.low]),
    [
      ['cpu', '34%', 'Todos os núcleos', false],
      ['ram', '35%', '11,2 de 32 GB', false],
      ['disk', '95%', '210 GB livres', true],
    ]
  );
  assert.deepEqual(perfRows(null), []);
});

test('rosto mostra a medida escolhida, padrão cpu', () => {
  assert.deepEqual(perfFace(stats, undefined), { value: '34%', sub: 'Processador', percent: 34, low: false });
  assert.deepEqual(perfFace(stats, 'disk'), { value: '95%', sub: 'Disco', percent: 95, low: true });
  assert.equal(perfFace(stats, 'ram').sub, 'Memória');
  assert.equal(perfFace(null, 'cpu'), null);
});

test('histórico para em 40 pontos e descarta os mais antigos', () => {
  let history = [];
  for (let i = 0; i < HISTORY_SIZE + 5; i++) history = pushSample(history, i);
  assert.equal(history.length, HISTORY_SIZE);
  assert.equal(history[0], 5);
  assert.equal(history.at(-1), HISTORY_SIZE + 4);
});

test('caminho do gráfico com 0, 1 e 40 pontos', () => {
  assert.equal(sparkPath([]), '');
  assert.equal(sparkPath([50]), 'M100,20');
  const path = sparkPath(Array(HISTORY_SIZE).fill(50));
  assert.equal(path.split(' ').length, HISTORY_SIZE);
  assert.ok(path.startsWith('M0,20 L'));
  assert.ok(path.endsWith(' L100,20'));
});

test('caminho do gráfico limita valores fora de 0 a 100', () => {
  assert.equal(sparkPath([-10, 150]), 'M0,40 L100,0');
});

test('nome acessível traz valor atual, menor e maior', () => {
  assert.equal(chartLabel('Processador', [20, 60, 34]), 'Processador: 34% agora, menor 20%, maior 60% nos últimos 2 minutos');
  assert.equal(chartLabel('Memória', []), 'Memória: sem histórico ainda');
});
