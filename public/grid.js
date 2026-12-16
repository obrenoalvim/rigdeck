import { api } from './api.js';
import { icon } from './icon.js';
import { packPages, usedExtent } from './tile-pages.js';
import { addResizeHandle, enableTileResize } from './tile-resize.js';
import { state } from './state.js';
import { showToast } from './toast.js';
import { getLastStats } from './status.js';
import { enableTileDrag } from './tile-drag.js';
import { buildWidgetTile, refreshWidgetTiles } from './widgets/registry.js';
import './widgets/timers.js';
import './widgets/clock.js';
import './widgets/games.js';
import './widgets/cs2.js';
import './widgets/system.js';

const grid = document.getElementById('grid');
const gridDots = document.getElementById('grid-dots');
const breadcrumbEl = document.getElementById('breadcrumb');

const TILE_PALETTE = ['#ff8a1e', '#3ecf8e', '#4ea1ff', '#ff5c8a', '#c792ea', '#ffd166', '#5ee6d0'];

export function colorFor(key) {
  let h = 0;
  for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TILE_PALETTE[h % TILE_PALETTE.length];
}

const stackedPages = matchMedia('(max-width: 480px) and (min-height: 431px)');
const rowPages = matchMedia('(max-width: 480px), (max-height: 430px)');
const DOTS_SPACE = 24;
const MAX_DOTS = 10;
const LAYOUTS = {
  stacked: { minW: 120, maxW: 160, ratio: 1, gap: 16, padX: 16, padY: 14 },
  row: { minW: 115, maxW: 130, ratio: 1, gap: 8, padX: 16, padY: 14 },
  desktop: { minW: 130, maxW: 160, ratio: 1.15, gap: 16, padX: 20, padY: 16 },
};
let currentLayout = null;
let lastPlace = null;
let pendingPage = 0;

function measureLayout() {
  const mode = stackedPages.matches ? 'stacked' : rowPages.matches ? 'row' : 'desktop';
  grid.dataset.layout = mode;
  const { minW, maxW, ratio, gap, padX, padY } = LAYOUTS[mode];
  const width = grid.clientWidth - 2 * padX;
  const height = grid.clientHeight - 2 * padY - DOTS_SPACE;
  const cols = Math.max(1, Math.floor((width + gap) / (minW + gap)));
  const rows = Math.max(1, Math.floor((height + gap) / (Math.round(minW / ratio) + gap)));
  const fitW = Math.floor((width - (cols - 1) * gap) / cols);
  const fitH = Math.floor(((height - (rows - 1) * gap) / rows) * ratio);
  const tileW = Math.max(60, Math.min(maxW, fitW, fitH));
  return { mode, cols, rows, tileW, tileH: Math.round(tileW / ratio), gap, padX, padY };
}

function sameGrid(a, b) {
  return a && b && a.mode === b.mode && a.cols === b.cols && a.rows === b.rows;
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const next = measureLayout();
    if (!sameGrid(next, currentLayout)) return renderGrid();
    grid.style.setProperty('--tile-w', `${next.tileW}px`);
    grid.style.setProperty('--tile-h', `${next.tileH}px`);
  }, 150);
});

function applyLayoutVars(layout) {
  grid.dataset.layout = layout.mode;
  grid.style.setProperty('--gap', `${layout.gap}px`);
  grid.style.setProperty('--pad', `${layout.padY}px ${layout.padX}px`);
  grid.style.setProperty('--cols', layout.cols);
  grid.style.setProperty('--rows', layout.rows);
  grid.style.setProperty('--tile-w', `${layout.tileW}px`);
  grid.style.setProperty('--tile-h', `${layout.tileH}px`);
}

let wheelLock = 0;
grid.addEventListener('wheel', (e) => {
  if (grid.scrollWidth <= grid.clientWidth + 1 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  e.preventDefault();
  if (Date.now() < wheelLock) return;
  wheelLock = Date.now() + 450;
  grid.scrollBy({ left: Math.sign(e.deltaY) * grid.clientWidth, behavior: 'smooth' });
}, { passive: false });

document.fonts?.ready?.then(() => {
  if (grid.scrollLeft > 0 && grid.scrollLeft < 100) grid.scrollLeft = 0;
});

function haptic(pattern) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}

