import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { widgetSaver } from './widget-save.js';
import { MAX_COUNT, MAX_GOAL, addCups, countOn, dayKey, normalizeGoal, waterFace } from './water-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

let liveSync = null;
const saver = widgetSaver('água', (preset) => {
  refreshWidgetTiles();
  liveSync?.(preset);
});

function barNode() {
  const bar = el('span', 'water-bar');
  bar.append(el('span', 'water-fill'));
  return bar;
}

function setBar(bar, percent) {
  bar.firstElementChild.style.width = `${percent}%`;
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'), barNode());
  const [valueNode, subNode, bar] = face.children;
  const view = waterFace(saver.optionsOf(preset), dayKey(new Date()));
  setText(valueNode, view.value);
  setText(subNode, view.sub);
  setBar(bar, view.percent);
  face.classList.toggle('water-reached', view.reached);
}

function openWaterPanel(host, preset) {
  host.classList.add('widget-col');
  const big = el('div', 'widget-big');
  const sub = el('div', 'widget-sub');
  const bar = barNode();
  const minus = el('button', 'btn-ghost water-btn', '−');
  minus.type = 'button';
  minus.setAttribute('aria-label', t('Tirar um copo'));
  const plus = el('button', 'btn-solid water-btn', t('+ COPO'));
  plus.type = 'button';
  plus.setAttribute('aria-label', t('Somar um copo'));
  const row = el('div', 'water-actions');
  row.append(minus, plus);
  const goalField = el('label', 'widget-field', `${t('Meta')} `);
  const goal = el('input', 'picker-search');
  goal.type = 'number';
  goal.min = '1';
  goal.max = String(MAX_GOAL);
  goal.setAttribute('aria-label', t('Meta de copos'));
  goalField.append(goal);
  const reset = el('button', 'btn-ghost water-btn', t('ZERAR'));
  reset.type = 'button';
  reset.setAttribute('aria-label', t('Zerar contagem de hoje'));
  host.append(big, sub, bar, row, goalField, reset);

  const paintPanel = () => {
    const view = waterFace(saver.optionsOf(preset), dayKey(new Date()));
    setText(big, view.value);
    setText(sub, view.sub);
    setBar(bar, view.percent);
    minus.disabled = view.count <= 0;
    plus.disabled = view.count >= MAX_COUNT;
    if (document.activeElement !== goal) goal.value = String(view.goal);
  };

  const change = (op) => saver.save(preset, (options) => ({ ...options, ...op(options) }));

  const bump = (delta) => {
    const today = dayKey(new Date());
    const before = waterFace(saver.optionsOf(preset), today);
    change((options) => ({ count: addCups(countOn(options, today), delta), day: today }));
    if (before.count < before.goal && addCups(before.count, delta) >= before.goal) showToast(t('Meta de {total} copos batida!', { total: before.goal }));
  };

  minus.onclick = () => bump(-1);
  plus.onclick = () => bump(1);
  goal.onchange = () => {
    const next = normalizeGoal(goal.value);
    goal.value = String(next);
    change(() => ({ goal: next }));
  };
  reset.onclick = () => {
    const day = dayKey(new Date());
    change(() => ({ count: 0, day }));
  };

  liveSync = (latest) => {
    if (latest.id === preset.id) paintPanel();
  };
  paintPanel();
  const timer = setInterval(paintPanel, 60_000);
  return () => {
    clearInterval(timer);
    liveSync = null;
  };
}

registerWidget({
  type: 'water',
  label: 'Água',
  icon: '💧',
  category: 'Dia a dia',
  description: 'Copos de água do dia com meta',
  renderTile: (face, _data, preset) => {
    paint(face, preset);
    liveSync?.(preset);
  },
  tick: paint,
  openPanel: openWaterPanel,
});
