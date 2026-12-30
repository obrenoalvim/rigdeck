import { api } from '../api.js';
import { showToast } from '../toast.js';
import { state } from '../state.js';
import { dateLocale, t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { alertUser } from './timers.js';
import { LOW_PERCENT, batteryFace, isLow, lowAlerts, noneText, tileRows } from './battery-core.js';

const BATTERY_MS = 60_000;

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

let latest = null;

const alertedKey = (presetId) => `rigdeck.battery.${presetId}`;
const alertedNow = new Map();

function readAlerted(presetId) {
  if (alertedNow.has(presetId)) return alertedNow.get(presetId);
  try {
    return JSON.parse(localStorage.getItem(alertedKey(presetId)) ?? '[]');
  } catch {
    return [];
  }
}

function saveAlerted(presetId, alerted) {
  alertedNow.set(presetId, alerted);
  try {
    localStorage.setItem(alertedKey(presetId), JSON.stringify(alerted));
  } catch {
    return;
  }
}

function alertLow() {
  if (state.presetsStale) return;
  const messages = [];
  for (const preset of state.presets) {
    if (preset.widget?.type !== 'battery' || !preset.widget.options?.warnLow) continue;
    const result = lowAlerts(latest.devices, readAlerted(preset.id));
    saveAlerted(preset.id, result.alerted);
    for (const device of result.fire) messages.push(t('Bateria baixa: {nome}, {percent}%', { nome: device.name, percent: device.percent }));
  }
  if (messages.length) alertUser(2, messages.join('\n'));
}

async function load() {
  latest = await api('/widgets/battery');
  alertLow();
  return latest;
}

function batteryRow(device) {
  const row = el('div', isLow(device) ? 'battery-row battery-row-low' : 'battery-row');
  const head = el('div', 'battery-head');
  head.append(el('span', 'battery-name', device.name), el('span', 'battery-value', `${device.percent}%`));
  const bar = el('span', 'battery-bar');
  bar.append(el('span', 'battery-fill'));
  bar.firstElementChild.style.width = `${device.percent}%`;
  row.append(head, bar);
  return row;
}

function paint(face, data, preset) {
  if (!data) {
    face.replaceChildren(el('span', 'widget-sub', t('Consultando…')));
    return;
  }
  const devices = data.devices;
  if (preset.size && preset.size !== '1x1') {
    face.classList.remove('battery-low');
    if (!devices.length) {
      face.replaceChildren(el('span', 'widget-sub', noneText()));
      return;
    }
    const { shown, more } = tileRows(devices, preset.size);
    const list = el('div', 'battery-list battery-tile');
    list.append(...shown.map(batteryRow));
    if (more) list.append(el('span', 'battery-more', t('+ {total} aparelhos', { total: more })));
    face.replaceChildren(list);
    return;
  }
  const view = batteryFace(devices);
  face.replaceChildren(el('span', devices.length ? 'widget-value' : 'widget-value widget-long', view.value), el('span', 'widget-sub', view.sub));
  face.classList.toggle('battery-low', view.low);
}

function openBatteryPanel(host, preset) {
  host.classList.add('widget-col');
  const list = el('div', 'battery-list');
  const time = el('div', 'widget-sub');
  const warn = el('button', 'btn-ghost battery-warn');
  warn.type = 'button';
  host.append(list, time, warn);

  const paintPanel = () => {
    const devices = latest?.devices ?? [];
    list.replaceChildren(...(devices.length ? devices.map(batteryRow) : [el('div', 'widget-sub', noneText())]));
    time.textContent = latest
      ? t('Lido às {hora}', { hora: new Date(latest.at).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) })
      : t('Consultando…');
    const on = !!preset.widget?.options?.warnLow;
    warn.textContent = t('Avisar em {percent}%: {estado}', { percent: LOW_PERCENT, estado: on ? t('ligado') : t('desligado') });
    warn.setAttribute('aria-pressed', String(on));
  };

  warn.onclick = async () => {
    const previous = preset.widget;
    const widget = { ...previous, options: { ...previous.options, warnLow: !previous.options?.warnLow } };
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      refreshWidgetTiles();
    } catch (e) {
      showToast(t('Erro salvando aviso: {erro}', { erro: e.message }), false);
    }
    paintPanel();
  };

  const refresh = () => {
    if (document.hidden) return;
    return load().then(paintPanel, (e) => showToast(t('Erro lendo baterias: {erro}', { erro: e.message }), false));
  };
  refresh();
  paintPanel();
  const timer = setInterval(refresh, BATTERY_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'battery',
  label: 'Baterias',
  icon: '🔋',
  category: 'Sistema',
  description: 'Bateria do notebook e de aparelhos Bluetooth',
  poll: { ms: BATTERY_MS, fetch: load },
  renderTile: paint,
  openPanel: openBatteryPanel,
});
