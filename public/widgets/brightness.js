import { api } from '../api.js';
import { showToast } from '../toast.js';
import { createLatestSender } from '../volume-sender.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { brightnessFace, controllable } from './brightness-core.js';

const BRIGHTNESS_MS = 60000;
const SEND_MS = 200;
const PRESETS = [25, 50, 75, 100];

let latest = null;

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

function paint(face, data) {
  if (!data) return;
  const view = brightnessFace(data.monitors);
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  face.children[0].textContent = view.value;
  face.children[0].classList.toggle('widget-long', view.value.length > 8);
  face.children[1].textContent = view.sub;
}

function throttle(send, ms) {
  let timer = null;
  let last = 0;
  let latest = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    last = Date.now();
    send(latest);
  };
  return {
    input(value) {
      latest = value;
      if (!timer) timer = setTimeout(flush, Math.max(0, last + ms - Date.now()));
    },
    end(value) {
      latest = value;
      flush();
    },
    cancel() {
      clearTimeout(timer);
      timer = null;
    },
  };
}

function openBrightnessPanel(host, preset) {
  host.classList.add('widget-col');
  const empty = el('div', 'widget-sub', t('Nenhum monitor respondeu.'));
  empty.hidden = true;
  const list = el('div', 'brightness-list');
  const presets = el('div', 'brightness-presets');
  host.append(list, empty, presets);

  const known = new Map();
  const rows = new Map();

  const send = async (index, level) => {
    try {
      await api('/widgets/brightness', { method: 'POST', body: JSON.stringify({ index, level }) });
      known.set(index, level);
      const shown = latest?.monitors.find((m) => m.index === index);
      if (shown) shown.level = level;
      refreshWidgetTiles();
    } catch (e) {
      const row = rows.get(index);
      if (row.target === level) {
        row.slider.value = String(known.get(index));
        row.value.textContent = `${known.get(index)}%`;
      }
      throw e;
    }
  };
  const sender = createLatestSender(send, (e) => showToast(t('Erro mudando o brilho: {erro}', { erro: e.message }), false));

  const setLevel = (index, level) => {
    const row = rows.get(index);
    row.target = level;
    row.slider.value = String(level);
    row.value.textContent = `${level}%`;
    row.throttle.end(level);
  };

  const buildRow = (monitor) => {
    const row = el('div', 'brightness-row');
    const head = el('div', 'brightness-head');
    const value = el('span', 'brightness-value', monitor.level === null ? '' : `${monitor.level}%`);
    head.append(el('span', 'brightness-name', monitor.name), value);
    const slider = el('input', 'brightness-slider');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.value = String(monitor.level ?? 0);
    slider.disabled = monitor.level === null;
    slider.setAttribute('aria-label', t('Brilho de {nome}', { nome: monitor.name }));
    const handle = throttle((level) => sender.set(monitor.index, level), SEND_MS);
    const state = { slider, value, throttle: handle, target: monitor.level };
    slider.oninput = () => {
      state.target = Number(slider.value);
      value.textContent = `${slider.value}%`;
      handle.input(state.target);
    };
    slider.onchange = () => handle.end(state.target);
    row.append(head, slider);
    if (monitor.level === null) row.append(el('p', 'widget-sub', t('Este monitor não aceita mudar o brilho pelo PC.')), el('p', 'widget-sub', t('Procure DDC/CI no menu do monitor.')));
    rows.set(monitor.index, state);
    return row;
  };

  const paintPanel = (monitors) => {
    rows.clear();
    list.replaceChildren(...monitors.map(buildRow));
    empty.hidden = monitors.length > 0;
    const accepting = controllable(monitors);
    presets.replaceChildren(
      ...PRESETS.map((level) => {
        const btn = el('button', 'btn-ghost', `${level}%`);
        btn.type = 'button';
        btn.disabled = accepting.length === 0;
        btn.onclick = () => accepting.forEach((m) => setLevel(m.index, level));
        return btn;
      })
    );
  };

  api('/widgets/brightness')
    .then(({ monitors }) => {
      monitors.forEach((m) => known.set(m.index, m.level));
      paintPanel(monitors);
    })
    .catch((e) => showToast(t('Erro lendo o brilho: {erro}', { erro: e.message }), false));

  return () => {
    for (const row of rows.values()) row.throttle.cancel();
  };
}

registerWidget({
  type: 'brightness',
  label: 'Brilho',
  icon: '🔆',
  category: 'Sistema',
  description: 'Brilho dos monitores do PC, num toque',
  poll: { ms: BRIGHTNESS_MS, fetch: async () => (latest = await api('/widgets/brightness')) },
  renderTile: paint,
  openPanel: openBrightnessPanel,
});