function customIconImg(src) {
  const img = document.createElement('img');
  img.className = 'icon';
  img.alt = '';
  img.src = src;
  return img;
}

const LIVE_FORMATS = {
  cpu: (s) => `${s.cpuPercent}%`,
  ram: (s) => `${s.ramPercent}%`,
  disk: (s) => `${s.diskFreeGB}GB`,
  clock: () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }),
};

function buildLiveTag(source) {
  const span = document.createElement('span');
  span.className = 'tile-live';
  span.dataset.live = source;
  return span;
}

function applyLook(btn, item) {
  if (item.bgColor) {
    btn.style.setProperty('--tile-accent', item.bgColor);
    btn.classList.add('custom-bg');
  }
  if (item.titlePos === 'top') btn.classList.add('title-top');
  if (item.titlePos === 'hidden') btn.classList.add('title-hidden');
}

function buildFolderTile(folder, i, childCount) {
  const btn = document.createElement('button');
  btn.className = 'tile folder';
  btn.dataset.presetId = folder.id;
  btn.style.setProperty('--i', i);
  btn.style.setProperty('--tile-accent', colorFor(folder.id || folder.name));

  const idx = document.createElement('span');
  idx.className = 'idx';
  idx.textContent = String(i + 1).padStart(2, '0');

  const iconWrap = document.createElement('div');
  if (folder.iconImage) {
    iconWrap.className = 'icon-wrap';
    iconWrap.append(customIconImg(folder.iconImage));
  } else {
    iconWrap.className = 'icon-wrap fallback';
    if (folder.icon) iconWrap.textContent = folder.icon;
    else iconWrap.append(icon('folder'));
  }

  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = `${folder.name} (${childCount})`;

  btn.append(idx, iconWrap, label);
  if (folder.liveSource) btn.append(buildLiveTag(folder.liveSource));
  applyLook(btn, folder);
  if (folder.pinned) btn.classList.add('pinned');
  btn.onclick = () => {
    haptic(15);
    state.currentFolderId = folder.id;
    state.autoSwitched = false;
    renderGrid();
  };
  return btn;
}

function buildFsFolderTile(item, i) {
  const btn = document.createElement('button');
  btn.className = 'tile folder';
  btn.dataset.presetId = item.id;
  btn.style.setProperty('--i', i);
  btn.style.setProperty('--tile-accent', colorFor(item.id || item.name));

  const idx = document.createElement('span');
  idx.className = 'idx';
  idx.textContent = String(i + 1).padStart(2, '0');

  const iconWrap = document.createElement('div');
  if (item.iconImage) {
    iconWrap.className = 'icon-wrap';
    iconWrap.append(customIconImg(item.iconImage));
  } else {
    iconWrap.className = 'icon-wrap fallback';
    if (item.icon) iconWrap.textContent = item.icon;
    else iconWrap.append(icon('hard-drive'));
  }

  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = item.name;

  btn.append(idx, iconWrap, label);
  applyLook(btn, item);
  if (item.pinned) btn.classList.add('pinned');
  btn.onclick = () => {
    haptic(15);
    state.currentFolderId = item.id;
    state.currentFsPath = item.path;
    state.autoSwitched = false;
    renderGrid();
  };
  return btn;
}

function parentPath(p) {
  const trimmed = p.replace(/[\\/]+$/, '');
  const idx = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  return idx > 0 ? trimmed.slice(0, idx) : trimmed;
}

