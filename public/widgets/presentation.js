import { api, bodyText } from '../api.js';
import { confirmDialog } from '../confirm.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { readState, writeState } from './timers.js';
import { reset, start } from './time-core.js';
import { MINUTES_MAX, createConfirmTap, createKeyQueue, presentationAdjust, presentationMinutes, presentationTime } from './presentation-core.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';

const PANEL_MS = 250;
const ARM_MS = 3000;

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const stateOf = (id) => readState(id, reset());

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [value, sub] = face.children;
  const view = presentationTime(stateOf(preset.id), presentationMinutes(preset.widget?.options), Date.now());
  face.classList.toggle('presentation-warn', view.warn);
  face.classList.toggle('presentation-done', view.done);
  setText(value, view.value);
  setText(sub, view.sub);
}

function openPresentationPanel(host, preset) {
  host.classList.add('widget-col');
  const big = el('div', 'widget-big presentation-big');
  const sub = el('div', 'widget-sub');
  const back = el('button', 'btn-ghost presentation-btn presentation-back', t('Voltar'));
  const next = el('button', 'btn-solid presentation-btn presentation-next', t('Avançar'));
  const begin = el('button', 'btn-ghost presentation-btn', t('Começar (F5)'));
  const black = el('button', 'btn-ghost presentation-btn', t('Tela preta (B)'));
  const exit = el('button', 'btn-ghost presentation-btn presentation-exit', t('Sair (Esc)'));
  const zero = el('button', 'btn-ghost presentation-btn', t('ZERAR'));
  const minus = el('button', 'btn-ghost interval-step', '−');
  const plus = el('button', 'btn-ghost interval-step', '+');
  const minutesValue = el('span', 'interval-value');
  minus.setAttribute('aria-label', t('Diminuir tempo total'));
  plus.setAttribute('aria-label', t('Aumentar tempo total'));
  for (const button of [back, next, begin, black, exit, zero, minus, plus]) button.type = 'button';

  const nav = el('div', 'presentation-nav');
  nav.append(back, next);
  const keys = el('div', 'widget-actions presentation-keys');
  keys.append(begin, black, exit);
  const minutesRow = el('div', 'interval-row presentation-minutes');
  minutesRow.append(el('span', 'interval-label', t('Tempo total (min)')), minus, minutesValue, plus);
  const hint = el('div', 'widget-sub', t('0 conta só para cima'));
  host.append(big, sub, nav, keys, minutesRow, hint, zero);

  const send = createKeyQueue(
    async (key) => {
      const res = await api('/presentation/key', { method: 'POST', body: JSON.stringify({ key }) });
      if (!res.ok) throw new Error(bodyText(res));
    },
    (_key, error) => showToast(t('O PC não recebeu a tecla: {erro}', { erro: error.message }), false),
  );
  const press = (key) => {
    navigator.vibrate?.(15);
    send(key);
  };

  const startTimer = () => writeState(preset.id, start(stateOf(preset.id), Date.now()));
  const show = () => {
    const minutes = presentationMinutes(preset.widget?.options);
    const view = presentationTime(stateOf(preset.id), minutes, Date.now());
    big.classList.toggle('presentation-warn', view.warn);
    big.classList.toggle('presentation-done', view.done);
    setText(big, view.value);
    setText(sub, view.sub);
    setText(minutesValue, String(minutes));
    minus.disabled = minutes === 0;
    plus.disabled = minutes === MINUTES_MAX;
  };

  const setMinutes = async (minutes) => {
    const previous = preset.widget;
    preset.widget = { ...previous, options: { ...previous?.options, minutes } };
    show();
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget: preset.widget }) });
      refreshWidgetTiles();
    } catch (e) {
      preset.widget = previous;
      show();
      showToast(t('Erro salvando apresentação: {erro}', { erro: e.message }), false);
    }
  };

  const exitTap = createConfirmTap({
    ms: ARM_MS,
    onArm: () => {
      exit.classList.add('armed');
      setText(exit, t('Toque de novo para sair'));
    },
    onDisarm: () => {
      exit.classList.remove('armed');
      setText(exit, t('Sair (Esc)'));
    },
    onConfirm: () => press('ESC'),
  });

  back.onclick = () => press('LEFT');
  next.onclick = () => {
    startTimer();
    press('RIGHT');
  };
  begin.onclick = () => {
    startTimer();
    press('F5');
  };
  black.onclick = () => press('B');
  exit.onclick = exitTap.tap;
  minus.onclick = () => setMinutes(presentationAdjust(presentationMinutes(preset.widget?.options), -1));
  plus.onclick = () => setMinutes(presentationAdjust(presentationMinutes(preset.widget?.options), 1));
  zero.onclick = async () => {
    if (!(await confirmDialog(t('Zerar o tempo da apresentação?'), { okLabel: t('Zerar'), danger: true }))) return;
    writeState(preset.id, reset());
    show();
  };

  show();
  const timer = setInterval(() => {
    if (!document.hidden) show();
  }, PANEL_MS);
  return () => {
    clearInterval(timer);
    exitTap.disarm();
  };
}

registerWidget({
  type: 'presentation',
  label: 'Apresentação',
  icon: '📽️',
  category: 'Dia a dia',
  description: 'Controla os slides no PC: avançar, voltar e cronômetro',
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openPresentationPanel,
});
