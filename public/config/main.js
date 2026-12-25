import { api } from '../api.js';
import { icon, loadIcons } from '../icon.js';
import { pickPrograms, browseDisk } from '../picker.js';
import { showToast, showActionToast } from '../toast.js';
import { confirmDialog } from '../confirm.js';
import { state, STAT_KEYS } from '../state.js';
import { ACTIONS } from './catalog.js';
import { askSite } from '../widgets/uptime-ask.js';
import { askFeed } from '../widgets/feed-ask.js';
import { shiftedOrder, keepOrder } from './order.js';
import { savable } from './drafts.js';
import { createSaveQueue, mergeReload } from './save-queue.js';
import { duplicatePreset } from '../duplicate.js';
import { rangeIds, descendantIds, topLevelIds, withDescendants, moveTargets, undoOrder } from './selection-core.js';
import { bundleOf, bundleFileName, bundleHasSecret, isBundle, bundleRisky, isAllBundle, allCounts } from '../transfer-core.js';
import { isTab, tabsOf } from '../tabs-core.js';
import { askNewTab } from '../tabs.js';
import { renderKeys, renderCrumbs } from './canvas.js';
import { renderActions } from './actions.js';
import { KITS, kitItems } from './kits.js';
import { renderInspector } from './inspector.js';
import { paintDevices } from './devices.js';
import { useProfileTheme } from '../theme.js';
import { loadProfilePrefs, saveAccent, saveStats, statsLocalOnly, setStatsLocalOnly } from '../profile-prefs.js';
import { setStoredAccent, shownAccent, storedAccent } from '../accent.js';
import { createPhotoPicker, photoAllowed } from '../background-core.js';
import { photoStore, encodePhoto, dimStored, setDimStored, clearDimStored } from '../background-store.js';
import { daysText, lastRunText, nextRunText, upcomingSchedules } from '../agenda-core.js';
import { blockedByLock, readEditLock, writeEditLock } from '../edit-lock-core.js';
import { restMinutesOf, writeRestMinutes } from '../rest-core.js';
import { dateLocale, t } from '../i18n.js';

loadIcons();

const ui = { presets: [], folderId: null, selectedId: null, anchorId: null, marked: new Set(), selecting: false, monitors: [], obsScenes: [], audioDevices: { render: [], capture: [] }, profiles: [], lastRuns: {} };

const crumbs = document.getElementById('pe-crumbs');
const keys = document.getElementById('pe-keys');
const inspector = document.getElementById('pe-inspector');
const saveStatus = document.getElementById('pe-save-status');
const actionsPanel = document.getElementById('pe-actions');
const actionSearch = document.getElementById('pe-action-search');
const actionList = document.getElementById('pe-action-list');
const openActionsBtn = document.getElementById('pe-open-actions');
const actionsCloseBtn = document.getElementById('pe-actions-close');
const openSettingsBtn = document.getElementById('pe-open-settings');
const settingsDrawer = document.getElementById('pe-settings');
const closeSettingsBtn = document.getElementById('pe-close-settings');
const statToggles = document.getElementById('pe-stat-toggles');
const importInput = document.getElementById('pe-import');
const importAllInput = document.getElementById('pe-import-all');
const refreshProgramsBtn = document.getElementById('pe-refresh-programs');
const schedulesBox = document.getElementById('pe-schedules');
const pauseInput = document.getElementById('pe-schedule-pause');
const pauseNote = document.getElementById('pe-schedule-paused-note');

const ACTION_BY_ID = new Map();
for (const a of ACTIONS) ACTION_BY_ID.set(a.id, a);

const kitsBox = document.getElementById('pe-kits');
const openKitsBtn = document.getElementById('pe-open-kits');
const appliedKits = new Map();
const kitBusy = new Set();
const kitCards = new Map();

let saveError = null;
let redrawing = false;
let focusValue = '';
let reloadSeq = 0;
let appliedSeq = 0;
let clientIsLocal = null;

const putPreset = (id, patch, opts) => api('/presets/' + id, { method: 'PUT', body: JSON.stringify(savable(patch)), ...opts });

const queue = createSaveQueue({
  send: putPreset,
  onState: (status, error) => {
    saveStatus.textContent = status === 'saving' ? t('Salvando…') : status === 'saved' ? t('Salvo ✓') : t('Não salvo');
    if (status === 'saved') saveError = null;
    if (status !== 'error' || error.message === saveError) return;
    saveError = error.message;
    showToast(t('Erro salvando: {erro}', { erro: error.message }), false);
  },
});

const merge = (list) => mergeReload(ui.presets, list, queue.unsaved());

async function chooseFolder() {
  try {
    if (clientIsLocal === null) clientIsLocal = (await api('/client')).local;
    if (clientIsLocal) return (await api('/fs/pick-folder', { method: 'POST', body: JSON.stringify({ start: null }) })).path;
  } catch {
  }
  return browseDisk({ mode: 'folder', start: null });
}

function selectedPreset() {
  return ui.presets.find((p) => p.id === ui.selectedId);
}

function stacked() {
  return matchMedia('(max-width: 900px)').matches && !matchMedia('(max-height: 500px) and (orientation: landscape)').matches;
}

async function save(patch, redraw = true) {
  const p = selectedPreset();
  if (!p || redrawing) return;
  Object.assign(p, patch);
  queue.push(p.id, patch);
  if (redraw) draw();
}

function markedIds() {
  return siblingIds().filter((id) => ui.marked.has(id));
}

