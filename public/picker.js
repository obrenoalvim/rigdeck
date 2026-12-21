import { api } from './api.js';
import { state } from './state.js';

export function iconSrcFor(target) {
  if (!target) return null;
  const steamId = target.match(/^steam:\/\/rungameid\/(\d+)/i);
  if (steamId) return `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamId[1]}/header.jpg`;
  if (/^[a-zA-Z]:\\/.test(target) && !/[\\/]$/.test(target)) return `/api/icon?path=${encodeURIComponent(target)}`;
  return null;
}

export function acronymOf(name) {
  return name
    .split(/[\s\-:]+/)
    .filter(Boolean)
    .map((w) => (/^\d+$/.test(w) ? w : w[0]))
    .join('')
    .toUpperCase();
}

export function matchesQuery(name, query) {
  const q = query.toLowerCase();
  return name.toLowerCase().includes(q) || acronymOf(name).toLowerCase().includes(q);
}

export function targetsOnDeck(presets) {
  return new Set(presets.flatMap((p) => p.steps ?? []).filter((s) => s.target).map((s) => s.target.toLowerCase()));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function openModal(title, subtitle) {
  const overlay = el('div', 'picker-overlay');
  const box = el('div', 'picker-box');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', title);
  const head = el('div', 'picker-head');
  head.append(el('div', 'picker-title', title), el('div', 'picker-sub', subtitle));
  const body = el('div', 'picker-body');
  const footer = el('div', 'picker-footer');
  box.append(head, body, footer);
  overlay.append(box);
  document.body.append(overlay);

  const opener = document.activeElement;
  let done;
  const result = new Promise((resolve) => (done = resolve));
  const finish = (value) => {
    window.removeEventListener('keydown', onKey, true);
    overlay.remove();
    opener?.focus?.();
    done(value);
  };
  const onKey = (e) => {
    if (e.key !== 'Escape' || overlay !== [...document.querySelectorAll('.picker-overlay')].pop()) return;
    e.stopPropagation();
    finish(null);
  };
  window.addEventListener('keydown', onKey, true);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) finish(null);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...box.querySelectorAll('.picker-row')];
    if (!rows.length) return;
    e.preventDefault();
    const i = rows.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? Math.min(i + 1, rows.length - 1) : i - 1;
    if (next < 0) box.querySelector('input')?.focus();
    else rows[next].focus();
  });
  return { head, body, footer, finish, result };
}

function makeIcon(name, target) {
  const wrap = el('div', 'picker-icon fallback', (acronymOf(name)[0] || name[0] || '?').toUpperCase());
  const src = iconSrcFor(target);
  if (!src) return wrap;
  const img = new Image();
  img.alt = '';
  img.loading = 'lazy';
  img.onload = () => img.classList.add('loaded');
  img.onerror = () => img.remove();
  img.src = src;
  wrap.append(img);
  return wrap;
}

const TABS = [
  ['all', 'TODOS', () => true],
  ['app', 'APPS', (p) => p.source === 'App' && p.category !== 'game'],
  ['game', 'JOGOS', (p) => p.category === 'game'],
  ['Steam', 'STEAM', (p) => p.source === 'Steam'],
  ['Epic', 'EPIC', (p) => p.source === 'Epic'],
];

