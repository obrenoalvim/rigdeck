import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { MODES, SIDES, candidatesOf, canDraw, drawFace, modeLabel, modeText, normalizeOptions, remember, rollOf, secureUint32, withChanges } from './draw-core.js';

const SAVE_DELAY_MS = 400;
const SPIN_MS = 500;
const SPIN_STEP_MS = 60;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const history = new Map();
let saving = Promise.resolve();

function save(preset) {
  const body = JSON.stringify({ widget: preset.widget });
  saving = saving
    .then(() => api(`/presets/${preset.id}`, { method: 'PUT', body }))
    .catch((e) => showToast(t('Erro salvando sorteio: {erro}', { erro: e.message }), false));
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'draw-icon'), el('span', 'widget-value draw-value'), el('span', 'widget-sub draw-sub'));
  const [iconNode, valueNode, subNode] = face.children;
  const view = drawFace(normalizeOptions(preset.widget?.options), history.get(preset.id)?.[0]);
  setText(iconNode, view.icon);
  setText(valueNode, view.value);
  valueNode.classList.toggle('widget-long', view.value.length > 8);
  setText(subNode, view.sub);
}

function openDrawPanel(host, preset) {
  host.classList.add('widget-col');
  const result = el('div', 'widget-big draw-result');
  result.setAttribute('aria-live', 'polite');
  const reel = el('div', 'widget-big draw-result');
  reel.setAttribute('aria-hidden', 'true');
  reel.hidden = true;
  const roll = el('button', 'btn-solid draw-roll', t('SORTEAR'));
  roll.type = 'button';
  const modes = el('div', 'draw-modes');
  const modeButtons = MODES.map((mode) => {
    const btn = el('button', 'btn-ghost draw-mode', modeLabel(mode));
    btn.type = 'button';
    btn.dataset.mode = mode;
    btn.onclick = () => {
      if (spinning || mode === normalizeOptions(preset.widget?.options).mode) return;
      history.delete(preset.id);
      change({ mode });
    };
    return btn;
  });
  modes.append(...modeButtons);
  const sidesField = el('label', 'widget-field draw-field', `${t('Lados')} `);
  const sides = el('select', 'picker-search');
  for (const s of SIDES) sides.append(Object.assign(document.createElement('option'), { value: String(s), textContent: String(s) }));
  sides.onchange = () => change({ sides: Number(sides.value) });
  sidesField.append(sides);
  const itemsField = el('label', 'widget-field draw-field draw-items-field', `${t('Nomes, um por linha')} `);
  const items = el('textarea', 'draw-items');
  items.rows = 5;
  items.oninput = () => change({ items: items.value });
  items.onchange = () => paintPanel();
  itemsField.append(items);
  const hint = el('p', 'draw-hint', t('Coloque pelo menos 2 nomes'));
  const historyList = el('ol', 'draw-history');
  host.append(result, reel, roll, modes, sidesField, itemsField, hint, historyList);

  let saveTimer = null;
  let spinTimer = null;
  let spinning = false;

  const paintPanel = () => {
    const options = normalizeOptions(preset.widget?.options);
    const past = history.get(preset.id) ?? [];
    if (!spinning) setText(result, past[0] ?? modeText(options));
    for (const btn of modeButtons) {
      const on = btn.dataset.mode === options.mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    for (const node of [result, reel]) node.classList.toggle('draw-name', options.mode === 'list');
    sidesField.hidden = options.mode !== 'dice';
    itemsField.hidden = options.mode !== 'list';
    hint.hidden = canDraw(options);
    roll.disabled = spinning || !canDraw(options);
    if (document.activeElement !== sides) sides.value = String(options.sides);
    if (document.activeElement !== items) items.value = options.items.join('\n');
    historyList.hidden = past.length === 0;
    historyList.replaceChildren(...past.map((text) => el('li', '', text)));
  };

  function change(changes) {
    preset.widget = { ...preset.widget, options: withChanges(preset.widget?.options, changes) };
    refreshWidgetTiles();
    paintPanel();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      save(preset);
    }, SAVE_DELAY_MS);
  }

  roll.onclick = () => {
    const options = normalizeOptions(preset.widget?.options);
    if (spinning || !canDraw(options)) return;
    const outcome = rollOf(options, secureUint32);
    const pool = candidatesOf(options);
    const started = Date.now();
    let frame = 0;
    const end = () => {
      clearInterval(spinTimer);
      spinTimer = null;
      spinning = false;
      reel.hidden = true;
      result.classList.remove('sr-only');
      history.set(preset.id, remember(history.get(preset.id) ?? [], outcome));
      refreshWidgetTiles();
      paintPanel();
    };
    spinning = true;
    paintPanel();
    if (!reducedMotion.matches) {
      reel.textContent = result.textContent;
      reel.hidden = false;
      result.classList.add('sr-only');
    }
    result.textContent = '';
    spinTimer = setInterval(() => {
      if (reducedMotion.matches || Date.now() - started >= SPIN_MS) return end();
      setText(reel, pool[frame++ % pool.length]);
    }, SPIN_STEP_MS);
  };

  paintPanel();
  return () => {
    clearInterval(spinTimer);
    if (saveTimer) {
      clearTimeout(saveTimer);
      save(preset);
    }
  };
}

registerWidget({
  type: 'draw',
  label: 'Sorteio',
  icon: '🎲',
  category: 'Dia a dia',
  description: 'Cara ou coroa, dado ou sorteio de uma lista',
  renderTile: (face, _data, preset) => paint(face, preset),
  openPanel: openDrawPanel,
});
