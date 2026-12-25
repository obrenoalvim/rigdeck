import { api } from '../api.js';
import { openModal } from '../picker.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { CITIES, MAX_CITIES, cityName, normalizeZones, worldRows } from './worldclock-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

function rowNode(row) {
  const line = el('span', 'wc-row');
  const time = el('span', 'wc-time', row.time);
  if (row.day) time.append(el('span', 'wc-day', row.day));
  line.append(el('span', 'wc-name', row.name), time);
  return line;
}

function panelRow(row) {
  const line = el('div', 'wc-panel-row');
  line.append(
    el('span', 'wc-name', row.name),
    el('span', 'wc-time', row.time),
    el('span', 'widget-sub', `${row.date} · ${row.diff}`)
  );
  return line;
}

function paint(face, preset) {
  const tile = face.closest('.widget-tile');
  const rows = worldRows(preset.widget?.options, new Date(), tile?.dataset.shape ?? tile?.dataset.size);
  face.classList.add('wc-face');
  face.replaceChildren(...rows.map(rowNode));
}

function askCities(current) {
  const modal = openModal(t('Relógio mundial'), t('Escolha até {total} cidades.', { total: MAX_CITIES }));
  const boxes = [];
  const rows = CITIES.map((zone) => {
    const box = el('input');
    box.type = 'checkbox';
    box.value = zone;
    box.checked = current.includes(zone);
    box.onchange = () => {
      if (boxes.filter((b) => b.checked).length <= MAX_CITIES) return;
      box.checked = false;
      showToast(t('No máximo {total} cidades', { total: MAX_CITIES }), false);
    };
    boxes.push(box);
    const label = el('label', 'picker-row', cityName(zone));
    label.prepend(box);
    return label;
  });
  const save = el('button', 'btn-solid', t('SALVAR'));
  save.type = 'button';
  save.onclick = () => {
    const chosen = boxes.filter((box) => box.checked).map((box) => box.value);
    if (!chosen.length) {
      showToast(t('Escolha pelo menos uma cidade'), false);
      return;
    }
    modal.finish(chosen);
  };
  const cancel = el('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  const list = el('div', 'zone-list');
  list.append(...rows);
  modal.body.append(list);
  modal.footer.append(cancel, save);
  return modal.result;
}

function openWorldClockPanel(host, preset) {
  host.classList.add('widget-col');
  const list = el('div', 'wc-panel');
  const change = el('button', 'btn-ghost', t('TROCAR CIDADES'));
  change.type = 'button';
  host.append(list, change);
  const tick = () => list.replaceChildren(...worldRows(preset.widget?.options, new Date()).map(panelRow));
  change.onclick = async () => {
    const zones = await askCities(normalizeZones(preset.widget?.options?.zones));
    if (zones === null) return;
    try {
      const widget = { ...preset.widget, options: { ...preset.widget.options, zones } };
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      refreshWidgetTiles();
      tick();
    } catch (e) {
      showToast(t('Erro trocando cidades: {erro}', { erro: e.message }), false);
    }
  };
  tick();
  const timer = setInterval(tick, 500);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'worldclock',
  label: 'Relógio mundial',
  icon: '🌍',
  category: 'Tempo',
  description: 'Hora de até 4 cidades do mundo',
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openWorldClockPanel,
});
