import { openModal } from '../picker.js';
import { colorFor } from '../grid.js';
import { searchWidgets } from '../search-core.js';
import { t } from '../i18n.js';
import { confirmDialog } from '../confirm.js';

const grid = document.getElementById('grid');
const panel = document.getElementById('widget-panel');
const panelTitle = document.getElementById('widget-panel-title');
const panelBody = document.getElementById('widget-panel-body');
const CATEGORIES = ['Tempo', 'Jogos', 'Sistema', 'Dia a dia'];
const TICK_MS = 250;
const HOLD_MS = 600;
const HOLD_SLOP_PX = 8;

export const WIDGETS = new Map();

export function registerWidget(def) {
  WIDGETS.set(def.type, def);
}

const presetOf = new WeakMap();
const cache = new Map();
const lastFetch = new Map();
const inFlight = new Set();

function facesOf(type) {
  return [...grid.querySelectorAll(`.widget-tile[data-widget-type="${type}"] .widget-face`)];
}

function typesOnScreen() {
  return new Set([...grid.querySelectorAll('.widget-tile')].map((tile) => tile.dataset.widgetType));
}

function paintFaces(type) {
  const def = WIDGETS.get(type);
  for (const face of facesOf(type)) def.renderTile(face, cache.get(type), presetOf.get(face));
}

function setStale(type, stale) {
  for (const face of facesOf(type)) face.classList.toggle('stale', stale);
}

async function fetchType(type) {
  const def = WIDGETS.get(type);
  if (!def?.poll || inFlight.has(type)) return;
  inFlight.add(type);
  lastFetch.set(type, Date.now());
  try {
    cache.set(type, await def.poll.fetch());
    setStale(type, false);
    paintFaces(type);
  } catch {
    setStale(type, true);
  } finally {
    inFlight.delete(type);
  }
}

const deckTicks = [];

export function onDeckTick(fn) {
  deckTicks.push(fn);
}

function schedule() {
  if (document.hidden) return;
  const now = Date.now();
  for (const fn of deckTicks) fn();
  for (const type of typesOnScreen()) {
    const def = WIDGETS.get(type);
    if (!def) continue;
    if (def.tick) for (const face of facesOf(type)) def.tick(face, presetOf.get(face));
    if (def.poll && now - (lastFetch.get(type) ?? 0) >= def.poll.ms) fetchType(type);
  }
}

setInterval(schedule, TICK_MS);

