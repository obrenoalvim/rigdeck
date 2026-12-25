import { api } from '../api.js';
import { showActionToast, showToast } from '../toast.js';
import { state } from '../state.js';
import { t } from '../i18n.js';
import { registerWidget, onDeckTick, refreshWidgetTiles } from './registry.js';
import { alertUser, ensureAudio } from './timers.js';
import { MAX_REMINDERS, MAX_TEXT, REPEATS, addReminder, alertKeyOf, isFull, normalizeReminders, remindersFace, repeatLabel, restoreReminder, storedOf, upcomingOf, whenText } from './reminders-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const remindersOf = (preset) => normalizeReminders(preset.widget?.options?.reminders);
const presetNow = (preset) => state.presets.find((p) => p.id === preset.id) ?? preset;
const lastKey = (presetId, reminderId) => `rigdeck.reminder.${presetId}.${reminderId}`;
const MINUTE_MS = 60_000;
let liveSync = null;
let saving = Promise.resolve();

function alertDue() {
  if (state.presetsStale) return;
  const now = new Date();
  const messages = [];
  for (const preset of state.presets) {
    if (preset.widget?.type !== 'reminders') continue;
    for (const reminder of remindersOf(preset)) {
      const storageKey = lastKey(preset.id, reminder.id);
      const key = alertKeyOf(reminder, now, localStorage.getItem(storageKey));
      if (!key) continue;
      localStorage.setItem(storageKey, key);
      messages.push(t('Lembrete das {hora}: {texto}', { hora: reminder.time, texto: reminder.text }));
    }
  }
  if (messages.length) alertUser(3, messages.join('\n'));
}
onDeckTick(alertDue);
document.addEventListener('click', ensureAudio, true);
document.addEventListener('keydown', ensureAudio, true);

function save(preset, change) {
  const current = presetNow(preset);
  const previous = current.widget;
  const now = new Date();
  const widget = { ...previous, options: { ...previous.options, reminders: storedOf(change(remindersOf(current), now), now) } };
  const repaint = () => {
    refreshWidgetTiles();
    liveSync?.(current);
  };
  current.widget = widget;
  repaint();
  saving = saving
    .then(async () => {
      const fresh = (await api('/presets')).find((p) => p.id === preset.id);
      if (!fresh) throw new Error(t('widget não encontrado'));
      const at = new Date();
      const reminders = storedOf(change(remindersOf(fresh), at), at);
      const next = { ...fresh.widget, options: { ...fresh.widget.options, reminders } };
      await api(`/presets/${current.id}`, { method: 'PUT', body: JSON.stringify({ widget: next }) });
      current.widget = next;
      repaint();
    })
    .catch((e) => {
      if (current.widget === widget) current.widget = previous;
      repaint();
      showToast(t('Erro salvando lembretes: {erro}', { erro: e.message }), false);
    });
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub reminder-sub'));
  const [valueNode, subNode] = face.children;
  const view = remindersFace(remindersOf(presetNow(preset)), new Date());
  setText(valueNode, view.value);
  valueNode.classList.toggle('widget-long', view.value.length > 8);
  setText(subNode, view.sub);
}

function openRemindersPanel(host, preset) {
  host.classList.add('widget-col');
  const remindersNow = () => remindersOf(presetNow(preset));

  const form = el('form', 'reminders-form');
  const textField = el('label', 'widget-field', `${t('Lembrete')} `);
  const input = el('input', 'picker-search');
  input.maxLength = MAX_TEXT;
  input.placeholder = t('Ex: Tirar o bolo do forno');
  textField.append(input);
  const timeField = el('label', 'widget-field', `${t('Horário')} `);
  const timeInput = el('input');
  timeInput.type = 'time';
  timeField.append(timeInput);
  const repeatField = el('label', 'widget-field', `${t('Repetir')} `);
  const repeat = el('select');
  for (const value of REPEATS) {
    const option = el('option', '', repeatLabel(value));
    option.value = value;
    repeat.append(option);
  }
  repeatField.append(repeat);
  const add = el('button', 'btn-solid', t('ADICIONAR'));
  add.type = 'submit';
  form.append(textField, timeField, repeatField, add);

  const empty = el('div', 'widget-sub', t('Nenhum lembrete ainda.'));
  const list = el('ul', 'reminders-list');

  const removeOne = (id) => {
    const reminders = remindersNow();
    const index = reminders.findIndex((reminder) => reminder.id === id);
    if (index < 0) return;
    const reminder = reminders[index];
    save(preset, (base) => base.filter((r) => r.id !== id));
    showActionToast(t('Lembrete apagado: {texto}', { texto: reminder.text }), t('Desfazer'), () => {
      save(preset, (base, now) => restoreReminder(base, reminder, index, now));
    });
  };

  const row = (reminder, now) => {
    const item = el('li', 'reminder-item');
    const body = el('div', 'reminder-body');
    const text = el('span', 'reminder-text', reminder.text);
    const when = el('span', 'widget-sub', `${whenText(reminder, now)} · ${repeatLabel(reminder.repeat)}`);
    body.append(text, when);
    const remove = el('button', 'icon-btn', '✕');
    remove.type = 'button';
    remove.setAttribute('aria-label', t('Apagar lembrete: {texto}', { texto: reminder.text }));
    remove.onclick = () => removeOne(reminder.id);
    item.append(body, remove);
    return item;
  };

  const render = () => {
    const now = new Date();
    const upcoming = upcomingOf(remindersNow(), now);
    empty.hidden = upcoming.length > 0;
    const focused = [...list.querySelectorAll('button')].indexOf(document.activeElement);
    list.replaceChildren(...upcoming.map((reminder) => row(reminder, now)));
    if (focused >= 0) list.querySelectorAll('button')[focused]?.focus();
  };

  form.onsubmit = (e) => {
    e.preventDefault();
    const reminders = remindersNow();
    const draft = { text: input.value, time: timeInput.value, repeat: repeat.value };
    const id = crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    const now = new Date();
    if (addReminder(reminders, draft, id, now) === reminders) {
      showToast(isFull(reminders, now) ? t('Limite de {total} lembretes.', { total: MAX_REMINDERS }) : t('Escreva o lembrete e escolha a hora.'), false);
      return;
    }
    input.value = '';
    input.focus();
    save(preset, (base, at) => addReminder(base, draft, id, at));
  };

  liveSync = (latest) => {
    if (latest.id === preset.id) render();
  };

  host.append(form, empty, list);
  render();
  const timer = setInterval(render, MINUTE_MS);
  return () => {
    clearInterval(timer);
    liveSync = null;
  };
}

registerWidget({
  type: 'reminders',
  label: 'Lembretes',
  icon: '⏰',
  category: 'Dia a dia',
  description: 'Avisa no horário marcado, em todos os aparelhos',
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
  openPanel: openRemindersPanel,
});
