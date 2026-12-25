import { dateLocale, t } from '../i18n.js';

export const METRICS = {
  cpu: { label: 'Processador' },
  ram: { label: 'Memória' },
  disk: { label: 'Disco' },
};

export const HISTORY_SIZE = 40;
const LOW_PERCENT = 90;
const CHART_W = 100;
const CHART_H = 40;

const formatNumber = (n) => n.toLocaleString(dateLocale(), { maximumFractionDigits: 1 });
const clampPercent = (value) => Math.min(100, Math.max(0, value));
const round = (value) => Math.round(value * 10) / 10;

export function normalizeMetric(metric) {
  return Object.hasOwn(METRICS, metric) ? metric : 'cpu';
}

export function percentOf(stats, metric) {
  const raw = { cpu: stats?.cpuPercent, ram: stats?.ramPercent, disk: stats?.diskPercent }[normalizeMetric(metric)];
  return Number.isFinite(raw) ? clampPercent(raw) : null;
}

function detailOf(stats, metric) {
  if (metric === 'ram') return t('{usado} de {total} GB', { usado: formatNumber(stats.ramUsedGB), total: formatNumber(stats.ramTotalGB) });
  if (metric === 'disk') return t('{livre} GB livres', { livre: formatNumber(stats.diskFreeGB) });
  return t('Todos os núcleos');
}

export function perfRows(stats) {
  if (!stats) return [];
  return Object.keys(METRICS).map((metric) => {
    const percent = percentOf(stats, metric);
    return {
      metric,
      label: METRICS[metric].label,
      percent,
      value: percent === null ? '--' : `${formatNumber(percent)}%`,
      detail: percent === null ? t('Sem dado') : detailOf(stats, metric),
      low: percent !== null && percent > LOW_PERCENT,
    };
  });
}

export function perfFace(stats, preferred) {
  const metric = normalizeMetric(preferred);
  const percent = percentOf(stats, metric);
  if (percent === null) return null;
  return { value: `${formatNumber(percent)}%`, sub: t(METRICS[metric].label), percent, low: percent > LOW_PERCENT };
}

export function pushSample(history, value) {
  return [...history, value].slice(-HISTORY_SIZE);
}

export function sparkPath(values) {
  const last = values.length - 1;
  return values
    .map((value, i) => {
      const x = last > 0 ? (i * CHART_W) / last : CHART_W;
      const y = CHART_H - (clampPercent(value) / 100) * CHART_H;
      return `${i ? 'L' : 'M'}${round(x)},${round(y)}`;
    })
    .join(' ');
}

export function chartLabel(label, values) {
  if (!values.length) return t('{medida}: sem histórico ainda', { medida: label });
  const current = values[values.length - 1];
  return t('{medida}: {atual}% agora, menor {menor}%, maior {maior}% nos últimos 2 minutos', {
    medida: label,
    atual: formatNumber(current),
    menor: formatNumber(Math.min(...values)),
    maior: formatNumber(Math.max(...values)),
  });
}
