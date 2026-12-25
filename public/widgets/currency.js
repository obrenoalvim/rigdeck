import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { CURRENCIES, CURRENCY_TTL_MS, quoteDateText, quoteFace } from './currency-core.js';

const RETRY_MS = 60_000;
const quotes = new Map();

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const pairOf = (preset) => ({
  from: preset.widget?.options?.from ?? 'USD',
  to: preset.widget?.options?.to ?? 'BRL',
});

function quoteOf(from, to) {
  if (from === to) return { rate: 1, previous: null, date: null };
  const key = `${from}/${to}`;
  const entry = quotes.get(key) ?? { at: 0, retryAt: 0, pending: false, quote: null };
  quotes.set(key, entry);
  const now = Date.now();
  if (!entry.pending && now - entry.at >= CURRENCY_TTL_MS && now >= entry.retryAt) {
    entry.pending = true;
    api(`/widgets/currency?from=${from}&to=${to}`)
      .then((quote) => {
        entry.quote = quote;
        entry.at = Date.now();
      })
      .catch(() => {
        entry.retryAt = Date.now() + RETRY_MS;
      })
      .finally(() => {
        entry.pending = false;
        refreshWidgetTiles();
      });
  }
  return entry.quote;
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'), el('span', 'widget-sub'));
  const [valueNode, pairNode, changeNode] = face.children;
  const { from, to } = pairOf(preset);
  const shown = quoteFace(quoteOf(from, to), from, to);
  setText(valueNode, shown.value);
  setText(pairNode, shown.pair);
  setText(changeNode, shown.change);
}

function currencySelect(value) {
  const select = el('select');
  for (const code of CURRENCIES) select.append(Object.assign(el('option', '', code), { value: code }));
  select.value = value;
  return select;
}

function openCurrencyPanel(host, preset) {
  host.classList.add('widget-col');
  let { from, to } = pairOf(preset);

  const big = el('div', 'widget-big');
  const pair = el('div', 'widget-sub');
  const change = el('div', 'widget-sub');
  const date = el('div', 'widget-sub');

  const fromSelect = currencySelect(from);
  const toSelect = currencySelect(to);
  const fromField = el('label', 'widget-field', `${t('De')} `);
  const toField = el('label', 'widget-field', `${t('Para')} `);
  fromField.append(fromSelect);
  toField.append(toSelect);
  const pairRow = el('div', 'currency-pair');
  pairRow.append(fromField, toField);
  const invert = el('button', 'btn-ghost', t('INVERTER'));
  invert.type = 'button';

  const tick = () => {
    const quote = quoteOf(from, to);
    const shown = quoteFace(quote, from, to);
    setText(big, shown.value);
    setText(pair, shown.pair);
    setText(change, shown.change);
    setText(date, quoteDateText(quote?.date));
  };

  const apply = async (next) => {
    const widget = { ...preset.widget, options: { ...preset.widget.options, ...next } };
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      ({ from, to } = pairOf(preset));
      fromSelect.value = from;
      toSelect.value = to;
      refreshWidgetTiles();
      tick();
    } catch (e) {
      fromSelect.value = from;
      toSelect.value = to;
      showToast(t('Erro salvando cotação: {erro}', { erro: e.message }), false);
    }
  };
  fromSelect.onchange = () => apply({ from: fromSelect.value });
  toSelect.onchange = () => apply({ to: toSelect.value });
  invert.onclick = () => apply({ from: to, to: from });

  host.append(big, pair, change, date, pairRow, invert);
  tick();
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'currency',
  label: 'Cotação',
  icon: '💱',
  category: 'Dia a dia',
  description: 'Quanto vale uma moeda em outra',
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openCurrencyPanel,
});
