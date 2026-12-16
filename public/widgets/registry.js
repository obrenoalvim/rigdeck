import { openModal } from '../picker.js';
import { colorFor } from '../grid.js';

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

function schedule() {
  if (document.hidden) return;
  const now = Date.now();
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
  else face.textContent = 'Widget indisponível';

  btn.append(idx, face);
  if (def?.holdHint) btn.title = def.holdHint;
  if (def?.onHold) {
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
  panelTitle.textContent = preset.name;
  panelBody.replaceChildren();
  panel.classList.add('open');
  const cleanup = def.openPanel?.(panelBody, preset);
  closePanelBody = typeof cleanup === 'function' ? cleanup : null;
}

document.getElementById('widget-panel-close').onclick = closeWidgetPanel;
panel.addEventListener('click', (e) => {
  if (e.target === panel) closeWidgetPanel();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeWidgetPanel();
});

export function openWidgetGallery(onPick) {
  const modal = openModal('Adicionar widget', 'Escolha o que quer ver no deck.');
  modal.body.classList.add('widget-gallery');

  for (const category of CATEGORIES) {
    const defs = [...WIDGETS.values()].filter((def) => def.category === category);
    if (!defs.length) continue;
    const heading = document.createElement('h4');
    heading.textContent = category;
    modal.body.append(heading);

    for (const def of defs) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'picker-row widget-gallery-item';
      const icon = document.createElement('span');
      icon.className = 'widget-gallery-icon';
      icon.textContent = def.icon;
      const text = document.createElement('span');
      text.className = 'widget-gallery-text';
      const label = document.createElement('strong');
      label.textContent = def.label;
      const desc = document.createElement('span');
      desc.className = 'widget-gallery-desc';
      desc.textContent = def.description;
      text.append(label, desc);
      item.append(icon, text);
      item.onclick = async () => {
        const options = def.onAdd ? await def.onAdd() : {};
        if (options === null) return;
        modal.finish(null);
        onPick({ name: def.label, kind: 'widget', widget: { type: def.type, options } });
      };
      modal.body.append(item);
    }
  }

  const cancel = document.createElement('button');
  cancel.className = 'btn-ghost';
  cancel.textContent = 'CANCELAR';
  cancel.onclick = () => modal.finish(null);
  modal.footer.append(cancel);
  modal.body.querySelector('.widget-gallery-item')?.focus();
}
