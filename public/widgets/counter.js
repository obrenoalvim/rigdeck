import { confirmDialog } from '../confirm.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { widgetSaver } from './widget-save.js';
import { MAX_NAME, MAX_VALUE, MIN_VALUE, STEPS, addCount, counterFace, withChanges } from './counter-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

let liveSync = null;
const saver = widgetSaver('contador', (preset) => {
  refreshWidgetTiles();
  liveSync?.(preset);
});

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [valueNode, nameNode] = face.children;
  const view = counterFace(saver.optionsOf(preset));
  setText(valueNode, view.text);
  setText(nameNode, view.name);
}

function openCounterPanel(host, preset) {
  host.classList.add('widget-col');
  const big = el('div', 'widget-big');
  const minus = el('button', 'btn-ghost counter-btn', t('MENOS'));
  minus.type = 'button';
  minus.setAttribute('aria-label', t('Diminuir contador'));
  const plus = el('button', 'btn-solid counter-btn', t('MAIS'));
  plus.type = 'button';
  plus.setAttribute('aria-label', t('Aumentar contador'));
  const row = el('div', 'counter-actions');
  row.append(minus, plus);
  const stepField = el('label', 'widget-field', `${t('Passo')} `);
  const step = el('select', 'picker-search');
  for (const s of STEPS) step.append(Object.assign(document.createElement('option'), { value: String(s), textContent: String(s) }));
  stepField.append(step);
  const nameField = el('label', 'widget-field', `${t('Nome')} `);
  const name = el('input', 'picker-search counter-name');
  name.type = 'text';
  name.maxLength = MAX_NAME;
  nameField.append(name);
  const reset = el('button', 'btn-ghost counter-btn', t('ZERAR'));
  reset.type = 'button';
  reset.setAttribute('aria-label', t('Zerar contador'));
  host.append(big, row, stepField, nameField, reset);

  const paintPanel = () => {
    const view = counterFace(saver.optionsOf(preset));
    setText(big, view.text);
    minus.disabled = view.value <= MIN_VALUE;
    plus.disabled = view.value >= MAX_VALUE;
    step.value = String(view.step);
    if (document.activeElement !== name) name.value = view.name;
  };

  const change = (changes) => saver.save(preset, (options) => withChanges(options, changes));

  const bump = (direction) => {
    const { step: size } = counterFace(saver.optionsOf(preset));
    saver.save(preset, (options) => withChanges(options, { value: addCount(counterFace(options).value, size, direction) }));
  };

  minus.onclick = () => bump(-1);
  plus.onclick = () => bump(1);
  step.onchange = () => change({ step: Number(step.value) });
  name.onchange = () => change({ name: name.value });
  reset.onclick = async () => {
    if (!(await confirmDialog(t('Zerar o contador?'), { okLabel: t('Zerar'), danger: true }))) return;
    change({ value: 0 });
  };

  liveSync = (latest) => {
    if (latest.id === preset.id) paintPanel();
  };
  paintPanel();
  return () => {
    liveSync = null;
  };
}

registerWidget({
  type: 'counter',
  label: 'Contador',
  icon: '🔢',
  category: 'Dia a dia',
  description: 'Número que sobe a cada toque, com nome',
  renderTile: (face, _data, preset) => {
    paint(face, preset);
    liveSync?.(preset);
  },
  openPanel: openCounterPanel,
});
