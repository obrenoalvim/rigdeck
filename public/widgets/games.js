import { registerWidget } from './registry.js';
import { api } from '../api.js';
import { onCoverFail } from '../picker.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';

const LAUNCH_FEEDBACK_MS = 1500;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function withGames(stores) {
  return stores.filter((s) => s.games.length);
}

function paintGames(face, data) {
  if (!data) return;
  const stores = withGames(data.stores);
  const total = stores.reduce((n, s) => n + s.games.length, 0);
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [value, sub] = face.children;
  value.textContent = String(total);
  sub.textContent = total ? stores.map((s) => t(s.id)).join(' · ') : t('Nenhum jogo');
}

function fallbackCover(name) {
  return el('div', 'game-cover fallback', (name.trim().charAt(0) || '?').toUpperCase());
}

function coverOf(game) {
  if (!game.art) return fallbackCover(game.name);
  const img = el('img', 'game-cover');
  img.loading = 'lazy';
  img.alt = '';
  img.src = game.art;
  onCoverFail(img, game.name, game.target, () => img.replaceWith(fallbackCover(game.name)));
  return img;
}

async function launch(game, card) {
  showToast(t('Abrindo {nome}...', { nome: game.name }));
  card.classList.add('loading');
  setTimeout(() => card.classList.remove('loading'), LAUNCH_FEEDBACK_MS);
  try {
    await api('/widgets/games/launch', { method: 'POST', body: JSON.stringify({ target: game.target }) });
  } catch (e) {
    showToast(t('Erro abrindo {nome}: {erro}', { nome: game.name, erro: e.message }), false);
  }
}

function gameCard(game) {
  const card = el('button', 'game-card');
  card.type = 'button';
  card.append(coverOf(game), el('span', 'game-name', game.name));
  card.onclick = () => launch(game, card);
  return card;
}

function openGamesPanel(host) {
  const chips = el('div', 'games-chips');
  const search = el('input', 'games-search');
  search.type = 'search';
  search.placeholder = t('Buscar jogo');
  search.setAttribute('aria-label', t('Buscar jogo'));
  const grid = el('div', 'games-grid');
  const refreshBtn = el('button', 'btn-ghost small', t('ATUALIZAR LISTA'));
  refreshBtn.type = 'button';
  host.append(chips, search, grid, refreshBtn);

  let activeStore = null;
  let cards = [];
  let chipButtons = [];

  const applyFilter = () => {
    const q = search.value.trim().toLowerCase();
    for (const card of cards) {
      card.node.hidden = (activeStore !== null && card.store !== activeStore) || !card.name.includes(q);
    }
  };

  const syncChips = () => {
    for (const chip of chipButtons) {
      const on = chip.id === activeStore;
      chip.button.classList.toggle('active', on);
      chip.button.setAttribute('aria-pressed', String(on));
    }
  };

  const buildChips = (stores) => {
    const total = stores.reduce((n, s) => n + s.games.length, 0);
    const options = [
      { id: null, label: t('Todos'), count: total },
      ...stores.map((s) => ({ id: s.id, label: t(s.id), count: s.games.length })),
    ];
    chipButtons = options.map(({ id, label, count }) => {
      const button = el('button', 'games-chip', `${label} (${count})`);
      button.type = 'button';
      button.onclick = () => {
        activeStore = id;
        syncChips();
        applyFilter();
      };
      return { id, button };
    });
    chips.replaceChildren(...chipButtons.map((chip) => chip.button));
    syncChips();
  };

  const buildCards = (stores) => {
    cards = stores.flatMap((s) =>
      s.games.map((game) => ({ node: gameCard(game), name: game.name.toLowerCase(), store: s.id }))
    );
    grid.replaceChildren(...cards.map((card) => card.node));
  };

  const load = async () => {
    const { stores } = await api('/widgets/games');
    const current = withGames(stores);
    if (activeStore && !current.some((s) => s.id === activeStore)) activeStore = null;
    buildChips(current);
    buildCards(current);
    applyFilter();
  };

  search.oninput = applyFilter;
  refreshBtn.onclick = async () => {
    refreshBtn.disabled = true;
    try {
      await api('/programs/refresh', { method: 'POST' });
      await load();
    } catch (e) {
      showToast(t('Erro atualizando lista: {erro}', { erro: e.message }), false);
    } finally {
      refreshBtn.disabled = false;
    }
  };

  load().catch((e) => showToast(t('Erro lendo jogos: {erro}', { erro: e.message }), false));
}

registerWidget({
  type: 'games',
  label: 'Jogos',
  icon: '🎮',
  category: 'Jogos',
  description: 'Todos os jogos instalados, de todas as lojas',
  poll: { ms: 60000, fetch: () => api('/widgets/games') },
  renderTile: paintGames,
  openPanel: openGamesPanel,
});
