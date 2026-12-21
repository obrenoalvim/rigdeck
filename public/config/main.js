import { api } from '../api.js';
import { loadIcons } from '../icon.js';
import { pickPrograms, browseDisk } from '../picker.js';
import { showToast, showActionToast } from '../toast.js';
import { state, STAT_KEYS } from '../state.js';
import { ACTIONS } from './catalog.js';
import { shiftedOrder } from './order.js';
import { renderKeys, renderCrumbs } from './canvas.js';
import { renderActions } from './actions.js';
import { renderInspector } from './inspector.js';
import { useProfileTheme } from '../theme.js';
import { loadProfilePrefs, saveStats, statsLocalOnly, setStatsLocalOnly } from '../profile-prefs.js';

loadIcons();

const ui = { presets: [], folderId: null, selectedId: null, monitors: [], obsScenes: [] };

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
const refreshProgramsBtn = document.getElementById('pe-refresh-programs');

const ACTION_BY_ID = new Map();
for (const a of ACTIONS) ACTION_BY_ID.set(a.id, a);

let saveTimer = null;
const pendingPatches = new Map();
let clientIsLocal = null;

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

async function save(patch) {
  const p = selectedPreset();
  if (!p) return;
  Object.assign(p, patch);
  draw();
  const id = p.id;
  saveStatus.textContent = 'Salvando…';
  pendingPatches.set(id, { ...(pendingPatches.get(id) || {}), ...patch });
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    const batch = [...pendingPatches];
    pendingPatches.clear();
    try {
      for (const [pid, body] of batch) await api('/presets/' + pid, { method: 'PUT', body: JSON.stringify(body) });
      saveStatus.textContent = 'Salvo ✓';
    } catch (e) {
      saveStatus.textContent = '';
      showToast('Erro salvando: ' + e.message, false);
    }
  }, 400);
}

async function remove() {
  const p = selectedPreset();
  if (!p) return;
  const gone = [p];
  for (let i = 0; i < gone.length; i++) gone.push(...ui.presets.filter((x) => x.parentId === gone[i].id));
  for (const x of [...gone].reverse()) await api('/presets/' + x.id, { method: 'DELETE' });
  const ids = new Set(gone.map((x) => x.id));
  ui.presets = ui.presets.filter((x) => !ids.has(x.id));
  ui.selectedId = null;
  draw();
  const inside = gone.length > 1 ? ' (com ' + (gone.length - 1) + ' item(ns) dentro)' : '';
  showActionToast('"' + p.name + '" apagado' + inside + '.', 'Desfazer', async () => {
    for (const x of gone) await api('/presets', { method: 'POST', body: JSON.stringify(x) });
    await reload();
  });
}

async function addAction(action) {
  let drafts;
  if (action.needs === 'program') {
    const r = await pickPrograms({ multi: true, presets: ui.presets });
    if (!r || !r.length) return;
    drafts = r.map((p) => action.create(p));
  } else if (action.needs === 'folder') {
    const path = await chooseFolder();
    if (!path) return;
    drafts = [action.create(path)];
  } else {
    drafts = [action.create()];
  }
  for (const draft of drafts) {
    const created = await api('/presets', { method: 'POST', body: JSON.stringify({ ...draft, parentId: ui.folderId }) });
    if (!ui.presets.some((p) => p.id === created.id)) ui.presets.push(created);
    ui.selectedId = created.id;
  }
  closeActions();
  draw();
  const blank = [...inspector.querySelectorAll('.pe-step-head + .pe-row > input')].find((el) => !el.value || el.value === 'https://');
  if (blank) {
    blank.scrollIntoView({ block: 'center' });
    blank.focus();
  }
}

function siblingIds() {
  return ui.presets.filter((p) => (p.parentId || null) === ui.folderId).map((p) => p.id);
}

async function saveOrder(ids) {
  ui.presets = await api('/presets/reorder', { method: 'POST', body: JSON.stringify({ parentId: ui.folderId, ids }) });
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
  const next = shiftedOrder(siblingIds(), ui.selectedId, delta);
  if (next) await saveOrder(next);
}

async function reload() {
  ui.presets = await api('/presets');
  if (ui.selectedId && !ui.presets.find((p) => p.id === ui.selectedId)) ui.selectedId = null;
  if (inspector.contains(document.activeElement)) return;
  draw();
}

function openFolder(id) {
  ui.folderId = id;
  ui.selectedId = null;
  draw();
}