function buildFsBackTile() {
  const btn = document.createElement('button');
  btn.className = 'tile back-tile';
  const iconWrap = document.createElement('div');
  iconWrap.className = 'icon-wrap fallback';
  iconWrap.textContent = '←';
  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = 'VOLTAR';
  btn.append(iconWrap, label);
  btn.onclick = () => {
    haptic(15);
    const rootFolder = state.presets.find((p) => p.id === state.currentFolderId);
    if (rootFolder && state.currentFsPath === rootFolder.path) {
      state.currentFsPath = null;
      state.currentFolderId = rootFolder.parentId || null;
    } else {
      state.currentFsPath = parentPath(state.currentFsPath);
    }
    renderGrid();
  };
  return btn;
}

function buildFsDirTile(entry, i) {
  const btn = document.createElement('button');
  btn.className = 'tile folder';
  btn.style.setProperty('--i', i);
  btn.style.setProperty('--tile-accent', colorFor(entry.path));

  const idx = document.createElement('span');
  idx.className = 'idx';
  idx.textContent = String(i + 1).padStart(2, '0');

  const iconWrap = document.createElement('div');
  iconWrap.className = 'icon-wrap fallback';
  iconWrap.textContent = '📁';

  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = entry.name;

  btn.append(idx, iconWrap, label);
  btn.onclick = () => {
    haptic(15);
    state.currentFsPath = entry.path;
    renderGrid();
  };
  return btn;
}

function buildFsFileTile(entry, i) {
  const btn = document.createElement('button');
  btn.className = 'tile';
  btn.style.setProperty('--i', i);
  btn.style.setProperty('--tile-accent', colorFor(entry.path));

  const idx = document.createElement('span');
  idx.className = 'idx';
  idx.textContent = String(i + 1).padStart(2, '0');

  const iconWrap = document.createElement('div');
  iconWrap.className = 'icon-wrap';
  const monogram = (entry.name || '?').trim().charAt(0).toUpperCase() || '?';
  const img = document.createElement('img');
  img.className = 'icon';
  img.alt = '';
  img.src = `/api/icon?path=${encodeURIComponent(entry.path)}`;
  img.onerror = () => {
    iconWrap.textContent = monogram;
    iconWrap.classList.add('fallback');
    img.remove();
  };
  iconWrap.appendChild(img);

  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = entry.name;

  const fill = document.createElement('span');
  fill.className = 'press-fill';

  btn.append(idx, iconWrap, label, fill);

  let pressTimer = null;
  let longPressed = false;
  const startPress = () => {
    longPressed = false;
    btn.classList.add('pressing');
    pressTimer = setTimeout(() => {
      longPressed = true;
      btn.classList.remove('pressing');
      haptic([30, 40, 30]);
      killFsFileAction(entry.path, btn);
    }, 650);
  };
  const cancelPress = () => {
    clearTimeout(pressTimer);
    btn.classList.remove('pressing');
  };
  btn.addEventListener('mousedown', startPress);
  btn.addEventListener('touchstart', startPress, { passive: true });
  btn.addEventListener('mouseup', cancelPress);
  btn.addEventListener('mouseleave', cancelPress);
  btn.addEventListener('touchend', cancelPress);
  btn.addEventListener('touchmove', cancelPress);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());

  btn.onclick = async () => {
    if (longPressed) return;
    if (btn.classList.contains('loading')) return;
    haptic(20);
    btn.classList.add('firing', 'loading');
    setTimeout(() => btn.classList.remove('firing'), 200);
    try {
      await api(`/fs/open`, { method: 'POST', body: JSON.stringify({ path: entry.path }) });
      showToast('OK — aberto.');
    } catch (e) {
      showToast(`Erro abrindo: ${e.message}`, false);
    } finally {
      btn.classList.remove('loading');
    }
  };
  return btn;
}

async function killFsFileAction(filePath, btn) {
  btn.classList.add('killed');
  setTimeout(() => btn.classList.remove('killed'), 300);
  try {
    const result = await api(`/fs/kill`, { method: 'POST', body: JSON.stringify({ path: filePath }) });
    showToast(result.ok ? 'Encerrado.' : result.error || 'Nada rodando pra encerrar', result.ok);
  } catch (e) {
    showToast(`Erro encerrando: ${e.message}`, false);
  }
}

