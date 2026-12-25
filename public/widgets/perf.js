import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { METRICS, chartLabel, normalizeMetric, perfFace, perfRows, percentOf, pushSample, sparkPath } from './perf-core.js';

const PERF_MS = 3000;
const SVG_NS = 'http://www.w3.org/2000/svg';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const history = Object.fromEntries(Object.keys(METRICS).map((metric) => [metric, []]));
const listeners = new Set();
let latest = null;

function record(stats) {
  latest = stats;
  for (const metric of Object.keys(history)) {
    const value = percentOf(stats, metric);
    if (value !== null) history[metric] = pushSample(history[metric], value);
  }
  for (const listener of listeners) listener();
}

async function sample() {
  const stats = await api('/stats');
  record(stats);
  return stats;
}

function barNode() {
  const bar = el('span', 'perf-bar');
  bar.append(el('span', 'perf-fill'));
  return bar;
}

function setBar(bar, percent) {
  bar.firstElementChild.style.width = `${percent ?? 0}%`;
}

function paintFace(face, stats, preset) {
  const view = perfFace(stats, preset.widget?.options?.metric);
  if (!view) return;
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'), barNode());
  const [valueNode, subNode, bar] = face.children;
  setText(valueNode, view.value);
  setText(subNode, view.sub);
  setBar(bar, view.percent);
  face.classList.toggle('perf-low', view.low);
}

function perfRow(metric, choose) {
  const btn = el('button', 'perf-row');
  btn.type = 'button';
  btn.dataset.metric = metric;
  const top = el('span', 'perf-top');
  const head = el('span', 'perf-head', t(METRICS[metric].label));
  const value = el('span', 'perf-value');
  top.append(head, value);
  const detail = el('span', 'widget-sub');
  const bar = barNode();
  btn.append(top, detail, bar);
  btn.onclick = () => choose(metric);
  return { btn, value, detail, bar };
}

function openPerfPanel(host, preset) {
  host.classList.add('widget-col');
  const reading = el('div', 'widget-sub', t('Lendo o PC...'));
  const list = el('div', 'perf-list');
  const chart = document.createElementNS(SVG_NS, 'svg');
  chart.setAttribute('class', 'perf-chart');
  chart.setAttribute('viewBox', '0 0 100 40');
  chart.setAttribute('preserveAspectRatio', 'none');
  chart.setAttribute('role', 'img');
  const line = document.createElementNS(SVG_NS, 'path');
  line.setAttribute('class', 'perf-line');
  chart.append(line);

  const choose = async (metric) => {
    const previous = preset.widget;
    preset.widget = { ...previous, options: { ...previous.options, metric } };
    refreshWidgetTiles();
    paint();
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget: preset.widget }) });
    } catch (e) {
      preset.widget = previous;
      refreshWidgetTiles();
      paint();
      showToast(t('Erro salvando medida: {erro}', { erro: e.message }), false);
    }
  };

  const rows = Object.keys(METRICS).map((metric) => perfRow(metric, choose));
  list.append(...rows.map((row) => row.btn));
  host.append(reading, list, chart);

  const paint = () => {
    const shown = normalizeMetric(preset.widget?.options?.metric);
    list.hidden = !latest;
    reading.hidden = Boolean(latest);
    perfRows(latest).forEach((view, i) => {
      const row = rows[i];
      setText(row.value, view.value);
      setText(row.detail, view.detail);
      setBar(row.bar, view.percent);
      row.btn.classList.toggle('chosen', view.metric === shown);
      row.btn.classList.toggle('perf-low', view.low);
      row.btn.setAttribute('aria-pressed', String(view.metric === shown));
    });
    line.setAttribute('d', sparkPath(history[shown]));
    chart.setAttribute('aria-label', chartLabel(t(METRICS[shown].label), history[shown]));
  };

  paint();
  listeners.add(paint);
  return () => {
    listeners.delete(paint);
  };
}

registerWidget({
  type: 'perf',
  label: 'Desempenho',
  icon: '📈',
  category: 'Sistema',
  description: 'Processador, memória e disco do PC, com gráfico',
  poll: { ms: PERF_MS, fetch: sample },
  renderTile: paintFace,
  openPanel: openPerfPanel,
});
