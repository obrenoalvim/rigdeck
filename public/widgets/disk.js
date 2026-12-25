import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { diskFace, formatBytes, isLow, pickDisk, usedPercent } from './disk-core.js';

const DISK_MS = 60000;

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

function barNode() {
  const bar = el('span', 'disk-bar');
  bar.append(el('span', 'disk-fill'));
  return bar;
}

function setBar(bar, percent) {
  bar.firstElementChild.style.width = `${percent}%`;
}

function paint(face, data, preset) {
  const view = diskFace(data?.disks ?? [], preset.widget?.options?.drive);
  if (!view) return;
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'), barNode());
  const [valueNode, subNode, bar] = face.children;
  setText(valueNode, view.value);
  setText(subNode, view.sub);
  setBar(bar, view.usedPercent);
  face.classList.toggle('disk-low', view.low);
}

function diskRow(disk, chosen, onPick) {
  const btn = el('button', chosen ? 'disk-row chosen' : 'disk-row');
  btn.type = 'button';
  btn.setAttribute('aria-pressed', String(chosen));
  btn.setAttribute('aria-label', t('Unidade {unidade}, {livre} livres de {total}', { unidade: disk.drive, livre: formatBytes(disk.freeBytes), total: formatBytes(disk.totalBytes) }));
  btn.classList.toggle('disk-low', isLow(disk));
  const head = el('span', 'disk-head', disk.drive);
  const sub = el('span', 'widget-sub', t('{livre} livres de {total}', { livre: formatBytes(disk.freeBytes), total: formatBytes(disk.totalBytes) }));
  const bar = barNode();
  setBar(bar, usedPercent(disk));
  btn.append(head, sub, bar);
  btn.onclick = () => onPick(disk.drive);
  return btn;
}

function openDiskPanel(host, preset) {
  host.classList.add('widget-col');
  let disks = [];
  const list = el('div', 'disk-list');
  const empty = el('div', 'widget-sub', t('Nenhuma unidade respondeu.'));
  host.append(list, empty);

  const paintList = () => {
    const shown = pickDisk(disks, preset.widget?.options?.drive)?.drive;
    list.replaceChildren(...disks.map((disk) => diskRow(disk, disk.drive === shown, choose)));
    empty.hidden = disks.length > 0;
  };

  const choose = async (drive) => {
    const previous = preset.widget;
    preset.widget = { ...previous, options: { ...previous.options, drive } };
    refreshWidgetTiles();
    paintList();
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget: preset.widget }) });
    } catch (e) {
      preset.widget = previous;
      refreshWidgetTiles();
      paintList();
      showToast(t('Erro salvando unidade: {erro}', { erro: e.message }), false);
    }
  };

  const load = async () => {
    try {
      disks = (await api('/widgets/disks')).disks;
      paintList();
    } catch (e) {
      showToast(t('Erro lendo discos: {erro}', { erro: e.message }), false);
    }
  };

  load();
  const timer = setInterval(load, DISK_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'disk',
  label: 'Disco',
  icon: '💾',
  category: 'Sistema',
  description: 'Espaço livre das unidades do PC',
  poll: { ms: DISK_MS, fetch: () => api('/widgets/disks') },
  renderTile: paint,
  openPanel: openDiskPanel,
});
