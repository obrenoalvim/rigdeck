import { api } from '../api.js';
import { openModal } from '../picker.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { clockText, zoneName } from './clock-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

function askZone(current = '') {
  const modal = openModal(t('Data e hora'), t('Escolha o fuso horário.'));
  const input = el('input', 'picker-search');
  input.placeholder = t('Ex: Lisbon, Tokyo, New York');
  input.setAttribute('aria-label', t('Buscar fuso'));
  const list = el('div', 'zone-list');
  const zones = ['', ...(Intl.supportedValuesOf?.('timeZone') ?? ['America/Sao_Paulo', 'UTC'])];
  const paint = () => {
    const q = input.value.trim().toLowerCase().replace(/ /g, '_');
    list.replaceChildren(
      ...zones
        .filter((z) => !q || z.toLowerCase().includes(q))
        .map((z) => {
          const label = z ? `${zoneName(z)} (${z}) · ${clockText(new Date(), z).time}` : t('Hora local do aparelho');
          const row = el('button', 'picker-row' + (z === current ? ' active' : ''), label);
          row.type = 'button';
          row.onclick = () => modal.finish(z);
          return row;
        })
    );
  };
  input.oninput = paint;
  paint();
  modal.body.append(input, list);
  const cancel = el('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  modal.footer.append(cancel);
  input.focus();
  return modal.result;
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'), el('span', 'clock-zone'));
  const zone = preset.widget?.options?.zone ?? '';
  const long = face.closest('.widget-tile')?.dataset.shape === '2x2';
  const { time, date } = clockText(new Date(), zone, { long });
  const [value, sub, place] = face.children;
  setText(value, time);
  value.classList.toggle('widget-long', time.length > 5);
  setText(sub, date);
  setText(place, zoneName(zone));
}

function openClockPanel(host, preset) {
  host.classList.add('widget-col');
  const time = el('div', 'widget-big');
  const date = el('div', 'widget-sub');
  const place = el('div', 'widget-sub');
  const change = el('button', 'btn-ghost', t('TROCAR FUSO'));
  change.type = 'button';
  host.append(time, date, place, change);
  const tick = () => {
    const zone = preset.widget?.options?.zone ?? '';
    const text = clockText(new Date(), zone, { seconds: true, long: true });
    setText(time, text.time);
    setText(date, text.date);
    setText(place, zoneName(zone));
  };
  change.onclick = async () => {
    const zone = await askZone(preset.widget?.options?.zone);
    if (zone === null) return;
    try {
      const widget = { ...preset.widget, options: { ...preset.widget.options, zone } };
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      refreshWidgetTiles();
      tick();
    } catch (e) {
      showToast(t('Erro trocando fuso: {erro}', { erro: e.message }), false);
    }
  };
  tick();
  const timer = setInterval(tick, 500);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'clock',
  label: 'Data e hora',
  icon: '🕒',
  category: 'Tempo',
  description: 'Relógio em qualquer fuso',
  onAdd: async () => {
    const zone = await askZone();
    return zone === null ? null : { zone };
  },
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openClockPanel,
});
