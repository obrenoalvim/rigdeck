import { api } from '../api.js';
import { openModal } from '../picker.js';
import { showToast } from '../toast.js';
import { dateLocale, t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { countdownText, daysUntil } from './countdown-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

function askDate(current = {}) {
  const modal = openModal(t('Contagem regressiva'), t('Escolha a data e, se quiser, um nome.'));
  const dateField = el('label', 'widget-field', `${t('Data')} `);
  const date = el('input', 'picker-search');
  date.type = 'date';
  date.value = current.date ?? '';
  dateField.append(date);
  const titleField = el('label', 'widget-field', `${t('Nome (opcional)')} `);
  const title = el('input', 'picker-search');
  title.maxLength = 40;
  title.placeholder = t('Ex: Viagem, Lançamento');
  title.value = current.title ?? '';
  titleField.append(title);
  const cancel = el('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  const save = el('button', 'btn-solid', t('SALVAR'));
  save.type = 'button';
  const sync = () => {
    save.disabled = daysUntil(date.value, new Date()) === null;
  };
  date.oninput = sync;
  sync();
  save.onclick = () => modal.finish({ date: date.value, title: title.value.trim() });
  modal.body.append(dateField, titleField);
  modal.footer.append(cancel, save);
  date.focus();
  return modal.result;
}

function longDate(date) {
  if (daysUntil(date, new Date()) === null) return '';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'), el('span', 'clock-zone'));
  const { date, title } = preset.widget?.options ?? {};
  const { value, sub } = countdownText(daysUntil(date, new Date()));
  const [valueNode, subNode, titleNode] = face.children;
  setText(valueNode, value);
  setText(subNode, sub);
  setText(titleNode, title ?? '');
}

function openCountdownPanel(host, preset) {
  host.classList.add('widget-col');
  const big = el('div', 'widget-big');
  const sub = el('div', 'widget-sub');
  const full = el('div', 'widget-sub');
  const name = el('div', 'widget-sub');
  const change = el('button', 'btn-ghost', t('TROCAR DATA'));
  change.type = 'button';
  host.append(big, sub, full, name, change);
  const tick = () => {
    const { date, title } = preset.widget?.options ?? {};
    const days = countdownText(daysUntil(date, new Date()));
    setText(big, days.value);
    setText(sub, days.sub);
    setText(full, longDate(date));
    setText(name, title ?? '');
  };
  change.onclick = async () => {
    const next = await askDate(preset.widget?.options);
    if (next === null) return;
    try {
      const widget = { ...preset.widget, options: { ...preset.widget.options, ...next } };
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget }) });
      preset.widget = widget;
      refreshWidgetTiles();
      tick();
    } catch (e) {
      showToast(t('Erro trocando data: {erro}', { erro: e.message }), false);
    }
  };
  tick();
  const timer = setInterval(tick, 60_000);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'countdown',
  label: 'Contagem regressiva',
  icon: '📅',
  category: 'Tempo',
  description: 'Quantos dias faltam para uma data',
  onAdd: () => askDate(),
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openCountdownPanel,
});
