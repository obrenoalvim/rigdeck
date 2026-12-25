import { api, bodyText } from './api.js';
import { t } from './i18n.js';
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
      showToast(t('Pedi pra fechar {nome}.', { nome: app.displayName || app.processName }));
    } catch (e) {
      showToast(t('Erro fechando {nome}: {erro}', { nome: app.displayName || app.processName, erro: e.message }), false);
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
      if (res.ok) showToast(t('{nome} encerrado.',{ nome: app.displayName || app.processName }));
      else showToast(res.error ? bodyText(res) : t('Não foi possível encerrar.'), false);
    } catch (e) {
      showToast(e.message, false);
    }
  });
  await loadList();
}

async function focusApp(app, hwnd, btns) {
  const name = app.displayName || app.processName;
  await withButtons(btns, async () => {
    try {
      const res = await api(`/apps/${app.pid}/focus`, { method: 'POST', body: JSON.stringify({ hwnd }) });
      if (res.ok) showToast(t('{nome} está na frente.', { nome: name }));
      else showToast(t('O Windows não deixou trazer a janela. Toque de novo.'), false);
    } catch (e) {
      showToast(e.message, false);
    }
  });
}

function buildWindowButton(label, onClick, btns) {
  const btn = document.createElement('button');
  btn.className = 'app-window';
  btn.textContent = label;
  btn.setAttribute('aria-label', t('Trazer {nome} para a frente', { nome: label }));
  btn.onclick = onClick;
  btns.push(btn);
  return btn;
}

function buildRow(app) {
  const stuck = requested.has(app.pid);
  const name = app.displayName || app.processName;
  const row = document.createElement('div');
  row.className = stuck ? 'app-row stuck' : 'app-row';

  const btns = [];
  const info = document.createElement('div');
  info.className = 'app-info';
  const nameEl = document.createElement('span');
  nameEl.className = 'app-name';
  nameEl.textContent = name;
  const title = document.createElement('span');
  title.className = 'app-title';
  title.textContent = app.titles[0] ?? '';
  info.append(nameEl, title);

  const focusBtn = document.createElement('button');
  focusBtn.className = 'app-focus';
  focusBtn.setAttribute('aria-label', t('Trazer {nome} para a frente', { nome: name }));
  focusBtn.onclick = () => focusApp(app, app.hwnds[0], btns);
  focusBtn.append(buildIcon(app), info);
  btns.push(focusBtn);

  const main = document.createElement('div');
  main.className = 'app-main';
  main.append(focusBtn);
  if (app.titles.length > 1) {
    const windows = document.createElement('div');
    windows.className = 'app-windows';
    app.titles.slice(1).forEach((windowTitle, i) => {
      const hwnd = app.hwnds[i + 1];
      windows.append(buildWindowButton(windowTitle, () => focusApp(app, hwnd, btns), btns));
    });
    main.append(windows);
  }

  const actions = document.createElement('div');
  actions.className = 'app-actions';
  const closeBtn = buildButton(t('FECHAR'), 'btn-ghost small', () => closeApp(app, btns));
  btns.push(closeBtn);
  actions.append(closeBtn);
  if (stuck) {
    const forceBtn = buildButton(t('FORÇAR'), 'btn-ghost small danger', () => forceApp(app, btns));
    btns.push(forceBtn);
    actions.append(forceBtn);
  }

  row.append(main, actions);
  return row;
}

async function loadList() {
  let apps;
  try {
    apps = await api('/apps');
  } catch (e) {
    showToast(t('Erro listando apps: {erro}', { erro: e.message }), false);
    return;
  }
  const listed = new Set(apps.map((a) => a.pid));
  for (const pid of requested) if (!listed.has(pid)) requested.delete(pid);
  if (!apps.length) {
    const hint = document.createElement('div');
    hint.className = 'audio-empty-hint';
    hint.textContent = t('Nenhum app com janela aberta.');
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
