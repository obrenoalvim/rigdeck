import { api } from './api.js';
import { showToast } from './toast.js';
import { t } from './i18n.js';

const HOLD_MS = 220;
const SLOP_PX = 24;
const EDGE_PX = 40;
const SCROLL_STEP = 12;

export function enableTileDrag(grid, { getParentId, onReordered, blocked }) {
  let press = null;
  let drag = null;

  const forget = () => {
    clearTimeout(press?.timer);
    press = null;
  };

  const swallowClick = () => {
    const stop = (e) => {
      e.stopImmediatePropagation();
      e.preventDefault();
    };
    grid.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => grid.removeEventListener('click', stop, { capture: true }), 400);
  };

  const moveDrag = (e) => {
    const { tile, ghost, offX, offY } = drag;
    ghost.style.left = `${e.clientX - offX}px`;
    ghost.style.top = `${e.clientY - offY}px`;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.tile[data-preset-id]');
    if (over && over !== tile && grid.contains(over)) {
      const sourceBefore = tile.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING;
      over.parentNode.insertBefore(tile, sourceBefore ? over.nextSibling : over);
      tile.setPointerCapture(drag.pointerId);
    }
    const rect = grid.getBoundingClientRect();
    if (e.clientX < rect.left + EDGE_PX) grid.scrollLeft -= SCROLL_STEP;
    else if (e.clientX > rect.right - EDGE_PX) grid.scrollLeft += SCROLL_STEP;
  };

  const startDrag = (e) => {
    const { tile, id, x, y } = press;
    const rect = tile.getBoundingClientRect();
    forget();
    tile.dispatchEvent(new Event('mouseleave'));
    tile.dispatchEvent(new Event('touchmove'));
    tile.setPointerCapture(id);
    const ghost = tile.cloneNode(true);
    ghost.classList.add('tile-ghost');
    Object.assign(ghost.style, {
      position: 'fixed',
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      pointerEvents: 'none',
      zIndex: '60',
    });
    document.body.append(ghost);
    tile.classList.add('drag-source');
    document.body.classList.add('tile-dragging');
    navigator.vibrate?.(15);
    drag = { tile, pointerId: id, ghost, offX: x - rect.left, offY: y - rect.top };
    moveDrag(e);
  };

  const endDrag = async (commit) => {
    const { tile, ghost } = drag;
    drag = null;
    ghost.remove();
    tile.classList.remove('drag-source');
    document.body.classList.remove('tile-dragging');
    if (!commit) {
      onReordered(null);
      return;
    }
    swallowClick();
    const ids = [...grid.querySelectorAll('.tile[data-preset-id]')].map((t) => t.dataset.presetId);
    let list = null;
    try {
      list = await api('/presets/reorder', { method: 'POST', body: JSON.stringify({ parentId: getParentId(), ids }) });
    } catch (e) {
      showToast(t('Erro reordenando: {erro}', { erro: e.message }), false);
    }
    onReordered(list);
  };

  grid.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag || blocked()) return;
    const tile = e.target.closest('.tile[data-preset-id]');
    if (!tile) return;
    forget();
    const p = { tile, id: e.pointerId, x: e.clientX, y: e.clientY, armed: false, timer: null };
    p.timer = setTimeout(() => {
      p.armed = true;
    }, HOLD_MS);
    press = p;
  });

  window.addEventListener('pointermove', (e) => {
    if (drag) {
      if (e.pointerId === drag.pointerId) moveDrag(e);
      return;
    }
    if (!press || e.pointerId !== press.id) return;
    if (e.defaultPrevented) {
      forget();
      return;
    }
    const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (moved <= SLOP_PX) return;
    if (press.armed) startDrag(e);
    else forget();
  });

  window.addEventListener('pointerup', (e) => {
    if (drag) {
      if (e.pointerId === drag.pointerId) endDrag(true);
    } else if (press && e.pointerId === press.id) {
      forget();
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (drag) {
      if (e.pointerId === drag.pointerId) endDrag(false);
    } else if (press && e.pointerId === press.id) {
      forget();
    }
  });

  window.addEventListener(
    'touchmove',
    (e) => {
      if (drag || press?.armed) e.preventDefault();
    },
    { passive: false }
  );

  document.addEventListener('keydown', (e) => {
    if (drag && e.key === 'Escape') endDrag(false);
  });
}