export function buildWidgetTile(preset, i) {
  const type = preset.widget?.type ?? '';
  const def = WIDGETS.get(type);
  const btn = document.createElement('button');
  btn.className = 'tile widget-tile';
  btn.dataset.presetId = preset.id;
  btn.dataset.widgetType = type;
  btn.dataset.size = preset.size ?? '1x1';
  btn.style.setProperty('--i', i);
  btn.style.setProperty('--tile-accent', colorFor(preset.id || preset.name));

  const idx = document.createElement('span');
  idx.className = 'idx';
  idx.textContent = String(i + 1).padStart(2, '0');

  const face = document.createElement('div');
  face.className = 'widget-face';
  if (def) presetOf.set(face, preset);
  else face.textContent = t('Widget indisponível');

  btn.append(idx, face);
  if (def?.holdHint) btn.title = def.holdHint;
  if (def?.onHold) {
    btn.dataset.hold = '1';
    let timer = null;
    let origin = null;
    let swallow = null;
    let pointerType = null;
    const cancel = () => clearTimeout(timer);
    const release = () => {
      cancel();
      if (!swallow) return;
      const stop = swallow;
      swallow = null;
      setTimeout(() => btn.removeEventListener('click', stop, { capture: true }), 500);
    };
    const swallowClick = (e) => {
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    btn.oncontextmenu = (e) => {
      if (pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
    };
    btn.onpointerdown = (e) => {
      pointerType = e.pointerType;
      if (e.button !== 0) return;
      origin = { x: e.clientX, y: e.clientY };
      cancel();
      timer = setTimeout(() => {
        navigator.vibrate?.(30);
        swallow = swallowClick;
        btn.addEventListener('click', swallow, { capture: true });
        def.onHold(preset, btn);
      }, HOLD_MS);
    };
    btn.onpointermove = (e) => {
      if (origin && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > HOLD_SLOP_PX) cancel();
    };
    btn.onpointerup = release;
    btn.onpointercancel = release;
    btn.onpointerleave = release;
  }
  btn.onclick = () => {
    if (!def) return;
    if (def.onTap) def.onTap(preset, btn);
    else openWidgetPanel(preset);
  };
  return btn;
}

export function refreshWidgetTiles() {
  for (const type of typesOnScreen()) {
    if (!WIDGETS.has(type)) continue;
    paintFaces(type);
    if (!lastFetch.has(type)) fetchType(type);
  }
}

let closePanelBody = null;

function closeWidgetPanel() {
  if (!panel.classList.contains('open')) return;
  panel.classList.remove('open');
  closePanelBody?.();
  closePanelBody = null;
  panelBody.replaceChildren();
}

export function openWidgetPanel(preset) {
  const def = WIDGETS.get(preset.widget?.type);
  if (!def) return;
  closeWidgetPanel();
  panelTitle.textContent = preset.name === def.label ? t(def.label) : preset.name;
  panelBody.replaceChildren();
  panel.classList.add('open');
  const cleanup = def.openPanel?.(panelBody, preset);
  closePanelBody = typeof cleanup === 'function' ? cleanup : null;
}

function requestClose() {
  if (panelBody.dataset.busy !== '1') return closeWidgetPanel();
  confirmDialog(t('Ainda tem envio em andamento para o PC. Fechar agora cancela.'), { okLabel: t('Fechar mesmo assim'), danger: true }).then((ok) => {
    if (ok) closeWidgetPanel();
  });
}

document.getElementById('widget-panel-close').onclick = requestClose;
panel.addEventListener('click', (e) => {
  if (e.target === panel) requestClose();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') requestClose();
});

export function openWidgetGallery(onPick) {
  const modal = openModal(t('Adicionar widget'), t('Escolha o que quer ver no deck.'));
  modal.body.classList.add('widget-gallery');
  const all = [...WIDGETS.values()];
  let shown = all;

  const wrap = document.createElement('div');
  wrap.className = 'widget-gallery-search';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'picker-search';
  search.placeholder = t('Buscar widget');
  search.autocomplete = 'off';
  search.setAttribute('aria-label', t('Buscar widget'));
  search.dataset.escClears = '';
  const count = document.createElement('div');
  count.className = 'widget-gallery-count';
  count.setAttribute('aria-live', 'polite');
  wrap.append(search, count);
  modal.body.before(wrap);

  const pick = async (def) => {
    const options = def.onAdd ? await def.onAdd() : {};
    if (options === null) return;
    modal.finish(null);
    onPick({ name: t(def.label), kind: 'widget', widget: { type: def.type, options } });
  };

  const itemFor = (def) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'picker-row widget-gallery-item';
    const icon = document.createElement('span');
    icon.className = 'widget-gallery-icon';
    icon.textContent = def.icon;
    const text = document.createElement('span');
    text.className = 'widget-gallery-text';
    const label = document.createElement('strong');
    label.textContent = t(def.label);
    const desc = document.createElement('span');
    desc.className = 'widget-gallery-desc';
    desc.textContent = t(def.description);
    text.append(label, desc);
    item.append(icon, text);
    item.onclick = () => pick(def);
    return item;
  };

  const paint = () => {
    shown = searchWidgets(all, search.value);
    count.textContent = shown.length === 1 ? t('1 widget') : t('{total} widgets', { total: shown.length });
    const rows = [];
    for (const category of CATEGORIES) {
      const defs = shown.filter((def) => def.category === category);
      if (!defs.length) continue;
      const heading = document.createElement('h4');
      heading.textContent = t(category);
      rows.push(heading, ...defs.map(itemFor));
    }
    if (!shown.length) {
      const empty = document.createElement('p');
      empty.className = 'search-empty';
      empty.textContent = t('Nenhum widget com esse nome.');
      rows.push(empty);
    }
    modal.body.replaceChildren(...rows);
  };

  search.oninput = paint;
  search.onkeydown = (e) => {
    if (e.key === 'Escape' && search.value) {
      e.preventDefault();
      search.value = '';
      paint();
    } else if (e.key === 'Enter' && shown.length === 1) {
      e.preventDefault();
      pick(shown[0]);
    }
  };

  const cancel = document.createElement('button');
  cancel.className = 'btn-ghost';
  cancel.textContent = t('CANCELAR');
  cancel.onclick = () => modal.finish(null);
  modal.footer.append(cancel);

  paint();
  const box = modal.body.parentElement;
  box.style.height = `${box.offsetHeight}px`;
  if (matchMedia('(pointer: coarse)').matches) modal.body.querySelector('.widget-gallery-item')?.focus();
  else search.focus();
}