function syncSelected() {
  ui.selectedId = ui.marked.size === 1 ? [...ui.marked][0] : null;
}

function bulkCtx() {
  const ids = markedIds();
  if (ids.length < 2) return null;
  return {
    count: ids.length,
    targets: moveTargets(ui.presets, ids),
    moveTo: (parentId) => moveMarked(ids, parentId),
    paint: (bgColor) => paintMarked(ids, bgColor),
    duplicate: () => duplicateMarked(ids),
    remove: () => removeIds(ids),
  };
}

async function runBulk(items, step) {
  await queue.flush();
  let done = 0;
  try {
    for (const item of items) {
      await step(item);
      done++;
    }
    return true;
  } catch (e) {
    showToast(t('Erro no meio: {feitos} de {total} deram certo. {erro}', { feitos: done, total: items.length, erro: e.message }), false);
    await reload();
    return false;
  }
}

async function restorePatches(items) {
  await runBulk(items, ({ id, patch }) => putPreset(id, patch));
  await reload();
}

async function moveMarked(ids, parentId) {
  const tops = topLevelIds(ui.presets, ids);
  const before = tops.map((id) => ({ id, patch: { parentId: ui.presets.find((p) => p.id === id).parentId ?? null } }));
  if (!(await runBulk(tops, (id) => putPreset(id, { parentId })))) return;
  ui.marked.clear();
  ui.selectedId = null;
  await reload();
  showActionToast(tops.length === 1 ? t('Botão movido.') : t('{total} botões movidos.', { total: tops.length }), t('Desfazer'), () => restorePatches(before));
}

async function paintMarked(ids, bgColor) {
  const before = ids.map((id) => ({ id, patch: { bgColor: ui.presets.find((p) => p.id === id).bgColor ?? null } }));
  if (!(await runBulk(ids, (id) => putPreset(id, { bgColor })))) return;
  await reload();
  showActionToast(bgColor ? t('Cor aplicada.') : t('Cor tirada.'), t('Desfazer'), () => restorePatches(before));
}

async function duplicateMarked(ids) {
  const tops = topLevelIds(ui.presets, ids);
  const copies = [];
  const ok = await runBulk(tops, async (id) => {
    const { root, list } = await duplicatePreset(ui.presets.map(savable), id);
    ui.presets = merge(list);
    copies.push(root.id, ...descendantIds(list, root.id));
  });
  if (!ok) return;
  ui.marked.clear();
  ui.selectedId = null;
  await reload();
  showActionToast(tops.length === 1 ? t('Botão duplicado.') : t('{total} botões duplicados.', { total: tops.length }), t('Desfazer'), async () => {
    await runBulk([...copies].reverse(), (id) => api('/presets/' + id, { method: 'DELETE' }));
    await reload();
  });
}

function pickKey(id, e = {}) {
  if (e.shiftKey && ui.anchorId) {
    for (const x of rangeIds(siblingIds(), ui.anchorId, id)) ui.marked.add(x);
  } else if (e.ctrlKey || e.metaKey || ui.selecting) {
    if (!ui.marked.size && ui.selectedId !== id && siblingIds().includes(ui.selectedId)) ui.marked.add(ui.selectedId);
    if (ui.marked.has(id)) ui.marked.delete(id);
    else ui.marked.add(id);
  } else {
    ui.marked.clear();
    ui.selectedId = id;
    ui.anchorId = id;
    draw();
    if (stacked()) inspector.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    return;
  }
  ui.anchorId = id;
  syncSelected();
  draw();
}

function toggleSelecting() {
  ui.selecting = !ui.selecting;
  if (!ui.selecting) ui.marked.clear();
  draw();
}

function remove() {
  return removeIds(ui.marked.size > 1 ? markedIds() : [ui.selectedId]);
}

async function removeIds(rootIds) {
  const tops = topLevelIds(ui.presets, rootIds.filter((id) => ui.presets.some((p) => p.id === id)));
  if (!tops.length) return;
  await queue.flush();
  const ids = new Set(withDescendants(ui.presets, tops));
  const gone = ui.presets.filter((x) => ids.has(x.id));
  const orders = undoOrder(ui.presets, tops);
  const label = tops.length === 1 ? t('"{nome}" apagado', { nome: ui.presets.find((x) => x.id === tops[0]).name }) : t('{total} botões apagados', { total: tops.length });
  if (!(await runBulk([...gone].reverse(), (x) => api('/presets/' + x.id, { method: 'DELETE' })))) return;
  queue.drop(ids);
  ui.presets = ui.presets.filter((x) => !ids.has(x.id));
  for (const id of ids) ui.marked.delete(id);
  ui.selectedId = null;
  if (ids.has(ui.folderId)) ui.folderId = null;
  draw();
  const nested = gone.length - tops.length;
  const inside = !nested ? '' : ' ' + (nested === 1 ? t('(com 1 item(ns) dentro)') : t('(com {total} item(ns) dentro)', { total: nested }));
  showActionToast(label + inside + '.', t('Desfazer'), async () => {
    if (!(await runBulk(gone, (x) => api('/presets', { method: 'POST', body: JSON.stringify(savable(x)) })))) return;
    await reload();
    try {
      for (const [parentId, saved] of orders) {
        const next = keepOrder(saved, siblingIds(parentId));
        if (next.length) await saveOrder(next, parentId);
      }
    } catch (e) {
      showToast(t('Os botões voltaram, mas a ordem não: {erro}', { erro: e.message }), false);
      await reload();
    }
  });
}

