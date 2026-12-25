import { registerWidget } from './registry.js';
import { currentApp, hasNews, countText } from './notifications-core.js';
import { api } from '../api.js';
import { icon } from '../icon.js';
import { showToast } from '../toast.js';
import { dateLocale, t } from '../i18n.js';

const PANEL_MS = 500;

let apps = null;
let alerting = false;

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

function describe(app) {
  if (app.count === null) return t('Aviso novo');
  return app.count === 1 ? t('1 aviso') : t('{total} avisos', { total: app.count });
}

function whenText(at) {
  const date = new Date(at);
  const time = date.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit' })} ${time}`;
}

function messageRow(message) {
  const row = el('span', 'notif-message');
  row.append(el('span', 'notif-title', message.title));
  if (message.at !== null) row.append(el('span', 'widget-gallery-desc', whenText(message.at)));
  if (message.body) row.append(el('span', 'notif-body', message.body));
  return row;
}

function appIcon(app) {
  const wrap = el('span', 'notif-icon');
  const img = el('img', '');
  img.alt = '';
  img.src = `/api/widgets/notifications/icon?id=${encodeURIComponent(app.id)}`;
  img.onerror = () => img.replaceWith(el('span', 'notif-letter', app.name.charAt(0).toUpperCase()));
  wrap.append(img, el('span', 'notif-count' + (app.count === null ? ' unnumbered' : ''), countText(app.count)));
  return wrap;
}

function paint(face) {
  if (!apps) return;
  const app = currentApp(apps, Date.now());
  const key = app && JSON.stringify([app.id, app.count]);
  if (face.dataset.notif !== String(key)) {
    face.dataset.notif = String(key);
    if (app) {
      face.replaceChildren(appIcon(app), el('span', 'widget-sub notif-name', app.name));
    } else {
      const bell = el('span', 'notif-icon empty');
      bell.append(icon('bell'));
      face.replaceChildren(bell, el('span', 'widget-sub', t('Sem avisos')));
    }
  }
  face.closest('.widget-tile').classList.toggle('notif-alert', alerting);
}

async function openApp(app) {
  try {
    await api('/widgets/notifications/open', { method: 'POST', body: JSON.stringify({ id: app.id }) });
    showToast(t('Abrindo {nome}...', { nome: app.name }));
  } catch (e) {
    showToast(t('Erro abrindo {nome}: {erro}', { nome: app.name, erro: e.message }), false);
  }
}

async function dismissApp(app) {
  try {
    await api('/widgets/notifications/dismiss', { method: 'POST', body: JSON.stringify({ id: app.id }) });
    apps = apps.filter((a) => a.id !== app.id);
  } catch (e) {
    showToast(t('Erro fechando o aviso: {erro}', { erro: e.message }), false);
  }
}

function openNotificationsPanel(host) {
  alerting = false;
  const list = el('div', 'notif-list');
  host.append(list);
  let shown = null;
  const show = () => {
    const key = JSON.stringify(apps);
    if (key === shown) return;
    shown = key;
    if (!apps?.length) {
      list.replaceChildren(el('p', 'widget-sub', t('Nenhum aviso agora.')));
      return;
    }
    list.replaceChildren(
      ...apps.map((app) => {
        const row = el('button', 'picker-row notif-row');
        row.type = 'button';
        const text = el('span', 'widget-gallery-text');
        text.append(el('strong', '', app.name), el('span', 'widget-gallery-desc', describe(app)), ...app.messages.map(messageRow));
        row.append(appIcon(app), text);
        row.onclick = () => openApp(app);
        const close = el('button', 'notif-close');
        close.type = 'button';
        close.title = t('Fechar aviso');
        close.setAttribute('aria-label', t('Fechar aviso de {nome}', { nome: app.name }));
        close.append(icon('x'));
        close.onclick = async () => {
          close.disabled = true;
          await dismissApp(app);
          close.disabled = false;
          show();
        };
        const item = el('div', 'notif-item');
        item.append(row, close);
        return item;
      })
    );
  };
  show();
  const timer = setInterval(show, PANEL_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'notifications',
  label: 'Notificações',
  icon: '🔔',
  category: 'Sistema',
  description: 'Programas abertos com aviso novo',
  poll: {
    ms: 2000,
    fetch: async () => {
      const next = (await api('/widgets/notifications')).apps;
      if (!next.length) alerting = false;
      else if (apps && hasNews(apps, next)) alerting = true;
      apps = next;
      return next;
    },
  },
  renderTile: paint,
  tick: paint,
  openPanel: openNotificationsPanel,
});
