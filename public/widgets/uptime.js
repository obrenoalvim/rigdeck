import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { askSite } from './uptime-ask.js';
import { barsOf, checkInto, detailText, hostOf, nameOf, onLocalClock, POLL_MS, sinceText, uptimeFace } from './uptime-core.js';

const cache = new Map();

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

function loadView(preset) {
  const entry = cache.get(preset.id) ?? { view: null, at: 0, pending: false };
  cache.set(preset.id, entry);
  if (!entry.pending && Date.now() - entry.at >= POLL_MS) {
    entry.pending = true;
    entry.at = Date.now();
    api(`/widgets/uptime/${preset.id}`)
      .then((view) => {
        entry.view = onLocalClock(view, Date.now());
      })
      .catch(() => {})
      .finally(() => {
        entry.pending = false;
        refreshWidgetTiles();
      });
  }
  return entry;
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'), el('span', 'widget-sub'));
  const entry = loadView(preset);
  const shown = uptimeFace(entry.view, nameOf(preset.widget?.options), Date.now());
  const [valueNode, nameNode, detailNode] = face.children;
  face.dataset.state = shown.state;
  setText(valueNode, shown.value);
  setText(nameNode, shown.name);
  setText(detailNode, shown.detail);
}

function openUptimePanel(host, preset) {
  host.classList.add('widget-col');
  const state = el('div', 'widget-big');
  const detail = el('div', 'widget-sub');
  const since = el('div', 'widget-sub');
  const bars = el('div', 'uptime-bars');
  bars.setAttribute('role', 'img');
  const check = el('button', 'btn-solid', t('CONSULTAR AGORA'));
  check.type = 'button';
  const open = el('button', 'btn-ghost', t('ABRIR NO PC'));
  open.type = 'button';
  const change = el('button', 'btn-ghost', t('TROCAR ENDEREÇO'));
  change.type = 'button';
  host.append(state, detail, since, bars, check, open, change);

  let rendered = null;
  const tick = () => {
    const entry = loadView(preset);
    const shown = uptimeFace(entry.view, nameOf(preset.widget?.options), Date.now());
    setText(state, shown.value);
    setText(detail, detailText(entry.view));
    setText(since, entry.view ? sinceText(entry.view.since, Date.now()) : '');
    if (entry.view && entry.view !== rendered) {
      rendered = entry.view;
      const items = barsOf(entry.view.history);
      bars.setAttribute('aria-label', t('Últimas {total} consultas de {site}', { total: items.length, site: hostOf(preset.widget?.options?.address) }));
      bars.replaceChildren(
        ...items.map((bar) => {
          const node = el('span', `uptime-bar ${bar.state}`, bar.mark);
          node.style.height = `${bar.height}%`;
          node.title = bar.label;
          return node;
        })
      );
    }
  };

  check.onclick = async () => {
    check.disabled = true;
    try {
      await checkInto(() => loadView(preset), () => api(`/widgets/uptime/${preset.id}/check`, { method: 'POST' }));
      refreshWidgetTiles();
      tick();
    } catch (e) {
      showToast(t('Erro consultando o site: {erro}', { erro: e.message }), false);
    } finally {
      check.disabled = false;
    }
  };
  open.onclick = async () => {
    try {
      await api(`/widgets/uptime/${preset.id}/open`, { method: 'POST' });
    } catch (e) {
      showToast(t('Erro abrindo o site: {erro}', { erro: e.message }), false);
    }
  };

  change.onclick = async () => {
    const options = await askSite(preset.widget?.options);
    if (!options) return;
    const widget = { ...preset.widget, options };
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      cache.delete(preset.id);
      rendered = null;
      bars.replaceChildren();
      refreshWidgetTiles();
      tick();
    } catch (e) {
      showToast(t('Erro salvando o endereço: {erro}', { erro: e.message }), false);
    }
  };

  tick();
  const timer = setInterval(tick, 1000);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'uptime',
  label: 'Site no ar',
  icon: '🌐',
  category: 'Sistema',
  description: 'Mostra se um endereço responde e em quanto tempo',
  onAdd: askSite,
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openUptimePanel,
});