function buildBackTile() {
  const btn = document.createElement('button');
  btn.className = 'tile back-tile';
  const iconWrap = document.createElement('div');
  iconWrap.className = 'icon-wrap fallback';
  iconWrap.textContent = '←';
  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = 'VOLTAR';
  btn.append(iconWrap, label);
  btn.onclick = () => {
    haptic(15);
    const current = state.presets.find((p) => p.id === state.currentFolderId);
    state.currentFolderId = current ? current.parentId || null : null;
    state.autoSwitched = false;
    renderGrid();
  };
  return btn;
}

function buildTile(preset, i) {
  const btn = document.createElement('button');
  btn.className = 'tile';
  btn.dataset.presetId = preset.id;
  btn.style.setProperty('--i', i);
  btn.style.setProperty('--tile-accent', colorFor(preset.id || preset.name));

  const idx = document.createElement('span');
  idx.className = 'idx';
  idx.textContent = String(i + 1).padStart(2, '0');

  const iconWrap = document.createElement('div');
  iconWrap.className = 'icon-wrap';
  const monogram = (preset.name || '?').trim().charAt(0).toUpperCase() || '?';
  const setFallbackText = (text) => {
    iconWrap.querySelectorAll(':scope > :not(.icon-on)').forEach((el) => el.remove());
    const span = document.createElement('span');
    span.textContent = text;
    iconWrap.appendChild(span);
    iconWrap.classList.add('fallback');
  };
  if (preset.iconImage) {
    iconWrap.append(customIconImg(preset.iconImage));
  } else if (preset.icon) {
    setFallbackText(preset.icon);
  } else {
    const iconSources = (preset.steps || [])
      .map((s) => {
        const t = s.target || '';
        const steamId = t.match(/^steam:\/\/rungameid\/(\d+)/i);
        if (steamId) return { type: 'steam', target: steamId[1] };
        if (/^[a-zA-Z]:\\/.test(t) && !/[\\/]$/.test(t)) return { type: 'exe', target: t };
        if (/^https?:\/\//i.test(t)) return { type: 'url', target: t };
        return null;
      })
      .filter(Boolean)
      .slice(0, 4);

    const makeIcon = (source, onFail) => {
      const img = document.createElement('img');
      img.className = 'icon';
      img.alt = '';
      if (source.type === 'steam') {
        img.src = `https://cdn.cloudflare.steamstatic.com/steam/apps/${source.target}/header.jpg`;
        img.onerror = onFail;
      } else if (source.type === 'exe') {
        img.src = `/api/icon?path=${encodeURIComponent(source.target)}`;
        img.onerror = onFail;
      } else {
        let url;
        try {
          url = new URL(source.target);
        } catch {
          setTimeout(onFail, 0);
          return img;
        }
        img.src = `${url.origin}/favicon.ico`;
        img.onerror = () => {
          img.src = `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(url.hostname)}`;
          img.onerror = onFail;
        };
      }
      return img;
    };

    const showOnlineFallback = () => {
      const primaryTarget = (preset.steps || [])[0]?.target || '';
      const img = document.createElement('img');
      img.className = 'icon';
      img.alt = '';
      img.src = `/api/icon/lookup?name=${encodeURIComponent(preset.name)}&target=${encodeURIComponent(primaryTarget)}`;
      img.onerror = () => {
        img.remove();
        setFallbackText(monogram);
      };
      iconWrap.appendChild(img);
    };
    const hasUnresolvedLaunchTarget = (preset.steps || []).some((s) => !!s.target);

    if (iconSources.length === 0) {
      if (hasUnresolvedLaunchTarget) {
        showOnlineFallback();
      } else {
        setFallbackText(monogram);
      }
    } else if (iconSources.length === 1) {
      const source = iconSources[0];
      if (source.type === 'url') {
        const img = makeIcon(source, () => {
          setFallbackText(monogram);
        });
        iconWrap.appendChild(img);
      } else {
        let img;
        img = makeIcon(source, () => {
          img.remove();
          showOnlineFallback();
        });
        iconWrap.appendChild(img);
      }
    } else {
      iconWrap.classList.add('multi');
      iconSources.forEach((s) => {
        const img = makeIcon(s, () => img.remove());
        iconWrap.appendChild(img);
      });
    }
  }

  const label = document.createElement('span');
  label.className = 'tile-label';
  label.textContent = preset.name;

  const fill = document.createElement('span');
  fill.className = 'press-fill';

  if (preset.iconOn) {
    const iconOn = document.createElement('span');
    iconOn.className = 'icon-on';
    iconOn.textContent = preset.iconOn;
    iconWrap.appendChild(iconOn);
    btn.classList.add('has-icon-on');
  }

  btn.append(idx, iconWrap, label, fill);
  if (preset.liveSource) btn.append(buildLiveTag(preset.liveSource));
  applyLook(btn, preset);
  if (preset.pinned) btn.classList.add('pinned');

  let pressTimer = null;
  let longPressed = false;
  const startPress = () => {
    longPressed = false;
    btn.classList.add('pressing');
    pressTimer = setTimeout(() => {
      longPressed = true;
      btn.classList.remove('pressing');
      haptic([30, 40, 30]);
      killPresetAction(preset.id, btn);
    }, 650);
  };
  const cancelPress = () => {
    clearTimeout(pressTimer);
    btn.classList.remove('pressing');
  };
  btn.addEventListener('mousedown', startPress);
  btn.addEventListener('touchstart', startPress, { passive: true });
  btn.addEventListener('mouseup', cancelPress);
  btn.addEventListener('mouseleave', cancelPress);
  btn.addEventListener('touchend', cancelPress);
  btn.addEventListener('touchmove', cancelPress);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  let tapTimer = null;
  btn.onclick = () => {
    if (longPressed) return;
    if (!preset.doubleSteps?.length) {
      haptic(20);
      runPreset(preset.id, btn);
      return;
    }
    if (tapTimer) {
      clearTimeout(tapTimer);
      tapTimer = null;
      haptic(20);
      runPreset(preset.id, btn, 'double');
      return;
    }
    tapTimer = setTimeout(() => {
      tapTimer = null;
      haptic(20);
      runPreset(preset.id, btn);
    }, 280);
  };
  return btn;
}

function paginate(tiles) {
  currentLayout = measureLayout();
  applyLayoutVars(currentLayout);
  const pages = packPages(tiles.map((tile) => tile.dataset.size), currentLayout.cols, currentLayout.rows);
  const pageCount = pages.length || 1;
  if (pages.length === 1) {
    const used = usedExtent(pages[0]);
    grid.style.setProperty('--cols', used.cols);
    grid.style.setProperty('--rows', used.rows);
  }

  for (const placed of pages.length ? pages : [[]]) {
    const page = document.createElement('div');
    page.className = 'grid-page';
    for (const { index, w, h } of placed) {
      const tile = tiles[index];
      tile.dataset.shape = `${w}x${h}`;
      tile.style.gridColumn = `span ${w}`;
      tile.style.gridRow = `span ${h}`;
      if (tile.classList.contains('widget-tile')) addResizeHandle(tile);
      page.appendChild(tile);
    }
    grid.appendChild(page);
  }

  const startPage = Math.min(pendingPage, pageCount - 1);
  grid.scrollLeft = startPage * grid.clientWidth;

  if (pageCount > MAX_DOTS) {
    const counter = document.createElement('span');
    counter.className = 'page-count';
    counter.setAttribute('aria-live', 'polite');
    counter.textContent = `${startPage + 1} / ${pageCount}`;
    gridDots.appendChild(counter);
    grid.onscroll = () => {
      counter.textContent = `${Math.round(grid.scrollLeft / grid.clientWidth) + 1} / ${pageCount}`;
    };
  } else if (pageCount > 1) {
    for (let p = 0; p < pageCount; p++) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'dot' + (p === startPage ? ' active' : '');
      dot.setAttribute('aria-label', `Página ${p + 1} de ${pageCount}`);
      dot.onclick = () => grid.scrollTo({ left: p * grid.clientWidth, behavior: 'smooth' });
      gridDots.appendChild(dot);
    }
    grid.onscroll = () => {
      const page = Math.round(grid.scrollLeft / grid.clientWidth);
      [...gridDots.children].forEach((d, i) => d.classList.toggle('active', i === page));
    };
  } else {
    grid.onscroll = null;
  }
}

