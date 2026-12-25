import { api } from './api.js';
import { t } from './i18n.js';
import { state } from './state.js';
import { showToast } from './toast.js';
import { duplicatePreset } from './duplicate.js';
import { confirmDialog } from './confirm.js';
import { otherProfiles, copyToProfile } from './profiles.js';
import { newTab, resizeTile } from './grid.js';
import { WIDGETS, openWidgetPanel } from './widgets/registry.js';
import { blockedByLock, readEditLock } from './edit-lock-core.js';

let menuEl = null;

function refresh() {
  document.dispatchEvent(new CustomEvent('deck:refresh'));
}

function close() {
  menuEl?.remove();
  menuEl = null;
}

function itemsFor(tile) {
  const preset = tile && state.presets.find((p) => p.id === tile.dataset.presetId);
  if (!preset) {
    return [
      [t('＋ Adicionar botão…'), () => { location.href = '/config/?add=1' + (state.currentFolderId ? '&folder=' + state.currentFolderId : ''); }],
      [t('＋ Nova aba…'), newTab],
    ];
  }
  const isFolder = preset.kind === 'folder';
  const hasPanelItem = preset.kind === 'widget' && WIDGETS.get(preset.widget?.type)?.menuPanel;
  return [
    hasPanelItem
      ? [t('☰ Abrir painel…'), () => openWidgetPanel(preset)]
      : [isFolder ? t('↳ Abrir') : t('▶ Executar'), () => tile.click()],
    [t('✎ Editar…'), () => { location.href = '/config/?id=' + preset.id; }],
    [preset.pinned ? t('☆ Desafixar') : t('★ Fixar na primeira página'), () => api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ pinned: !preset.pinned }) }).then(refresh)],
    ...(preset.kind === 'widget' ? [[t('⤡ Redimensionar'), () => resizeTile(tile)]] : []),
    [t('⧉ Duplicar'), () => duplicate(preset)],
    ...(otherProfiles().length ? [[t('⇄ Copiar para outro perfil…'), () => copyToProfile(preset)]] : []),
    'sep',
    [isFolder ? t('🗑 Remover pasta (e o que tem dentro)') : t('🗑 Remover'), () => remove(preset), true],
  ];
}

function descendants(id) {
  const out = [];
  for (const p of state.presets) {
    if (p.parentId === id) out.push(p.id, ...descendants(p.id));
  }
  return out;
}

async function remove(preset) {
  const inside = preset.kind === 'folder' ? descendants(preset.id) : [];
  const question = inside.length === 1
    ? t('Remover "{nome}" e 1 item(ns) dentro dela?', { nome: preset.name })
    : inside.length
      ? t('Remover "{nome}" e {total} item(ns) dentro dela?', { nome: preset.name, total: inside.length })
      : t('Remover "{nome}"?', { nome: preset.name });
  if (!(await confirmDialog(question, { okLabel: t('Remover'), danger: true }))) return;
  for (const id of [...inside, preset.id]) await api(`/presets/${id}`, { method: 'DELETE' });
  if (state.currentFolderId === preset.id) state.currentFolderId = preset.parentId || null;
  refresh();
  showToast(t('"{nome}" removido.', { nome: preset.name }));
}

function tabItems(id) {
  const tab = state.presets.find((p) => p.id === id);
  return [
    [t('✎ Editar aba…'), () => { location.href = '/config/?folder=' + id; }],
    'sep',
    [t('🗑 Remover aba (e o que tem dentro)'), () => remove(tab), true],
  ];
}

async function duplicate(preset) {
  const { root } = await duplicatePreset(state.presets, preset.id);
  refresh();
  showToast(t('"{nome}" adicionado.', { nome: root.name }));
}

function show(x, y, items) {
  close();
  menuEl = document.createElement('div');
  menuEl.className = 'ctx-menu';
  menuEl.setAttribute('role', 'menu');
  for (const item of items) {
    if (item === 'sep') {
      menuEl.append(Object.assign(document.createElement('div'), { className: 'ctx-sep' }));
      continue;
    }
    const [label, run, danger] = item;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'menuitem');
    btn.className = 'ctx-item' + (danger ? ' danger' : '');
    btn.textContent = label;
    btn.onclick = async () => {
      close();
      try {
        await run();
      } catch (e) {
        showToast(t('Erro: {erro}', { erro: e.message }), false);
      }
    };
    menuEl.append(btn);
  }
  document.body.append(menuEl);
  const { width, height } = menuEl.getBoundingClientRect();
  menuEl.style.left = `${Math.max(4, Math.min(x, innerWidth - width - 4))}px`;
  menuEl.style.top = `${Math.max(4, Math.min(y, innerHeight - height - 4))}px`;
  menuEl.querySelector('button')?.focus();
}

document.addEventListener('contextmenu', (e) => {
  const target = e.target;
  if (target.closest('#audio-mixer, .picker-overlay, input, textarea, select, header, footer, #stats')) return;
  const tile = target.closest('.tile');
  if (tile && !tile.dataset.presetId) {
    e.preventDefault();
    return;
  }
  e.preventDefault();
  const tab = target.closest('[data-tab-id]');
  if (blockedByLock(readEditLock(localStorage), 'edit-menu')) {
    if (tab || (tile && !tile.dataset.hold)) showToast(t('Edição travada neste aparelho'));
    return;
  }
  show(e.clientX, e.clientY, tab ? tabItems(tab.dataset.tabId) : itemsFor(tile));
});

document.addEventListener('mousedown', (e) => {
  if (menuEl && !menuEl.contains(e.target)) close();
});
window.addEventListener('blur', close);
window.addEventListener('resize', close);
document.addEventListener('keydown', (e) => {
  if (!menuEl) return;
  if (e.key === 'Escape') {
    e.stopPropagation();
    close();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const btns = [...menuEl.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length].focus();
  }
}, true);
