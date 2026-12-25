import { showActionToast, showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { dayKey } from './water-core.js';
import { widgetSaver } from './widget-save.js';
import { MAX_HABITS, MAX_NAME, addHabit, dayName, habitsFace, normalizeHabits, recentDays, removeHabit, restoreHabit, setDay, streak, streakText } from './habits-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const MINUTE_MS = 60_000;
let liveSync = null;
const saver = widgetSaver('hábitos', (preset) => {
  refreshWidgetTiles();
  liveSync?.(preset);
});
const habitsOf = (preset) => normalizeHabits(saver.optionsOf(preset).habits);

function save(preset, change) {
  saver.save(preset, (options) => ({ ...options, habits: change(normalizeHabits(options.habits)) }));
}

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [valueNode, subNode] = face.children;
  const view = habitsFace(habitsOf(preset), dayKey(new Date()));
  setText(valueNode, view.value);
  valueNode.classList.toggle('widget-long', view.value.length > 8);
  setText(subNode, view.sub);
  face.classList.toggle('habits-reached', view.reached);
}

function openHabitsPanel(host, preset) {
  host.classList.add('widget-col');
  const habitsNow = () => habitsOf(preset);
  let today = dayKey(new Date());

  const form = el('form', 'habits-form');
  const field = el('label', 'widget-field', `${t('Hábito')} `);
  const input = el('input', 'picker-search');
  input.maxLength = MAX_NAME;
  input.placeholder = t('Ex: Ler');
  input.setAttribute('aria-label', t('Novo hábito'));
  field.append(input);
  const add = el('button', 'btn-solid', t('ADICIONAR'));
  add.type = 'submit';
  form.append(field, add);

  const empty = el('div', 'widget-sub', t('Nenhum hábito ainda.'));
  const list = el('ul', 'habits-list');

  const removeOne = (id) => {
    const habits = habitsNow();
    const index = habits.findIndex((habit) => habit.id === id);
    if (index < 0) return;
    const habit = habits[index];
    save(preset, (latest) => removeHabit(latest, id));
    showActionToast(t('Hábito apagado: {nome}', { nome: habit.name }), t('Desfazer'), () => {
      const latest = habitsNow();
      if (restoreHabit(latest, habit, index) !== latest) save(preset, (base) => restoreHabit(base, habit, index));
      else if (latest.length >= MAX_HABITS) showToast(t('Limite de {total} hábitos.', { total: MAX_HABITS }), false);
    });
  };

  const row = (habit) => {
    const item = el('li', 'habit-item');
    const head = el('div', 'habit-head');
    const name = el('span', 'habit-name', habit.name);
    const count = el('span', 'widget-sub', streakText(streak(habit, today)));
    const remove = el('button', 'icon-btn', '✕');
    remove.type = 'button';
    remove.setAttribute('aria-label', t('Apagar {nome}', { nome: habit.name }));
    remove.onclick = () => removeOne(habit.id);
    head.append(name, count, remove);

    const days = el('div', 'habit-days');
    for (const day of recentDays(today)) {
      const { letter, label } = dayName(day);
      const done = habit.done.includes(day);
      const dot = el('button', done ? 'habit-day done' : 'habit-day', letter);
      dot.type = 'button';
      dot.setAttribute('aria-pressed', String(done));
      dot.setAttribute('aria-label', t('{habito}, {dia}, {estado}', { habito: habit.name, dia: label, estado: done ? t('feito') : t('não feito') }));
      dot.onclick = () => save(preset, (latest) => setDay(latest, habit.id, day, !done, dayKey(new Date())));
      days.append(dot);
    }
    item.append(head, days);
    return item;
  };

  const render = () => {
    const habits = habitsNow();
    today = dayKey(new Date());
    empty.hidden = habits.length > 0;
    const focused = [...list.querySelectorAll('button')].indexOf(document.activeElement);
    list.replaceChildren(...habits.map(row));
    if (focused >= 0) list.querySelectorAll('button')[focused]?.focus();
  };

  form.onsubmit = (e) => {
    e.preventDefault();
    const habits = habitsNow();
    const text = input.value;
    const id = crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    if (addHabit(habits, text, id) === habits) {
      if (habits.length >= MAX_HABITS) showToast(t('Limite de {total} hábitos.', { total: MAX_HABITS }), false);
      return;
    }
    input.value = '';
    input.focus();
    save(preset, (latest) => addHabit(latest, text, id));
  };

  liveSync = (latest) => {
    if (latest.id === preset.id) render();
  };

  host.append(form, empty, list);
  render();
  const timer = setInterval(() => {
    if (dayKey(new Date()) !== today) render();
  }, MINUTE_MS);
  return () => {
    clearInterval(timer);
    liveSync = null;
  };
}

registerWidget({
  type: 'habits',
  label: 'Hábitos',
  icon: '🔁',
  category: 'Dia a dia',
  description: 'Hábitos marcados por dia, com sequência',
  renderTile: (face, _data, preset) => {
    paint(face, preset);
    liveSync?.(preset);
  },
  tick: paint,
  openPanel: openHabitsPanel,
});
