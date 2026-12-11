import { api } from './api.js';
import { showToast } from './toast.js';

const modal = document.getElementById('apps');
const listEl = document.getElementById('apps-list');
const refreshBtn = document.getElementById('apps-refresh');
const requested = new Set();

function buildIcon(app) {
  const fallback = () => {
    const span = document.createElement('span');
    span.className = 'audio-row-icon fallback';
    span.textContent = '🪟';
    return span;
  };
  if (!app.exePath) return fallback();
  const img = document.createElement('img');
  img.className = 'audio-row-icon';
  img.alt = '';
  img.src = `/api/icon?path=${encodeURIComponent(app.exePath)}`;
  img.onerror = () => img.replaceWith(fallback());
  return img;
}

function buildButton(label, className, onClick) {
  const btn = document.createElement('button');
  btn.className = className;
  btn.textContent = label;
  btn.onclick = onClick;
  return btn;
}

async function withButtons(btns, task) {
  btns.forEach((b) => (b.disabled = true));
  try {
    await task();
  } finally {
    btns.forEach((b) => (b.disabled = false));
  }
}

async function closeApp(app, btns) {
  let ok = false;
  await withButtons(btns, async () => {
    try {
      await api(`/apps/${app.pid}/close`, { method: 'POST' });
      ok = true;
      showToast(`Pedi pra fechar ${app.displayName || app.processName}.`);
    } catch (e) {
      showToast(`Erro fechando ${app.displayName || app.processName}: ${e.message}`, false);
    }
  });
  setTimeout(() => {
    if (ok) requested.add(app.pid);
    loadList();
  }, 2500);
}

async function forceApp(app, btns) {
  await withButtons(btns, async () => {
    try {
      const res = await api(`/apps/${app.pid}/kill`, { method: 'POST' });
      if (res.ok) showToast(`${app.displayName || app.processName} encerrado.`);
      else showToast(res.error ?? 'Não foi possível encerrar.', false);
    } catch (e) {
      showToast(e.message, false);
    }
  });
  await loadList();
}

function buildRow(app) {
  const stuck = requested.has(app.pid);
  const row = document.createElement('div');
  row.className = stuck ? 'app-row stuck' : 'app-row';

  const info = document.createElement('div');
  info.className = 'app-info';
  const name = document.createElement('span');
  name.className = 'app-name';
  name.textContent = app.displayName || app.processName;
  const title = document.createElement('span');
  title.className = 'app-title';
  title.textContent = app.titles[0] ?? '';
  info.append(name, title);

  const actions = document.createElement('div');
  actions.className = 'app-actions';
  const btns = [];
  const closeBtn = buildButton('FECHAR', 'btn-ghost small', () => closeApp(app, btns));
  btns.push(closeBtn);
  actions.append(closeBtn);
  if (stuck) {
    const forceBtn = buildButton('FORÇAR', 'btn-ghost small danger', () => forceApp(app, btns));
    btns.push(forceBtn);
    actions.append(forceBtn);
  }

  row.append(buildIcon(app), info, actions);
  return row;
}

async function loadList() {
  let apps;
  try {
    apps = await api('/apps');
  } catch (e) {
    showToast(`Erro listando apps: ${e.message}`, false);
    return;
  }
  const listed = new Set(apps.map((a) => a.pid));
  for (const pid of requested) if (!listed.has(pid)) requested.delete(pid);
  if (!apps.length) {
    const hint = document.createElement('div');
    hint.className = 'audio-empty-hint';
    hint.textContent = 'Nenhum app com janela aberta.';
    listEl.replaceChildren(hint);
    return;
  }
  listEl.replaceChildren(...apps.map(buildRow));
}

function openApps() {
  modal.classList.add('open');
  loadList();
}

function closeApps() {
  modal.classList.remove('open');
}

document.getElementById('open-apps').onclick = openApps;
refreshBtn.onclick = () => withButtons([refreshBtn], loadList);
document.getElementById('apps-close').onclick = closeApps;
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeApps();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modal.classList.contains('open')) closeApps();
});
