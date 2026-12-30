import { t } from './i18n.js';

const SIZES = [
  ['1x1', 'Pequeno'],
  ['2x1', 'Largo'],
  ['2x2', 'Grande'],
];

export function bucketFor(width, height, { tileW, tileH, gap, maxRows }) {
  const cols = width > tileW * 1.5 + gap / 2 ? 2 : 1;
  const rows = maxRows > 1 && height > tileH * 1.5 + gap / 2 ? 2 : 1;
  if (rows === 2) return '2x2';
  return cols === 2 ? '2x1' : '1x1';
}

function boxFor(size, { tileW, tileH, gap }) {
  const [w, h] = size.split('x').map(Number);
  return { width: w * tileW + (w - 1) * gap, height: h * tileH + (h - 1) * gap };
}

export function addResizeHandle(tile) {
  const handle = document.createElement('span');
  handle.className = 'resize-handle';
  handle.setAttribute('aria-hidden', 'true');
  tile.append(handle);
}

export function enableTileResize(grid, { metrics, onResize, blocked }) {
  let drag = null;
  let mode = null;

  const swallowClick = () => {
    const stop = (e) => {
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 300);
  };

  const commit = (tile, size) => {
    if (size !== (tile.dataset.size || '1x1')) onResize(tile.dataset.presetId, size);
  };

  const exitMode = () => {
    if (!mode) return;
    mode.tile.classList.remove('resizing');
    mode.bar.remove();
    document.removeEventListener('pointerdown', mode.outside, true);
    document.removeEventListener('keydown', mode.onKey, true);
    mode = null;
  };

  const placeBar = () => {
    if (!mode) return;
    const r = mode.tile.getBoundingClientRect();
    const bar = mode.bar.getBoundingClientRect();
    const below = r.bottom + 8 + bar.height < innerHeight;
    mode.bar.style.left = `${Math.max(8, Math.min(r.left, innerWidth - bar.width - 8))}px`;
    mode.bar.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - bar.height - 8)}px`;
  };

  const start = (e, tile) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = tile.getBoundingClientRect();
    const m = metrics();
    const frame = document.createElement('div');
    frame.className = 'resize-frame';
    const ghost = document.createElement('div');
    ghost.className = 'resize-ghost';
    document.body.append(ghost, frame);
    tile.classList.add('resize-source');
    document.body.classList.add('tile-resizing');
    drag = { tile, rect, m, frame, ghost, id: e.pointerId, size: tile.dataset.size || '1x1' };
    move(e);
  };

  const move = (e) => {
    const { rect, m, frame, ghost } = drag;
    const min = boxFor('1x1', m);
    const max = boxFor(m.maxRows > 1 ? '2x2' : '2x1', m);
    const width = Math.max(min.width, Math.min(max.width, e.clientX - rect.left));
    const height = Math.max(min.height, Math.min(max.height, e.clientY - rect.top));
    Object.assign(frame.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${width}px`, height: `${height}px` });
    const size = bucketFor(width, height, m);
    const target = boxFor(size, m);
    Object.assign(ghost.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${target.width}px`, height: `${target.height}px` });
    if (size !== drag.size) navigator.vibrate?.(8);
    drag.size = size;
    ghost.dataset.label = t(SIZES.find(([value]) => value === size)[1]);
  };

  const end = (keep) => {
    const { tile, frame, ghost, size } = drag;
    drag = null;
    frame.remove();
    ghost.remove();
    tile.classList.remove('resize-source');
    document.body.classList.remove('tile-resizing');
    swallowClick();
    exitMode();
    if (keep) commit(tile, size);
  };

  grid.addEventListener(
    'pointerdown',
    (e) => {
      const handle = e.target.closest('.resize-handle');
      if (!handle || e.button !== 0 || drag || blocked()) return;
      start(e, handle.closest('.tile'));
    },
    { capture: true }
  );
  window.addEventListener('pointermove', (e) => {
    if (drag && e.pointerId === drag.id) move(e);
  });
  window.addEventListener('pointerup', (e) => {
    if (drag && e.pointerId === drag.id) end(true);
  });
  window.addEventListener('pointercancel', (e) => {
    if (drag && e.pointerId === drag.id) end(false);
  });

  return function openResize(tile) {
    exitMode();
    const bar = document.createElement('div');
    bar.className = 'resize-bar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', t('Tamanho do widget'));
    const current = tile.dataset.size || '1x1';
    const maxRows = metrics().maxRows;
    for (const [value, label] of SIZES) {
      if (value === '2x2' && maxRows < 2) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-ghost small' + (value === current ? ' active' : '');
      b.textContent = t(label);
      b.setAttribute('aria-pressed', String(value === current));
      b.onclick = () => {
        exitMode();
        commit(tile, value);
      };
      bar.append(b);
    }
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'btn-solid small';
    done.textContent = t('OK');
    done.onclick = exitMode;
    bar.append(done);
    document.body.append(bar);
    tile.classList.add('resizing');
    const outside = (e) => {
      if (!bar.contains(e.target) && !tile.contains(e.target)) exitMode();
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      exitMode();
    };
    mode = { tile, bar, outside, onKey };
    placeBar();
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
    bar.querySelector('.active')?.focus();
  };
}