async function renderFsLevel() {
  const rootFolder = state.presets.find((p) => p.id === state.currentFolderId);
  breadcrumbEl.style.display = 'block';
  breadcrumbEl.textContent = `💾 ${rootFolder ? rootFolder.name : ''} / ${state.currentFsPath.split(/[\\/]/).pop()}`;

  let entries = [];
  try {
    const res = await api(`/fs/list?path=${encodeURIComponent(state.currentFsPath)}`);
    entries = res.entries;
  } catch (e) {
    showToast(`Erro lendo pasta: ${e.message}`, false);
  }

  const tiles = [buildFsBackTile(), ...entries.map((entry, i) => (entry.isDir ? buildFsDirTile(entry, i) : buildFsFileTile(entry, i)))];
  paginate(tiles);
}

function tileRects() {
  return new Map([...grid.querySelectorAll('.tile[data-preset-id]')].map((t) => [t.dataset.presetId, t.getBoundingClientRect()]));
}

function slideFrom(before) {
  const view = grid.getBoundingClientRect();
  for (const tile of grid.querySelectorAll('.tile[data-preset-id]')) {
    const now = tile.getBoundingClientRect();
    if (now.right < view.left || now.left > view.right) continue;
    const was = before.get(tile.dataset.presetId);
    if (!was) {
      tile.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
      continue;
    }
    const dx = was.left - now.left;
    const dy = was.top - now.top;
    const sx = was.width / now.width;
    const sy = was.height / now.height;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) continue;
    tile.animate(
      [{ transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: 'top left', transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
    );
  }
}

export async function renderGrid({ animate = false } = {}) {
  const place = `${state.currentFolderId}|${state.currentFsPath}`;
  const samePlace = place === lastPlace;
  pendingPage = samePlace && grid.clientWidth ? Math.round(grid.scrollLeft / grid.clientWidth) : 0;
  lastPlace = place;
  grid.classList.toggle('settled', samePlace);
  const before = animate && samePlace ? tileRects() : null;
  grid.innerHTML = '';
  gridDots.innerHTML = '';

  if (state.currentFsPath) {
    await renderFsLevel();
    applyRunning();
    return;
  }

  const here = state.presets.filter((p) => (p.parentId || null) === state.currentFolderId);
  const currentFolder = state.currentFolderId ? state.presets.find((p) => p.id === state.currentFolderId) : null;

  breadcrumbEl.innerHTML = '';
  if (currentFolder) {
    breadcrumbEl.style.display = 'block';
    breadcrumbEl.textContent = `📁 ${currentFolder.name}`;
  } else {
    breadcrumbEl.style.display = 'none';
  }

  if (!here.length && !currentFolder) {
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    hint.textContent = 'Nenhum botão ainda. Toque em ⚙ para criar o primeiro.';
    grid.appendChild(hint);
    return;
  }

  const ordered = [...here].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  const tiles = ordered.map((item, i) => {
    if (item.kind === 'folder') return buildFolderTile(item, i, state.presets.filter((p) => p.parentId === item.id).length);
    if (item.kind === 'fs-folder') return buildFsFolderTile(item, i);
    if (item.kind === 'widget') return buildWidgetTile(item, i);
    return buildTile(item, i);
  });
  if (currentFolder) tiles.unshift(buildBackTile());

  paginate(tiles);
  refreshWidgetTiles();
  applyRunning();
  applyStates();
  refreshLiveTiles();
  if (before) slideFrom(before);
}

let runningIds = new Set();
let tileStates = {};

function applyRunning() {
  grid.querySelectorAll('.tile[data-preset-id]').forEach((tile) => {
    tile.classList.toggle('running', runningIds.has(tile.dataset.presetId));
  });
}

function applyStates() {
  grid.querySelectorAll('.tile[data-preset-id]').forEach((tile) => {
    const preset = state.presets.find((p) => p.id === tile.dataset.presetId);
    if (!preset?.stateSource) return;
    const on = tileStates[preset.stateSource] === true;
    tile.classList.toggle('on', on);
    if (preset.colorOn) tile.style.setProperty('--tile-accent', on ? preset.colorOn : preset.bgColor || colorFor(preset.id || preset.name));
  });
}

export function setTileStates(s) {
  tileStates = s || {};
  applyStates();
}

export function refreshLiveTiles() {
  const s = getLastStats();
  grid.querySelectorAll('.tile-live').forEach((el) => {
    el.textContent = s ? LIVE_FORMATS[el.dataset.live](s) : '--';
  });
}

document.addEventListener('stats:update', refreshLiveTiles);
setInterval(refreshLiveTiles, 15000);

export async function pollRunning() {
  try {
    const { ids } = await api('/presets/running');
    runningIds = new Set(ids);
    applyRunning();
  } catch {
  }
}

async function runPreset(id, btn, variant) {
  if (btn.classList.contains('loading')) return;
  btn.classList.add('firing', 'loading');
  setTimeout(() => btn.classList.remove('firing'), 200);
  const query = variant === 'double' ? '?variant=double' : '';
  try {
    const res = await fetch(`/api/presets/${id}/run${query}`, { method: 'POST' });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResults = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nlIndex;
      while ((nlIndex = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nlIndex);
        buffer = buffer.slice(nlIndex + 1);
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'error') throw new Error(msg.error);
        if (msg.type === 'done') {
          finalResults = msg.results;
        } else if (msg.type === 'step' && msg.total > 1) {
          showToast(`Passo ${msg.index + 1}/${msg.total}: ${msg.ok ? 'OK' : 'FALHOU'} — ${msg.step}`, msg.ok);
        }
      }
    }

    const failed = (finalResults || []).filter((r) => !r.ok);
    showToast(
      failed.length ? `FALHOU: ${failed.map((f) => f.step + ' - ' + f.error).join('; ')}` : 'OK — disparado.',
      !failed.length
    );
  } catch (e) {
    showToast(`PC OFFLINE OU ERRO: ${e.message}`, false);
  } finally {
    btn.classList.remove('loading');
  }
}

