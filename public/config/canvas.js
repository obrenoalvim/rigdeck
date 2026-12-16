import { iconSrcFor } from '../picker.js';
import { icon as glyph } from '../icon.js';
import { slotCost } from '../tile-pages.js';
import { ACTIONS } from './catalog.js';

const WIDGET_GLYPHS = new Map(ACTIONS.filter((a) => a.id.startsWith('widget-')).map((a) => [a.id.slice(7), a.glyph]));

export const KEYS_PER_PAGE = 15;

export function keyColor(seed) {
  let h = 0;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return ['#ff8a1e', '#3ecf8e', '#4ea1ff', '#ff5c8a', '#c792ea', '#ffd166', '#5ee6d0'][h % 7];
}

export function buildKeyFace(preset) {
  const face = document.createElement('div');
  face.className = 'pe-key';
  if (preset.bgColor) {
    face.classList.add('custom-bg');
    face.style.setProperty('--key-bg', preset.bgColor);
  }
  if (preset.titlePos === 'top') face.classList.add('title-top');
  if (preset.titlePos === 'hidden') face.classList.add('title-hidden');

  const icon = document.createElement('span');
  icon.className = 'pe-key-icon';
  const monogram = String(preset.name || '').charAt(0) ? String(preset.name).charAt(0).toUpperCase() : '?';
  if (preset.iconImage) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = preset.iconImage;
    icon.append(img);
  } else if (preset.icon) {
    icon.textContent = preset.icon;
  } else if (preset.kind === 'folder') {
    icon.append(glyph('folder'));
  } else if (preset.kind === 'fs-folder') {
    icon.append(glyph('hard-drive'));
  } else if (preset.kind === 'widget' && WIDGET_GLYPHS.has(preset.widget?.type)) {
    icon.append(glyph(WIDGET_GLYPHS.get(preset.widget.type)));
  } else {
    let src = null;
    for (const step of preset.steps || []) {
      if (step.target) {
        src = iconSrcFor(step.target);
        break;
      }
    }
    if (src) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = src;
      img.onerror = () => {
        icon.textContent = '';
        icon.append(document.createTextNode(monogram));
      };
      icon.append(img);
    } else {
      icon.textContent = monogram;
    }
  }
  face.append(icon);

  const label = document.createElement('span');
  label.className = 'pe-key-label';
  label.textContent = preset.name;
  face.append(label);

  if (preset.kind === 'folder' || preset.kind === 'fs-folder') {
    const badge = document.createElement('span');
    badge.className = 'pe-key-badge';
    badge.textContent = '▸';
    face.append(badge);
  }

  face.style.setProperty('--tile-accent', preset.bgColor || keyColor(preset.id || preset.name));
  return face;
}

function setupKeyButton(btn, onDropAction, onMove) {
  const onDragOver = (e) => {
    if (e.dataTransfer.types.includes('text/rigdeck-action') || e.dataTransfer.types.includes('text/rigdeck-key')) {
      e.preventDefault();
      btn.classList.add('drop-target');
    }
  };
  const clear = () => btn.classList.remove('drop-target');
  btn.addEventListener('dragover', onDragOver);
  btn.addEventListener('dragleave', clear);
  btn.addEventListener('drop', (e) => {
    clear();
    const actionId = e.dataTransfer.getData('text/rigdeck-action');
    if (actionId) {
      if (btn.classList.contains('empty') && onDropAction) onDropAction(actionId);
      return;
    }
    const keyId = e.dataTransfer.getData('text/rigdeck-key');
    if (keyId && keyId !== btn.dataset.id && onMove) {
      onMove(keyId, btn.classList.contains('empty') ? null : btn.dataset.id);
    }
  });
}

function keyButton(item, { selectedId, onSelect, onOpenFolder, onDropAction, onMove }) {
  const face = buildKeyFace(item);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = face.className;
  btn.style.cssText = face.style.cssText;
  while (face.firstChild) btn.append(face.firstChild);
  btn.dataset.id = item.id;
  if (item.size) btn.dataset.size = item.size;
  btn.setAttribute('aria-label', item.name);
  if (item.id === selectedId) btn.classList.add('selected');
  btn.onclick = () => onSelect(item.id);
  if (item.kind === 'folder') btn.ondblclick = () => onOpenFolder(item.id);
  btn.draggable = true;
  btn.ondragstart = (e) => {
    e.dataTransfer.setData('text/rigdeck-key', item.id);
  };
  setupKeyButton(btn, onDropAction, onMove);
  return btn;
}

export function renderKeys(root, { presets, folderId, selectedId, onSelect, onOpenFolder, onEmpty, onDropAction, onMove }) {
  const items = presets.filter((p) => (p.parentId || null) === folderId);
  root.replaceChildren();
  for (const item of items) root.append(keyButton(item, { selectedId, onSelect, onOpenFolder, onDropAction, onMove }));
  let count = items.reduce((used, item) => used + slotCost(item.size, true), 0);
  const total = Math.ceil((count + 1) / KEYS_PER_PAGE) * KEYS_PER_PAGE;
  while (count < total) {
    const empty = document.createElement('button');
    empty.type = 'button';
    empty.className = 'pe-key empty';
    empty.setAttribute('aria-label', 'Tecla vazia, adicionar ação');
    empty.textContent = '+';
    empty.onclick = onEmpty;
    setupKeyButton(empty, onDropAction, onMove);
    root.append(empty);
    count++;
  }
}

export function renderCrumbs(nav, presets, folderId, onOpen) {
  nav.replaceChildren();
  const byId = new Map();
  for (const p of presets) byId.set(p.id, p);
  const home = document.createElement('button');
  home.type = 'button';
  home.className = 'btn-ghost small';
  home.textContent = 'Início';
  home.onclick = () => onOpen(null);
  nav.append(home);
  if (folderId) {
    const path = [];
    let cur = byId.get(folderId);
    while (cur) {
      path.push(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
    path.reverse();
    for (const f of path) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-ghost small';
      b.textContent = f.name;
      b.onclick = () => onOpen(f.id);
      nav.append(b);
    }
  }
  nav.lastElementChild.classList.add('active');
  nav.lastElementChild.setAttribute('aria-current', 'page');
}