export async function pickPrograms({ multi, presets = [] }) {
  const modal = openModal(
    multi ? 'Adicionar programas' : 'Escolher programa',
    multi ? 'Marque quantos quiser. Cada um vira um atalho.' : 'Clique num programa para usar.'
  );
  const picked = new Map();
  const onDeck = targetsOnDeck(presets);
  let tab = 'all';

  const tabsEl = el('div', 'picker-tabs');
  const search = el('input', 'picker-search');
  search.placeholder = '🔎 Buscar por nome ou sigla (ex: CS2)...';
  search.autocomplete = 'off';
  const list = el('div', 'picker-list');
  modal.body.append(tabsEl, search, list);

  const confirmBtn = el('button', 'btn-solid', 'ADICIONAR');
  const browseBtn = el('button', 'btn-ghost', '📂 PROCURAR NO DISCO');
  const cancelBtn = el('button', 'btn-ghost', 'CANCELAR');
  const spacer = el('span', 'picker-spacer');
  modal.footer.append(browseBtn, spacer, cancelBtn);
  if (multi) modal.footer.append(confirmBtn);

  const updateConfirm = () => {
    confirmBtn.textContent = picked.size ? `ADICIONAR (${picked.size})` : 'ADICIONAR';
    confirmBtn.disabled = picked.size === 0;
  };
  updateConfirm();

  const tabButtons = new Map();
  for (const [id, label, test] of TABS) {
    if (id !== 'all' && !state.programs.some(test)) continue;
    const btn = el('button', 'btn-ghost small picker-tab', label);
    btn.onclick = () => {
      tab = id;
      tabButtons.forEach((b, k) => b.classList.toggle('active', k === id));
      render();
    };
    tabButtons.set(id, btn);
    tabsEl.append(btn);
  }
  tabButtons.get('all').classList.add('active');

  function render() {
    list.innerHTML = '';
    const test = TABS.find(([id]) => id === tab)[2];
    const q = search.value.trim();
    const rows = state.programs.filter((p) => test(p) && (!q || matchesQuery(p.name, q)));
    if (!rows.length) {
      list.append(el('div', 'picker-empty', state.programs.length ? 'Nada encontrado.' : 'Nenhum programa carregado ainda.'));
      return;
    }
    for (const p of rows) {
      const row = el('div', 'picker-row' + (picked.has(p.target) ? ' selected' : ''));
      row.tabIndex = 0;
      const tag = p.source === 'App' ? (p.category === 'game' ? 'JOGO' : 'APP') : p.source.toUpperCase();
      row.append(makeIcon(p.name, p.target), el('span', 'picker-name', p.name));
      if (onDeck.has(p.target.toLowerCase())) row.append(el('span', 'picker-tag on-deck', 'NO DECK'));
      row.append(el('span', 'picker-tag', tag));
      const choose = () => {
        if (!multi) return modal.finish([p]);
        if (picked.has(p.target)) picked.delete(p.target);
        else picked.set(p.target, p);
        row.classList.toggle('selected', picked.has(p.target));
        updateConfirm();
      };
      row.onclick = choose;
      row.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          choose();
        }
      };
      list.append(row);
    }
  }

  search.oninput = render;
  search.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    const rows = list.querySelectorAll('.picker-row');
    if (rows.length === 1) rows[0].click();
    else if (multi && picked.size) confirmBtn.click();
  };
  confirmBtn.onclick = () => modal.finish([...picked.values()]);
  cancelBtn.onclick = () => modal.finish(null);
  browseBtn.onclick = async () => {
    const file = await browseDisk({ mode: 'file' });
    if (!file) return;
    const name = file.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
    const processName = /\.exe$/i.test(file) ? name : '';
    modal.finish([{ name, target: file, processName, source: 'App' }]);
  };

  render();
  search.focus();
  return modal.result;
}

const LAST_DIR_KEY = 'rigdeck-last-browse-dir';
const FILE_EXT = /\.(exe|lnk|bat|cmd|url)$/i;
const DRIVE_ROOT = /^[A-Za-z]:\\$/;
const QUICK_ICONS = {
  'Área de Trabalho': '🖥️',
  Documentos: '📄',
  Downloads: '⬇️',
  Imagens: '🖼️',
  Vídeos: '🎬',
  Música: '🎵',
  Usuário: '👤',
};

export function parentOf(p) {
  const trimmed = p.replace(/[\\/]+$/, '');
  const idx = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  if (idx < 0) return null;
  return idx <= 2 && /^[A-Za-z]:$/.test(trimmed.slice(0, idx)) ? trimmed.slice(0, idx) + '\\' : trimmed.slice(0, idx) || null;
}

function crumbsOf(dir) {
  const unc = dir.match(/^\\\\[^\\]+\\[^\\]+/);
  const names = dir.slice(unc ? unc[0].length : 0).split(/[\\/]/).filter(Boolean);
  const crumbs = unc ? [{ name: unc[0], path: unc[0] + '\\' }] : [];
  for (const name of names) {
    const prev = crumbs.length ? crumbs[crumbs.length - 1].path : null;
    const path = prev === null ? name + '\\' : (prev.endsWith('\\') ? prev : prev + '\\') + name;
    crumbs.push({ name, path });
  }
  return crumbs;
}

function containingRoot(dir, roots) {
  const d = dir.toLowerCase();
  let best = null;
  for (const r of roots) {
    const base = r.path.replace(/[\\/]+$/, '').toLowerCase();
    if ((d === base || d.startsWith(base + '\\')) && (!best || r.path.length > best.path.length)) best = r;
  }
  return best;
}