async function duplicate() {
  const p = selectedPreset();
  if (!p) return;
  try {
    const { root, list } = await duplicatePreset(ui.presets.map(savable), p.id);
    ui.presets = merge(list);
    ui.selectedId = root.id;
    draw();
  } catch (e) {
    showToast(t('Erro duplicando: {erro}', { erro: e.message }), false);
  }
}

async function exportPreset() {
  const p = selectedPreset();
  if (!p) return;
  const bundle = bundleOf(ui.presets.map(savable), p.id);
  if (bundleHasSecret(bundle.presets) && !(await confirmDialog(t('Este arquivo leva o endereço e o token de um Webhook. Quem tiver o arquivo pode usar os dois. Exportar mesmo assim?'), { okLabel: t('Exportar') }))) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: bundleFileName(p.name) });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importBundle(data) {
  const items = data.presets;
  if (!Array.isArray(items) || !items.length) throw new Error(t('arquivo sem botões'));
  const count = items.length;
  const question = count === 1 ? t('Importar 1 botão para esta pasta?') : t('Importar {total} botões para esta pasta?', { total: count });
  const names = items.slice(0, 5).map((p) => p.name).join(', ');
  const more = count > 5 ? t(' e mais {total}', { total: count - 5 }) : '';
  const risk = bundleRisky(items) ? ' ' + t('Só importe arquivos de quem você confia: os botões abrem programas e rodam comandos no PC.') : '';
  const ok = await confirmDialog(`${question} ${t('Entram: {nomes}{mais}.', { nomes: names, mais: more })}${risk}`, { okLabel: t('Importar') });
  if (!ok) return;
  const { ids } = await api('/presets/import', { method: 'POST', body: JSON.stringify({ parentId: ui.folderId, presets: items }) });
  await reload();
  showActionToast(ids.length === 1 ? t('1 botão importado.') : t('{total} botões importados.', { total: ids.length }), t('Desfazer'), async () => {
    try {
      for (const id of [...ids].reverse()) await api('/presets/' + id, { method: 'DELETE' });
      await reload();
    } catch (e) {
      showToast(t('Erro desfazendo: {erro}', { erro: e.message }), false);
    }
  });
}

async function addAction(action) {
  let drafts;
  let folderName;
  if (action.needs === 'program') {
    const r = await pickPrograms({ multi: true, presets: ui.presets });
    if (!r || !r.length) return;
    drafts = r.map((p) => action.create(p));
    folderName = r.folderName;
  } else if (action.needs === 'folder') {
    const path = await chooseFolder();
    if (!path) return;
    drafts = [action.create(path)];
  } else if (action.needs === 'site') {
    const options = await askSite();
    if (!options) return;
    drafts = [action.create(options)];
  } else if (action.needs === 'feed') {
    const options = await askFeed();
    if (!options) return;
    drafts = [action.create(options)];
  } else {
    drafts = [action.create()];
  }
  let parentId = ui.folderId;
  let folder = null;
  if (folderName) {
    folder = await api('/presets', { method: 'POST', body: JSON.stringify({ name: folderName, icon: '📁', kind: 'folder', steps: [], parentId }) });
    if (!ui.presets.some((p) => p.id === folder.id)) ui.presets.push(folder);
    parentId = folder.id;
  }
  let incomplete = false;
  for (const draft of drafts) {
    const body = savable({ ...draft, parentId });
    const created = await api('/presets', { method: 'POST', body: JSON.stringify(body) });
    const [kept] = mergeReload([{ ...draft, id: created.id }], [created], new Map());
    const at = ui.presets.findIndex((p) => p.id === created.id);
    if (at < 0) ui.presets.push(kept);
    else ui.presets[at] = kept;
    if (body.steps?.length < draft.steps.length && draft.steps.some((s) => s.type === 'close')) incomplete = true;
    ui.selectedId = created.id;
  }
  if (folder) ui.selectedId = folder.id;
  closeActions();
  draw();
  if (incomplete) showToast(t('Preencha o nome do processo para o botão fechar o programa.'), false);
  const blank = [...inspector.querySelectorAll('.pe-step-head + .pe-row > input')].find((el) => !el.value || el.value === 'https://');
  if (blank) {
    blank.scrollIntoView({ block: 'center' });
    blank.focus();
  }
}

async function addKit(kit) {
  if (kitBusy.has(kit.id) || appliedKits.has(kit.id)) return;
  kitBusy.add(kit.id);
  paintKit(kit);
  const name = t(kit.label);
  const folderName = siblingIds().length ? name : null;
  try {
    const { ids } = await api('/presets/import', { method: 'POST', body: JSON.stringify({ parentId: ui.folderId, presets: kitItems(kit, folderName) }) });
    await reload();
    appliedKits.set(kit.id, ids);
    syncKits();
    closeActions();
    const missing = kit.actions.includes('game-time') ? ' ' + t('Falta escolher o jogo no botão Hora do Jogo.') : '';
    showActionToast(t('Kit "{nome}" criado.', { nome: name }) + missing, t('Desfazer'), () => undoKit(kit));
  } catch (e) {
    showToast(t('Erro criando o kit: {erro}', { erro: e.message }), false);
  } finally {
    kitBusy.delete(kit.id);
    paintKit(kit);
  }
}

