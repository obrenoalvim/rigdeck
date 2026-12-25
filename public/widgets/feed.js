import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { askFeed } from './feed-ask.js';
import { ageOf, feedNameOf, headlineOf, manualReady, onLocalClock, POLL_MS, statusText } from './feed-core.js';

const cache = new Map();
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

function entryOf(id) {
  let entry = cache.get(id);
  if (!entry) {
    entry = { view: null, at: 0, pending: false, manualAt: null };
    cache.set(id, entry);
  }
  return entry;
}

function loadView(preset) {
  const entry = entryOf(preset.id);
  if (!entry.pending && Date.now() - entry.at >= POLL_MS) {
    entry.pending = true;
    entry.at = Date.now();
    api(`/widgets/feed/${preset.id}`)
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
  if (!face.firstElementChild) face.append(el('span', 'widget-value widget-long feed-headline'), el('span', 'widget-sub'), el('span', 'widget-sub'));
  const entry = loadView(preset);
  const options = preset.widget?.options;
  const now = Date.now();
  const headline = headlineOf(entry.view, now, reducedMotion());
  const [titleNode, agoNode, nameNode] = face.children;
  face.dataset.state = entry.view?.error && !headline ? 'error' : '';
  setText(titleNode, headline?.title ?? (entry.view?.error ? t('Não deu para ler') : entry.view ? t('Sem notícias') : '...'));
  setText(agoNode, headline?.ago ?? '');
  setText(nameNode, feedNameOf(options, entry.view?.title, options?.address));
}

function openFeedPanel(host, preset) {
  host.classList.add('widget-col');
  const status = el('div', 'widget-sub');
  const list = el('div', 'feed-list');
  const actions = el('div', 'feed-actions');
  const refresh = el('button', 'btn-ghost', t('ATUALIZAR'));
  refresh.type = 'button';
  const change = el('button', 'btn-ghost', t('TROCAR ENDEREÇO'));
  change.type = 'button';
  host.append(status, list, actions, refresh, change);

  let shown = null;
  let selectedKey = null;
  let ages = [];

  const drawSelection = () => {
    [...list.children].forEach((row, i) => row.setAttribute('aria-pressed', String(shown.items[i].key === selectedKey)));
  };

  const drawActions = () => {
    actions.replaceChildren();
    const index = shown?.items.findIndex((item) => item.key === selectedKey) ?? -1;
    const item = index < 0 ? null : shown.items[index];
    if (!item) return;
    if (!item.link) {
      actions.append(el('p', 'widget-sub', t('Esta notícia não tem endereço para abrir.')));
      return;
    }
    const pc = el('button', 'btn-solid', t('ABRIR NO PC'));
    pc.type = 'button';
    pc.onclick = async () => {
      try {
        await api(`/widgets/feed/${preset.id}/open`, { method: 'POST', body: JSON.stringify({ index, key: item.key }) });
      } catch (e) {
        showToast(t('Erro abrindo a notícia: {erro}', { erro: e.message }), false);
      }
    };
    const phone = el('button', 'btn-ghost', t('ABRIR NO CELULAR'));
    phone.type = 'button';
    phone.onclick = () => window.open(item.link, '_blank', 'noopener,noreferrer');
    actions.append(pc, phone);
  };

  const drawList = () => {
    ages = shown.items.map(() => el('span', 'widget-sub'));
    list.replaceChildren(
      ...shown.items.map((item, i) => {
        const row = el('button', 'picker-row feed-row');
        row.type = 'button';
        row.append(el('span', 'feed-row-title', item.title), ages[i]);
        row.onclick = () => {
          selectedKey = item.key;
          drawSelection();
          drawActions();
        };
        return row;
      })
    );
    drawSelection();
    drawActions();
  };

  const tick = () => {
    const entry = loadView(preset);
    const now = Date.now();
    setText(status, statusText(entry.view, now));
    if (entry.view && entry.view !== shown) {
      shown = entry.view;
      drawList();
    }
    shown?.items.forEach((item, i) => setText(ages[i], ageOf(item.date, now)));
    refresh.disabled = !manualReady(entry.manualAt, now);
  };

  refresh.onclick = async () => {
    const entry = loadView(preset);
    entry.manualAt = Date.now();
    refresh.disabled = true;
    try {
      entry.view = onLocalClock(await api(`/widgets/feed/${preset.id}/check`, { method: 'POST' }), Date.now());
      refreshWidgetTiles();
    } catch (e) {
      showToast(t('Erro atualizando as notícias: {erro}', { erro: e.message }), false);
    }
    tick();
  };

  change.onclick = async () => {
    const options = await askFeed(preset.widget?.options);
    if (!options) return;
    const widget = { ...preset.widget, options };
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      cache.delete(preset.id);
      shown = null;
      selectedKey = null;
      list.replaceChildren();
      actions.replaceChildren();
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
  type: 'feed',
  label: 'Notícias',
  icon: '📰',
  category: 'Dia a dia',
  description: 'Mostra os títulos mais novos de um feed RSS ou Atom',
  onAdd: askFeed,
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openFeedPanel,
});