function draw() {
  const sel = selectedPreset();
  const ids = siblingIds();
  const ctx = {
    save,
    remove,
    openFolder,
    chooseFolder,
    shift: shiftKey,
    canShiftLeft: shiftedOrder(ids, ui.selectedId, -1) !== null,
    canShiftRight: shiftedOrder(ids, ui.selectedId, 1) !== null,
    monitors: ui.monitors,
    obsScenes: ui.obsScenes,
    pickProgram: async () => (await pickPrograms({ multi: false, presets: ui.presets }))?.[0] || null,
    linkTitle: (url) => api('/link-meta?url=' + encodeURIComponent(url)).then((r) => r.title, () => null)
  };
  renderCrumbs(crumbs, ui.presets, ui.folderId, openFolder);
  renderKeys(keys, {
    presets: ui.presets,
    folderId: ui.folderId,
    selectedId: ui.selectedId,
    onSelect: (id) => {
      ui.selectedId = id;
      draw();
      const top = inspector.getBoundingClientRect().top;
      if (top < 0 || top > innerHeight * 0.6) inspector.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    onOpenFolder: openFolder,
    onEmpty: openActions,
    onDropAction: (id) => addAction(ACTION_BY_ID.get(id)),
    onMove: moveKey
  });
  renderInspector(inspector, sel, ctx);
}

function openActions() {
  actionsPanel.classList.add('open');
  actionSearch.focus();
}

function closeActions() {
  actionsPanel.classList.remove('open');
}

function hideSettings() {
  settingsDrawer.hidden = true;
}

async function load() {
  ui.presets = await api('/presets');
  try { ui.monitors = await api('/monitors'); } catch (e) { ui.monitors = []; }
  try { ui.obsScenes = await api('/obs/scenes'); } catch (e) { ui.obsScenes = []; }
  const params = new URLSearchParams(location.search);
  const linked = ui.presets.find((p) => p.id === params.get('id'));
  if (linked) {
    ui.folderId = linked.parentId || null;
    ui.selectedId = linked.id;
  }
  const folder = ui.presets.find((p) => p.id === params.get('folder'));
  if (folder) ui.folderId = folder.id;
  history.replaceState(null, '', location.pathname);
  draw();
  if (params.get('add') === '1') openActions();
  api('/programs').then((list) => (state.programs = list)).catch(() => {});
}

load().catch((e) => showToast('Erro carregando: ' + e.message, false));

const profileLabel = document.getElementById('pe-profile');

async function showProfile() {
  try {
    const data = await api('/profiles');
    const active = data.profiles.find((p) => p.id === data.active);
    profileLabel.textContent = data.profiles.length > 1 && active ? `Perfil: ${active.name}` : '';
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
    if (msg.type === 'presets-changed' && !saveTimer) reload();
    if (msg.type === 'prefs-changed') loadProfilePrefs();
    if (msg.type === 'profile-changed') {
      loadProfilePrefs();
      ui.folderId = null;
      ui.selectedId = null;
      showProfile();
      reload();
    }
  } catch (err) {}
});

renderActions(actionList, actionSearch, addAction);
openActionsBtn.addEventListener('click', openActions);
actionsCloseBtn.addEventListener('click', closeActions);

const connectBox = document.getElementById('pe-connect');

async function showConnect() {
  try {
    const entries = await api('/connect');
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
    if (!entries.length) connectBox.textContent = 'Nenhuma rede encontrada.';
  } catch (e) {
    connectBox.textContent = 'Erro gerando o QR: ' + e.message;
  }
}

openSettingsBtn.addEventListener('click', () => {
  showConnect();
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
});

const statLabels = { cpu: 'CPU', ram: 'RAM', disk: 'Disco', fps: 'FPS (precisa do RivaTuner)', claude5h: 'Claude 5h', claudeWeek: 'Claude semanal' };
const statInputs = new Map();
for (const key of STAT_KEYS) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = state.visibleStats.has(key);
  label.appendChild(input);
  label.append(document.createTextNode(statLabels[key]));
  statToggles.appendChild(label);
  statInputs.set(key, input);
  input.addEventListener('change', () => {
    if (input.checked) state.visibleStats.add(key);
    else state.visibleStats.delete(key);
    saveStats().catch((e) => showToast('Erro salvando: ' + e.message, false));
  });
}

const statsLocal = document.getElementById('pe-stats-local');
statsLocal.checked = statsLocalOnly();
statsLocal.addEventListener('change', async () => {
  setStatsLocalOnly(statsLocal.checked);
  if (statsLocal.checked) return;
  await loadProfilePrefs();
});

document.addEventListener('prefs:loaded', () => {
  for (const [key, input] of statInputs) input.checked = state.visibleStats.has(key);
});
loadProfilePrefs();

importInput.addEventListener('change', async () => {
  const file = importInput.files && importInput.files[0];
  if (!file) return;
  const text = await file.text();
  try {
    JSON.parse(text);
    await api('/import', { method: 'POST', body: text });
    showToast('Backup importado.');
    await reload();
  } catch (e) {
    showToast('Erro importando: ' + e.message, false);
  }
});

refreshProgramsBtn.addEventListener('click', async () => {
  await api('/programs/refresh', { method: 'POST' });
  state.programs = await api('/programs');
  showToast('Programas atualizados.');
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Delete') return;
  const tag = document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (!ui.selectedId) return;
  remove();
});