async function undoKit(kit) {
  const left = appliedKits.get(kit.id);
  if (!left) return;
  const created = new Set(left);
  try {
    while (left.length) {
      const id = left[left.length - 1];
      const kept = ui.presets.some((p) => p.parentId === id && !created.has(p.id));
      if (!kept && ui.presets.some((p) => p.id === id)) await api('/presets/' + id, { method: 'DELETE' });
      left.pop();
    }
    appliedKits.delete(kit.id);
  } catch (e) {
    showToast(t('Erro desfazendo: {erro}', { erro: e.message }), false);
  }
  await reload();
  paintKit(kit);
}

function syncKits() {
  for (const [kitId, ids] of appliedKits) {
    if (ui.presets.some((p) => ids.includes(p.id))) continue;
    appliedKits.delete(kitId);
    paintKit(KITS.find((kit) => kit.id === kitId));
  }
}

function paintKit(kit) {
  const card = kitCards.get(kit.id);
  const done = appliedKits.has(kit.id);
  card.disabled = done || kitBusy.has(kit.id);
  card.classList.toggle('done', done);
}

function renderKitCards() {
  for (const kit of KITS) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'pe-kit';
    const glyphs = document.createElement('span');
    glyphs.className = 'pe-kit-icons';
    for (const actionId of kit.actions) {
      const glyph = document.createElement('span');
      glyph.className = 'pe-action-icon';
      glyph.append(icon(ACTION_BY_ID.get(actionId).glyph));
      glyphs.append(glyph);
    }
    const name = Object.assign(document.createElement('strong'), { textContent: t(kit.label) });
    const desc = Object.assign(document.createElement('span'), { className: 'pe-kit-desc', textContent: t(kit.description) });
    card.append(glyphs, name, desc);
    card.addEventListener('click', () => addKit(kit));
    kitCards.set(kit.id, card);
    kitsBox.append(card);
    paintKit(kit);
  }
}

function setKitsOpen(open) {
  if (open && !kitsBox.childElementCount) renderKitCards();
  kitsBox.hidden = !open;
  openKitsBtn.setAttribute('aria-expanded', String(open));
}

function paintKitsButton() {
  const locked = blockedByLock(readEditLock(localStorage), 'add-button');
  openKitsBtn.hidden = locked;
  if (locked) setKitsOpen(false);
}

openKitsBtn.addEventListener('click', () => setKitsOpen(kitsBox.hidden));
actionSearch.addEventListener('input', () => setKitsOpen(false));

function siblingIds(parentId = ui.folderId) {
  return ui.presets.filter((p) => (p.parentId || null) === parentId).map((p) => p.id);
}

async function saveOrder(ids, parentId = ui.folderId) {
  const list = await api('/presets/reorder', { method: 'POST', body: JSON.stringify({ parentId, ids }) });
  ui.presets = merge(list);
  draw();
}

async function moveKey(draggedId, targetId) {
  const siblings = siblingIds();
  const idx = siblings.indexOf(draggedId);
  if (idx >= 0) siblings.splice(idx, 1);
  if (targetId === null) {
    siblings.push(draggedId);
  } else {
    const tIdx = siblings.indexOf(targetId);
    if (tIdx >= 0) siblings.splice(tIdx, 0, draggedId);
    else siblings.push(draggedId);
  }
  await saveOrder(siblings);
}

async function shiftKey(delta) {
  const parentId = selectedPreset().parentId || null;
  const next = shiftedOrder(siblingIds(parentId), ui.selectedId, delta);
  if (next) await saveOrder(next, parentId);
}

async function reload() {
  const seq = ++reloadSeq;
  let version;
  let list;
  do {
    version = queue.version;
    list = await api('/presets');
  } while (version !== queue.version);
  if (seq < appliedSeq) return;
  appliedSeq = seq;
  const before = selectedPreset();
  const single = before && ui.marked.size < 2;
  ui.presets = merge(list);
  syncKits();
  for (const id of ui.marked) if (!ui.presets.some((p) => p.id === id)) ui.marked.delete(id);
  const orphans = [...queue.unsaved().keys()].filter((id) => !ui.presets.some((p) => p.id === id));
  if (orphans.length) {
    queue.drop(orphans);
    showToast(t('Uma mudança não foi salva: o botão foi apagado em outro aparelho.'), false);
  }
  const after = selectedPreset();
  const editing = single && inspector.contains(document.activeElement);
  if (ui.selectedId && !after) ui.selectedId = null;
  if (ui.folderId && !ui.presets.some((p) => p.id === ui.folderId)) ui.folderId = null;
  if (!editing) return draw();
  if (before === after) return;
  showToast(after ? t('Este botão mudou em outro aparelho. A tela foi atualizada.') : t('Este botão foi apagado em outro aparelho.'), false);
  redrawOverTyping();
}

function redrawOverTyping() {
  const field = document.activeElement;
  const label = field.getAttribute('aria-label');
  const peers = () => [...inspector.querySelectorAll('input, textarea, select')].filter((el) => el.getAttribute('aria-label') === label);
  const old = peers();
  const index = old.indexOf(field);
  const typed = field.value;
  const original = focusValue;
  redrawing = true;
  draw();
  redrawing = false;
  if (index < 0 || typed === original) return;
  const fresh = peers();
  const next = fresh[index];
  if (!next || fresh.length !== old.length || next.value !== original) {
    showToast(t('O que você estava digitando não foi gravado: esse campo mudou em outro aparelho.'), false);
    return;
  }
  next.focus();
  next.value = typed;
  let committed = false;
  next.addEventListener('change', () => (committed = true));
  next.addEventListener('blur', () => committed || next.dispatchEvent(new Event('change')), { once: true });
}

