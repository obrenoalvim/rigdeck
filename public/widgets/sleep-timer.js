import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { formatClock } from './time-core.js';
import { SLEEP_ACTIONS, SLEEP_EXTRA_MIN, SLEEP_MAX, SLEEP_MIN, SLEEP_PRESETS, sleepLeft, sleepMinutesLeft, sleepMinutesOf } from './sleep-timer-core.js';

const PANEL_MS = 250;
const POLL_MS = 5000;

let view = null;
let received = 0;

export function setSleepView(next) {
  view = next;
  received = Date.now();
}

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};
const button = (text, className, onclick) => {
  const node = el('button', className, text);
  node.type = 'button';
  node.onclick = onclick;
  return node;
};

export const actionName = (action) => ({ shutdown: t('Desligar'), sleep: t('Suspender'), lock: t('Bloquear') })[action];
const describe = (timer) => t('{acao} em {minutos} min', { acao: actionName(timer.action), minutos: sleepMinutesLeft(timer.dueIn) });

function paint(face) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [value, sub] = face.children;
  setText(value, view ? formatClock(sleepLeft(view, received, Date.now())) : '--');
  setText(sub, view ? actionName(view.action) : t('Toque para marcar'));
}

function openSleepTimerPanel(host) {
  host.classList.add('widget-col');
  let action = SLEEP_ACTIONS[0];
  const big = el('div', 'widget-big sleep-big');
  const sub = el('div', 'widget-sub');

  const choices = el('div', 'sleep-choices');
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', t('O que fazer'));
  const choiceButtons = SLEEP_ACTIONS.map((name) =>
    button(actionName(name), 'btn-ghost sleep-choice', () => {
      action = name;
      show();
    })
  );
  choices.append(...choiceButtons);

  const presets = el('div', 'sleep-presets');
  presets.setAttribute('role', 'group');
  presets.setAttribute('aria-label', t('Tempos prontos'));
  presets.append(...SLEEP_PRESETS.map((minutes) => button(t('{minutos} min', { minutos: minutes }), 'btn-ghost sleep-preset', () => mark(minutes))));

  const field = el('input', 'sleep-field');
  field.type = 'number';
  field.min = String(SLEEP_MIN);
  field.max = String(SLEEP_MAX);
  field.inputMode = 'numeric';
  field.placeholder = t('Minutos');
  field.setAttribute('aria-label', t('Minutos, de 1 a 720'));
  const custom = el('div', 'interval-row sleep-custom');
  custom.append(
    field,
    button(t('Marcar'), 'btn-solid', () => {
      const minutes = sleepMinutesOf(field.value);
      if (minutes === null) showToast(t('Escolha de 1 a 720 minutos.'), false);
      else mark(minutes);
    })
  );

  const extra = button(t('Mais {minutos} min', { minutos: SLEEP_EXTRA_MIN }), 'btn-ghost', extendTimer);
  const cancel = button(t('Cancelar'), 'btn-ghost', cancelTimer);
  const row = el('div', 'widget-actions');
  row.append(extra, cancel);
  host.append(big, sub, choices, presets, custom, row);

  const sync = (next) => {
    setSleepView(next);
    refreshWidgetTiles();
    show();
  };

  async function mark(minutes) {
    try {
      const res = await api('/sleep-timer', { method: 'PUT', body: JSON.stringify({ action, minutes }) });
      if (res.replaced) showToast(t('Troquei {antes} por {depois}.', { antes: describe(res.replaced), depois: describe(res.timer) }));
      sync(res.timer);
    } catch (e) {
      showToast(t('Erro: {erro}', { erro: e.message }), false);
    }
  }

  async function extendTimer() {
    try {
      const res = await api('/sleep-timer/add', { method: 'POST' });
      sync(res.timer);
    } catch (e) {
      showToast(t('Erro: {erro}', { erro: e.message }), false);
    }
  }

  async function cancelTimer() {
    try {
      await api('/sleep-timer', { method: 'DELETE' });
      sync(null);
    } catch (e) {
      showToast(t('Erro: {erro}', { erro: e.message }), false);
    }
  }

  function show() {
    setText(big, view ? formatClock(sleepLeft(view, received, Date.now())) : t('Nada marcado'));
    setText(sub, view ? t('{acao} quando chegar a zero', { acao: actionName(view.action) }) : t('Escolha o que fazer e quando'));
    choiceButtons.forEach((node, i) => {
      const on = SLEEP_ACTIONS[i] === action;
      node.classList.toggle('active', on);
      node.setAttribute('aria-pressed', String(on));
    });
    extra.hidden = !view;
    cancel.hidden = !view;
  }

  show();
  api('/sleep-timer')
    .then((res) => {
      if (res.timer) action = res.timer.action;
      sync(res.timer);
    })
    .catch(() => {});
  const timer = setInterval(() => {
    if (!document.hidden) show();
  }, PANEL_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'sleep-timer',
  label: 'Desligar depois',
  icon: '⏻',
  category: 'Sistema',
  description: 'Desliga, suspende ou bloqueia o PC daqui a um tempo',
  poll: {
    ms: POLL_MS,
    fetch: async () => {
      setSleepView((await api('/sleep-timer')).timer);
      return view;
    },
  },
  renderTile: (face) => paint(face),
  tick: (face) => paint(face),
  openPanel: openSleepTimerPanel,
});
