import { api } from './api.js';
import { t } from './i18n.js';
import { showToast } from './toast.js';
import { refreshWidgetTiles } from './widgets/registry.js';
import { actionName, setSleepView } from './widgets/sleep-timer.js';
import { SLEEP_EXTRA_MIN } from './widgets/sleep-timer-core.js';

const MISSED_KEY = 'rigdeck.sleep.missed';
const CLOSE_AFTER_MS = 5000;

let warn = null;
let closing = null;
let missedSeen = null;

function build() {
  const root = document.createElement('dialog');
  root.className = 'sleep-warn';
  root.setAttribute('role', 'alertdialog');
  root.setAttribute('aria-labelledby', 'sleep-warn-msg');
  root.addEventListener('cancel', (e) => e.preventDefault());
  root.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') e.preventDefault();
  });
  const msg = document.createElement('p');
  msg.id = 'sleep-warn-msg';
  msg.className = 'sleep-warn-msg';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn-solid sleep-warn-cancel';
  cancel.textContent = t('Cancelar');
  const extra = document.createElement('button');
  extra.type = 'button';
  extra.className = 'btn-ghost sleep-warn-extra';
  extra.textContent = t('Mais {minutos} min', { minutos: SLEEP_EXTRA_MIN });
  cancel.onclick = () => request('/sleep-timer', { method: 'DELETE' });
  extra.onclick = () => request('/sleep-timer/add', { method: 'POST' });
  root.append(msg, cancel, extra);
  document.body.append(root);
  return { root, msg, cancel };
}

async function request(path, opts) {
  try {
    await api(path, opts);
  } catch (e) {
    warn.msg.textContent = t('Erro: {erro}', { erro: e.message });
  }
}

function showWarn(timer) {
  if (!warn) warn = build();
  warn.msg.textContent = t('{acao} em 1 minuto.', { acao: actionName(timer.action) });
  clearTimeout(closing);
  closing = setTimeout(() => warn.root.close(), timer.dueIn + CLOSE_AFTER_MS);
  if (warn.root.open) return;
  warn.root.showModal();
  warn.cancel.focus();
}

function newMissed(at) {
  const key = String(at);
  if (missedSeen === key) return false;
  missedSeen = key;
  try {
    if (localStorage.getItem(MISSED_KEY) === key) return false;
    localStorage.setItem(MISSED_KEY, key);
  } catch {
    return true;
  }
  return true;
}

export function onSleepEvent(msg) {
  if (msg.type === 'sleep-warn') {
    showWarn(msg.timer);
    return;
  }
  if (msg.timer?.warning) showWarn(msg.timer);
  else warn?.root.close();
  setSleepView(msg.timer);
  refreshWidgetTiles();
  if (msg.notice?.kind === 'missed' && newMissed(msg.notice.at)) showToast(t('Desligar depois foi descartado: o PC dormiu, o relógio mudou ou o servidor parou.'), false);
  if (msg.notice?.kind === 'ran' && !msg.notice.ok) showToast(t('O Windows recusou a ação: {erro}', { erro: msg.notice.error ?? '' }), false);
}