function openFolder(id) {
  ui.folderId = id;
  ui.selectedId = isTab(ui.presets.find((p) => p.id === id)) ? id : null;
  ui.marked.clear();
  draw();
}

async function newTab() {
  const tab = await askNewTab();
  if (!tab) return;
  if (!ui.presets.some((p) => p.id === tab.id)) ui.presets.push(tab);
  openFolder(tab.id);
}

function draw() {
  syncKits();
  const sel = selectedPreset();
  const ids = siblingIds(sel?.parentId || null);
  const ctx = {
    save,
    remove,
    duplicate,
    exportPreset,
    openFolder,
    chooseFolder,
    bulk: bulkCtx(),
    tabs: tabsOf(ui.presets),
    isCurrent: (preset) => ui.presets.includes(preset),
    shift: shiftKey,
    canShiftLeft: shiftedOrder(ids, ui.selectedId, -1) !== null,
    canShiftRight: shiftedOrder(ids, ui.selectedId, 1) !== null,
    monitors: ui.monitors,
    obsScenes: ui.obsScenes,
    audioDevices: ui.audioDevices,
    profiles: ui.profiles,
    pickProgram: async () => (await pickPrograms({ multi: false, presets: ui.presets }))?.[0] || null,
    linkTitle: (url) => api('/link-meta?url=' + encodeURIComponent(url)).then((r) => r.title, () => null)
  };
  renderSchedules();
  renderCrumbs(crumbs, ui.presets, ui.folderId, { onOpen: openFolder, onNewTab: newTab, selecting: ui.selecting, onToggleSelect: toggleSelecting });
  renderKeys(keys, {
    presets: ui.presets,
    folderId: ui.folderId,
    selectedId: ui.selectedId,
    marked: ui.marked,
    selecting: ui.selecting,
    compact: stacked(),
    onSelect: pickKey,
    onOpenFolder: openFolder,
    onEmpty: openActions,
    onDropAction: (id) => addAction(ACTION_BY_ID.get(id)),
    onMove: moveKey
  });
  renderInspector(inspector, sel, ctx);
}

function renderSchedules() {
  const now = new Date();
  const items = upcomingSchedules(ui.presets, now);
  if (!items.length) {
    schedulesBox.replaceChildren(Object.assign(document.createElement('p'), { className: 'pe-schedules-empty', textContent: t('Nenhum botão com horário.') }));
    return;
  }
  schedulesBox.replaceChildren(
    ...items.map(({ preset }) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'pe-schedule-row';
      const name = Object.assign(document.createElement('strong'), { textContent: preset.name });
      const when = Object.assign(document.createElement('span'), { textContent: `${preset.schedule.time} · ${daysText(preset.schedule.days)}` });
      const parts = [name, when];
      const run = ui.lastRuns[preset.id];
      if (run) parts.push(Object.assign(document.createElement('span'), { className: run.ok ? '' : 'pe-schedule-fail', textContent: lastRunText(run, now) }));
      parts.push(Object.assign(document.createElement('span'), { textContent: t('Roda {quando}', { quando: nextRunText(preset.schedule, now) }) }));
      row.append(...parts);
      row.addEventListener('click', () => openScheduled(preset.id));
      return row;
    })
  );
}

function openScheduled(id) {
  const preset = ui.presets.find((p) => p.id === id);
  if (!preset) return;
  hideSettings();
  ui.folderId = preset.parentId || null;
  ui.selectedId = id;
  ui.marked.clear();
  draw();
  if (stacked()) inspector.scrollIntoView({ block: 'start' });
}

function paintPause(paused) {
  pauseInput.checked = paused;
  pauseNote.hidden = !paused;
  schedulesBox.classList.toggle('paused', paused);
}

function openActions() {
  actionsPanel.classList.add('open');
  actionSearch.focus();
}

function closeActions() {
  actionsPanel.classList.remove('open');
}

let connectTimer;

function hideSettings() {
  settingsDrawer.hidden = true;
  clearInterval(connectTimer);
}

async function load() {
  ui.presets = await api('/presets');
  try { ui.monitors = await api('/monitors'); } catch (e) { ui.monitors = []; }
  try { ui.obsScenes = await api('/obs/scenes'); } catch (e) { ui.obsScenes = []; }
  try { ui.audioDevices = await api('/audio/devices'); } catch (e) { ui.audioDevices = { render: [], capture: [] }; }
  try { ui.profiles = (await api('/profiles')).profiles; } catch (e) { ui.profiles = []; }
  try { ui.lastRuns = await api('/schedule/last'); } catch (e) { ui.lastRuns = {}; }
  const wantsKits = location.hash === '#kits';
  const params = new URLSearchParams(location.search);
  const linked = ui.presets.find((p) => p.id === params.get('id'));
  if (linked) {
    ui.folderId = linked.parentId || null;
    ui.selectedId = linked.id;
  }
  const folder = ui.presets.find((p) => p.id === params.get('folder'));
  if (folder) {
    ui.folderId = folder.id;
    if (isTab(folder)) ui.selectedId = folder.id;
  }
  history.replaceState(null, '', location.pathname);
  draw();
  if (params.get('add') === '1') openActions();
  if (wantsKits && !openKitsBtn.hidden) {
    openActions();
    setKitsOpen(true);
  }
  api('/programs').then((list) => (state.programs = list)).catch(() => {});
  api('/schedule/pause').then((r) => paintPause(r.paused)).catch(() => {});
}

load().catch((e) => showToast(t('Erro carregando: {erro}', { erro: e.message }), false));

