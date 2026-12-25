import { api } from '../api.js';
import { confirmDialog } from '../confirm.js';
import { showToast } from '../toast.js';
import { state } from '../state.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { MAX_TEXT, noteFace, noteText } from './note-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const SAVE_DELAY_MS = 600;
let liveSync = null;

async function save(preset, text) {
  const current = state.presets.find((p) => p.id === preset.id) ?? preset;
  const widget = { ...current.widget, options: { ...current.widget.options, text } };
  await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
  current.widget = widget;
  refreshWidgetTiles();
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('p', 'note-face'));
  const node = face.firstElementChild;
  const text = noteText(preset.widget?.options);
  setText(node, noteFace(text));
  node.classList.toggle('empty', !text.trim());
}

function openNotePanel(host, preset) {
  host.classList.add('widget-col', 'note-col');
  let saved = noteText(preset.widget?.options);
  let timer = null;
  let queue = Promise.resolve();

  const area = el('textarea', 'note-input');
  area.maxLength = MAX_TEXT;
  area.value = saved;
  area.setAttribute('aria-label', t('Texto da nota'));
  const count = el('span', 'widget-sub');
  const paintCount = () => setText(count, `${area.value.length} / ${MAX_TEXT}`);
  paintCount();

  const persist = async () => {
    const text = area.value;
    if (text === saved) return;
    try {
      await save(preset, text);
      saved = text;
    } catch (e) {
      showToast(t('Erro salvando a nota: {erro}', { erro: e.message }), false);
    }
  };
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    queue = queue.then(persist);
    return queue;
  };

  area.oninput = () => {
    paintCount();
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY_MS);
  };

  const clear = el('button', 'btn-ghost', t('LIMPAR'));
  clear.type = 'button';
  clear.onclick = async () => {
    if (area.value && !(await confirmDialog(t('Apagar o texto da nota?'), { okLabel: t('Limpar'), danger: true }))) return;
    area.value = '';
    paintCount();
    flush();
  };

  liveSync = (latest) => {
    if (latest.id !== preset.id) return;
    const text = noteText(latest.widget?.options);
    if (text === saved || area.value !== saved || timer) return;
    const { selectionStart, selectionEnd } = area;
    const focused = document.activeElement === area;
    area.value = text;
    saved = text;
    paintCount();
    if (focused) area.setSelectionRange(Math.min(selectionStart, text.length), Math.min(selectionEnd, text.length));
  };

  const bar = el('div', 'note-bar');
  bar.append(count, clear);
  host.append(area, bar);
  return () => {
    liveSync = null;
    host.classList.remove('note-col');
    flush();
  };
}

registerWidget({
  type: 'note',
  label: 'Nota',
  icon: '📝',
  category: 'Dia a dia',
  description: 'Texto livre salvo no botão',
  renderTile: (face, _data, preset) => {
    paint(face, preset);
    liveSync?.(preset);
  },
  openPanel: openNotePanel,
});