export async function browseDisk({ mode, start }) {
  const isFolder = mode === 'folder';
  const modal = openModal(
    isFolder ? 'Escolher pasta do disco' : 'Procurar programa no disco',
    isFolder ? 'Navegue até a pasta e toque em Escolher.' : 'Clique num .exe ou atalho para escolher.'
  );
  const upBtn = el('button', 'btn-ghost small', '↑');
  upBtn.title = 'Pasta acima';
  upBtn.setAttribute('aria-label', 'Pasta acima');
  const crumbs = el('nav', 'picker-crumbs');
  crumbs.setAttribute('aria-label', 'Caminho');
  const bar = el('div', 'picker-pathbar');
  bar.append(upBtn, crumbs);
  const quick = el('div', 'picker-quick');
  const list = el('div', 'picker-list picker-browse');
  modal.body.append(bar, quick, list);

  const useBtn = el('button', 'btn-solid', 'ESCOLHER ESTA PASTA');
  const cancelBtn = el('button', 'btn-ghost', 'CANCELAR');
  modal.footer.append(el('span', 'picker-spacer'), cancelBtn);
  if (isFolder) modal.footer.append(useBtn);
  cancelBtn.onclick = () => modal.finish(null);

  let current = null;
  let roots = null;

  function renderCrumbs() {
    crumbs.innerHTML = '';
    const addCrumb = (label, dir, isLast) => {
      const btn = el('button', 'picker-crumb', label);
      btn.type = 'button';
      if (isLast) btn.setAttribute('aria-current', 'page');
      btn.onclick = () => go(dir);
      crumbs.append(btn);
    };
    addCrumb('Este PC', null, !current);
    const parts = current ? crumbsOf(current) : [];
    parts.forEach((part, i) => {
      const sep = el('span', 'picker-sep', '›');
      sep.setAttribute('aria-hidden', 'true');
      crumbs.append(sep);
      addCrumb(part.name, part.path, i === parts.length - 1);
    });
  }

  function renderQuick() {
    quick.innerHTML = '';
    const active = current ? containingRoot(current, roots) : null;
    for (const r of roots) {
      const isDrive = DRIVE_ROOT.test(r.path);
      const btn = el('button', 'picker-quick-item' + (r === active ? ' active' : ''));
      btn.type = 'button';
      if (r === active) btn.setAttribute('aria-current', 'true');
      const icon = el('span', 'picker-quick-icon', isDrive ? '💽' : QUICK_ICONS[r.name] ?? '📁');
      icon.setAttribute('aria-hidden', 'true');
      btn.append(icon, el('span', null, isDrive ? r.name.slice(0, 2) : r.name));
      btn.onclick = () => go(r.path);
      quick.append(btn);
    }
  }

  async function go(dir) {
    let entries;
    try {
      if (!roots) roots = (await api('/fs/roots')).entries;
      entries = dir ? (await api(`/fs/list?path=${encodeURIComponent(dir)}`)).entries : roots;
    } catch {
      list.innerHTML = '';
      list.append(el('div', 'picker-empty', 'Pasta não encontrada ou sem acesso.'));
      return;
    }
    current = dir;
    upBtn.disabled = !dir;
    useBtn.disabled = !dir;
    if (dir) {
      try {
        localStorage.setItem(LAST_DIR_KEY, dir);
      } catch {
      }
    }
    renderCrumbs();
    renderQuick();
    list.innerHTML = '';
    const shown = entries.filter((e) => e.isDir || (!isFolder && FILE_EXT.test(e.name)));
    if (!shown.length) list.append(el('div', 'picker-empty', isFolder ? 'Sem subpastas aqui.' : 'Nenhuma pasta ou programa aqui.'));
    for (const e of shown) {
      const row = el('div', 'picker-row');
      row.tabIndex = 0;
      const icon = e.isDir ? el('div', 'picker-icon fallback', '📁') : makeIcon(e.name, e.path);
      row.append(icon, el('span', 'picker-name', e.name));
      const open = () => (e.isDir ? go(e.path) : modal.finish(e.path));
      row.onclick = open;
      row.onkeydown = (ev) => {
        if (ev.key === 'Enter') open();
      };
      list.append(row);
    }
  }

  upBtn.onclick = () => go(current ? parentOf(current) : null);
  useBtn.onclick = () => current && modal.finish(current);

  let first = start || null;
  if (!first) {
    try {
      first = localStorage.getItem(LAST_DIR_KEY);
    } catch {
      first = null;
    }
  }
  go(first).then(() => {
    if (first && current === null && !list.querySelector('.picker-row')) go(null);
  });
  return modal.result;
}