const profileLabel = document.getElementById('pe-profile');
let activeProfileId = null;

async function showProfile() {
  try {
    const data = await api('/profiles');
    activeProfileId = data.active;
    ui.profiles = data.profiles;
    const active = data.profiles.find((p) => p.id === data.active);
    profileLabel.textContent = data.profiles.length > 1 && active ? t('Perfil: {nome}', { nome: active.name }) : '';
    if (active?.theme) useProfileTheme(active.theme);
  } catch {
    profileLabel.textContent = '';
  }
}

showProfile();

const es = new EventSource('/api/events');
es.addEventListener('message', (e) => {
  try {
    const msg = JSON.parse(e.data);
    if (msg.type === 'presets-changed') reload();
    if (msg.type === 'prefs-changed') loadProfilePrefs();
    if (msg.type === 'approval-request') showToast(t('Um aparelho pediu acesso. Veja em Configurações.'));
    if (msg.type === 'approvals-changed' || msg.type === 'approval-request') paintDevices().catch(() => {});
    if (msg.type === 'approvals-changed' && !settingsDrawer.hidden) showConnect();
    if (msg.type === 'schedule-pause-changed') paintPause(msg.paused);
    if (msg.type === 'schedule-ran') {
      ui.lastRuns[msg.id] = { at: msg.at, ok: msg.ok, error: msg.error, errorKey: msg.errorKey, errorVars: msg.errorVars };
      renderSchedules();
    }
    if (msg.type === 'profile-changed') {
      loadProfilePrefs();
      const before = activeProfileId;
      const names = () => JSON.stringify(ui.profiles.map((p) => [p.id, p.name]));
      const listed = names();
      showProfile().then(() => {
        if (activeProfileId !== before) {
          if (inspector.contains(document.activeElement)) document.activeElement.blur();
          if (queue.unsaved().size) showToast(t('A última mudança não foi salva: o perfil mudou.'), false);
          queue.clear();
          ui.presets = [];
          ui.folderId = null;
          ui.selectedId = null;
          ui.marked.clear();
          draw();
        } else if (names() !== listed) {
          if (inspector.contains(document.activeElement)) redrawOverTyping();
          else draw();
        }
        reload();
      });
    }
  } catch (err) {}
});

inspector.addEventListener('focusin', (e) => (focusValue = e.target.value));

window.addEventListener('pagehide', () => {
  if (inspector.contains(document.activeElement)) document.activeElement.blur();
  for (const [id, patch] of queue.unsaved()) putPreset(id, patch, { keepalive: true }).catch(() => {});
});
window.addEventListener('beforeunload', (e) => {
  const size = [...queue.unsaved().values()].reduce((total, patch) => total + new Blob([JSON.stringify(savable(patch))]).size, 0);
  if (saveError || size > 60000) e.preventDefault();
});

renderActions(actionList, actionSearch, addAction);
paintKitsButton();
openActionsBtn.addEventListener('click', openActions);
actionsCloseBtn.addEventListener('click', closeActions);

const connectBox = document.getElementById('pe-connect');
const connectNote = document.getElementById('pe-connect-note');
document.getElementById('pe-approval').addEventListener('approval-saved', () => showConnect());

async function showConnect() {
  try {
    const entries = await api('/connect');
    connectNote.hidden = !entries.some((entry) => entry.invite);
    connectBox.replaceChildren(
      ...entries.map((entry) => {
        const figure = document.createElement('figure');
        figure.innerHTML = entry.svg;
        const caption = document.createElement('figcaption');
        caption.textContent = `${entry.name}: ${entry.url}`;
        figure.append(caption);
        return figure;
      })
    );
    if (!entries.length) connectBox.textContent = t('Nenhuma rede encontrada.');
  } catch (e) {
    connectBox.textContent = t('Erro gerando o QR: {erro}', { erro: e.message });
  }
}

const backupsBox = document.getElementById('pe-backups');

function brDate(date) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(dateLocale());
}

async function restoreBackup(date) {
  const label = brDate(date);
  const ok = await confirmDialog(t('Voltar os botões para {data}?', { data: label }), { okLabel: t('Restaurar') });
  if (!ok) return;
  try {
    await queue.flush();
    queue.clear();
    const before = await api('/presets');
    await api('/backups/restore', { method: 'POST', body: JSON.stringify({ date }) });
    await reload();
    showActionToast(t('Botões restaurados.'), t('Desfazer'), async () => {
      try {
        await api('/import', { method: 'POST', body: JSON.stringify(before) });
        await reload();
      } catch (e) {
        showToast(t('Erro desfazendo: {erro}', { erro: e.message }), false);
      }
    });
  } catch (e) {
    showToast(t('Erro restaurando: {erro}', { erro: e.message }), false);
  }
  loadBackups();
}

async function loadBackups() {
  try {
    const list = await api('/backups');
    if (!list.length) {
      const hint = Object.assign(document.createElement('p'), { textContent: t('A primeira cópia aparece depois da próxima mudança.') });
      backupsBox.replaceChildren(hint);
      return;
    }
    backupsBox.replaceChildren(
      ...list.map((entry) => {
        const row = document.createElement('div');
        row.className = 'pe-backup-row';
        const label = brDate(entry.date);
        const text = document.createElement('span');
        text.textContent = entry.buttons === 1 ? t('{data} · 1 botão', { data: label }) : t('{data} · {total} botões', { data: label, total: entry.buttons });
        const button = Object.assign(document.createElement('button'), {
          type: 'button',
          className: 'btn-ghost small',
          textContent: t('Restaurar'),
        });
        button.setAttribute('aria-label', t('Restaurar cópia de {data}', { data: label }));
        button.addEventListener('click', () => restoreBackup(entry.date));
        row.append(text, button);
        return row;
      })
    );
  } catch (e) {
    backupsBox.textContent = t('Erro lendo as cópias: {erro}', { erro: e.message });
  }
}