async function killPresetAction(id, btn) {
  btn.classList.add('killed');
  setTimeout(() => btn.classList.remove('killed'), 300);
  try {
    const { results } = await api(`/presets/${id}/kill`, { method: 'POST' });
    const closed = results.filter((r) => r.ok).length;
    showToast(closed ? `Encerrado (${closed}/${results.length})` : 'Nada rodando pra encerrar', closed > 0);
  } catch (e) {
    showToast(`PC OFFLINE OU ERRO: ${e.message}`, false);
  }
}

export const resizeTile = enableTileResize(grid, {
  metrics: () => ({ tileW: currentLayout.tileW, tileH: currentLayout.tileH, gap: currentLayout.gap, maxRows: currentLayout.rows }),
  onResize: async (id, size) => {
    const preset = state.presets.find((p) => p.id === id);
    if (!preset) return;
    const previous = preset.size;
    preset.size = size;
    renderGrid({ animate: true });
    try {
      await api(`/presets/${id}`, { method: 'PUT', body: JSON.stringify({ size }) });
    } catch (e) {
      preset.size = previous;
      renderGrid({ animate: true });
      showToast(`Erro mudando o tamanho: ${e.message}`, false);
    }
  },
});

enableTileDrag(grid, {
  getParentId: () => state.currentFolderId,
  onReordered: (list) => {
    if (list) state.presets = list;
    renderGrid();
  },
});