pauseInput.addEventListener('change', async () => {
  try {
    const { paused } = await api('/schedule/pause', { method: 'PUT', body: JSON.stringify({ paused: pauseInput.checked }) });
    paintPause(paused);
  } catch (e) {
    paintPause(!pauseInput.checked);
    showToast(t('Erro mudando a pausa: {erro}', { erro: e.message }), false);
  }
});

openSettingsBtn.addEventListener('click', () => {
  showConnect();
  connectTimer = setInterval(showConnect, 4 * 60 * 1000);
  loadBackups();
  renderSchedules();
  paintDevices().catch(() => {});
  settingsDrawer.hidden = false;
  closeSettingsBtn.focus();
});
closeSettingsBtn.addEventListener('click', hideSettings);
settingsDrawer.addEventListener('click', (e) => {
  if (e.target === settingsDrawer) hideSettings();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  hideSettings();
  closeActions();
  if (ui.marked.size) {
    ui.marked.clear();
    syncSelected();
    draw();
  }
});

const statLabels = { cpu: 'CPU', ram: 'RAM', disk: 'Disco', fps: 'FPS (precisa do RivaTuner)', claude5h: 'Claude 5h', claudeWeek: 'Claude semanal' };
const statInputs = new Map();
const claudeLabels = [];
for (const key of STAT_KEYS) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = state.visibleStats.has(key);
  label.appendChild(input);
  label.append(document.createTextNode(t(statLabels[key])));
  statToggles.appendChild(label);
  statInputs.set(key, input);
  if (key === 'claude5h' || key === 'claudeWeek') {
    label.hidden = true;
    claudeLabels.push(label);
  }
  input.addEventListener('change', () => {
    if (input.checked) state.visibleStats.add(key);
    else state.visibleStats.delete(key);
    saveStats().catch((e) => showToast(t('Erro salvando: {erro}', { erro: e.message }), false));
  });
}

api('/stats').then((stats) => {
  for (const label of claudeLabels) label.hidden = !stats.claude;
}).catch(() => {});

const statsLocal = document.getElementById('pe-stats-local');
statsLocal.checked = statsLocalOnly();
statsLocal.addEventListener('change', async () => {
  setStatsLocalOnly(statsLocal.checked);
  if (statsLocal.checked) return;
  await loadProfilePrefs();
});

const ACCENT_SWATCHES = { '#ff8a1e': 'Laranja', '#22d3ee': 'Ciano', '#4ade80': 'Verde', '#f472b6': 'Rosa', '#a78bfa': 'Violeta', '#facc15': 'Amarelo' };
const accentInput = document.getElementById('accent-input');
const accentSwatches = document.getElementById('accent-swatches');
for (const [hex, name] of Object.entries(ACCENT_SWATCHES)) {
  const swatch = document.createElement('button');
  swatch.type = 'button';
  swatch.className = 'pe-accent-swatch';
  swatch.style.setProperty('--swatch', hex);
  swatch.setAttribute('aria-label', t(name));
  swatch.onclick = () => chooseAccent(hex);
  accentSwatches.appendChild(swatch);
}
function paintAccent() {
  accentInput.value = shownAccent();
  const chosen = storedAccent();
  [...accentSwatches.children].forEach((swatch, i) => swatch.setAttribute('aria-pressed', String(Object.keys(ACCENT_SWATCHES)[i] === chosen)));
}
function chooseAccent(hex) {
  saveAccent(hex).then(paintAccent).catch((e) => showToast(t('Erro salvando: {erro}', { erro: e.message }), false));
}
accentInput.addEventListener('input', () => setStoredAccent(accentInput.value));
accentInput.addEventListener('change', () => chooseAccent(accentInput.value));
document.getElementById('accent-theme').addEventListener('click', () => chooseAccent(null));
document.getElementById('theme-select').addEventListener('change', paintAccent);
document.addEventListener('prefs:loaded', paintAccent);
paintAccent();

const photoInput = document.getElementById('photo-input');
const photoRemove = document.getElementById('photo-remove');
const photoDimRow = document.getElementById('photo-dim-row');
const photoDim = document.getElementById('photo-dim');
const photoDimValue = document.getElementById('photo-dim-value');
const photoNote = document.getElementById('photo-note');
async function paintPhoto() {
  const has = !!(await photoStore.load().catch(() => null));
  photoRemove.hidden = !has;
  photoDimRow.hidden = !has;
  photoDim.value = String(dimStored());
  photoDimValue.textContent = photoDim.value;
  photoNote.hidden = photoAllowed(document.getElementById('theme-select').value);
}
document.getElementById('photo-pick').addEventListener('click', () => photoInput.click());
const photoPicker = createPhotoPicker({
  encode: encodePhoto,
  save: (blob) => photoStore.save(blob),
  onEncodeError: () => showToast(t('Não foi possível abrir essa foto. Tente outra imagem.'), false),
  onSaveError: (e) => {
    const msg = e?.name === 'QuotaExceededError'
      ? t('Sem espaço neste aparelho para guardar a foto.')
      : t('Este navegador não guarda a foto agora (janela privada?). O resto do deck continua funcionando.');
    showToast(msg, false);
  },
  onSaved: paintPhoto,
});
photoInput.addEventListener('change', () => {
  const file = photoInput.files[0];
  photoInput.value = '';
  if (file) photoPicker.pick(file);
});
photoRemove.addEventListener('click', async () => {
  photoPicker.cancel();
  try {
    await photoStore.remove();
  } catch (e) {
    showToast(t('Erro salvando: {erro}', { erro: e.message }), false);
    return;
  }
  clearDimStored();
  paintPhoto();
});
photoDim.addEventListener('input', () => {
  setDimStored(photoDim.value);
  photoDimValue.textContent = photoDim.value;
});
document.getElementById('theme-select').addEventListener('change', paintPhoto);
paintPhoto();

const editLock = document.getElementById('pe-edit-lock');
editLock.checked = readEditLock(localStorage);
editLock.addEventListener('change', () => {
  writeEditLock(localStorage, editLock.checked);
  paintKitsButton();
});

const restDelay = document.getElementById('pe-rest-delay');
restDelay.value = String(restMinutesOf(localStorage));
restDelay.addEventListener('change', () => writeRestMinutes(localStorage, Number(restDelay.value)));

const langSelect = document.getElementById('pe-lang');
langSelect.value = localStorage.getItem('rigdeck.lang') ?? 'auto';
langSelect.addEventListener('change', async () => {
  const previous = localStorage.getItem('rigdeck.lang') ?? 'auto';
  await queue.flush();
  if (queue.unsaved().size) {
    langSelect.value = previous;
    return showToast(t('Não salvo'), false);
  }
  localStorage.setItem('rigdeck.lang', langSelect.value);
  location.reload();
});

document.addEventListener('prefs:loaded', () => {
  for (const [key, input] of statInputs) input.checked = state.visibleStats.has(key);
});
loadProfilePrefs();

importInput.addEventListener('change', async () => {
  const file = importInput.files && importInput.files[0];
  if (!file) return;
  const text = await file.text();
  importInput.value = '';
  try {
    const data = JSON.parse(text);
    if (isAllBundle(data)) {
      showToast(t('Esse arquivo é do Levar tudo. Use Importar tudo nas configurações.'), false);
      return;
    }
    if (isBundle(data)) {
      await importBundle(data);
      return;
    }
    await queue.flush();
    queue.clear();
    await api('/import', { method: 'POST', body: text });
    showToast(t('Backup importado.'));
    await reload();
  } catch (e) {
    showToast(t('Erro importando: {erro}', { erro: e.message }), false);
  }
});

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function importEverything(text, data) {
  const { profiles, buttons, sounds, risky } = allCounts(data);
  const risk = risky ? ' ' + t('Só importe arquivos de quem você confia: os botões abrem programas e rodam comandos no PC.') : '';
  const summary = t('Este arquivo tem {perfis}, {botoes}, {sons}.', { perfis: plural(profiles, t('perfil'), t('perfis')), botoes: plural(buttons, t('botão'), t('botões')), sons: plural(sounds, t('som'), t('sons')) });
  const ok = await confirmDialog(`${summary} ${t('Isso troca todos os perfis deste PC. Uma cópia do que está aqui fica guardada.')}${risk}`, {
    okLabel: t('Trocar tudo'),
    danger: true,
  });
  if (!ok) return;
  await queue.flush();
  queue.clear();
  const result = await api('/import/all', { method: 'POST', body: text });
  await reload();
  renderSchedules();
  loadBackups();
  paintPause((await api('/schedule/pause')).paused);
  const paused = result.scheduled ? ' ' + t('Horários pausados: {total}. Desmarque "Pausar todos os horários" para eles voltarem a rodar.', { total: plural(result.scheduled, t('botão tem horário'), t('botões têm horário')) }) : '';
  const missing = result.missingSounds ? ' ' + t('{total} neste PC.', { total: plural(result.missingSounds, t('som não existe'), t('sons não existem')) }) : '';
  showToast(t('Tudo importado: {perfis}, {botoes}.{pausa}{faltando}', { perfis: plural(result.profiles, t('perfil'), t('perfis')), botoes: plural(result.buttons, t('botão'), t('botões')), pausa: paused, faltando: missing }));
}

importAllInput.addEventListener('change', async () => {
  const file = importAllInput.files && importAllInput.files[0];
  if (!file) return;
  const text = await file.text();
  importAllInput.value = '';
  try {
    const data = JSON.parse(text);
    if (!isAllBundle(data)) {
      const perProfile = isBundle(data) || Array.isArray(data);
      showToast(perProfile ? t('Esse arquivo é de botões de um perfil. Use Importar, e não Importar tudo.') : t('Esse arquivo não é do Levar tudo.'), false);
      return;
    }
    await importEverything(text, data);
  } catch (e) {
    showToast(t('Erro importando: {erro}', { erro: e.message }), false);
  }
});

refreshProgramsBtn.addEventListener('click', async () => {
  await api('/programs/refresh', { method: 'POST' });
  state.programs = await api('/programs');
  showToast(t('Programas atualizados.'));
});

document.addEventListener('keydown', (e) => {
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.ctrlKey && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    ui.marked = new Set(siblingIds());
    syncSelected();
    draw();
    return;
  }
  if (e.key !== 'Delete') return;
  if (!ui.selectedId && ui.marked.size < 2) return;
  remove();
});
