import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { widgetSaver } from './widget-save.js';
import { MAX_ITEMS, addTask, removeTask, removeTasks, setDone, todoFace } from './todo-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
let liveSync = null;
const saver = widgetSaver('tarefas', (preset) => {
  refreshWidgetTiles();
  liveSync?.(preset);
});
const itemsOf = (preset) => saver.optionsOf(preset).items ?? [];

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [valueNode, subNode] = face.children;
  const { value, sub } = todoFace(itemsOf(preset));
  setText(valueNode, value);
  setText(subNode, sub);
}

function openTodoPanel(host, preset) {
  host.classList.add('widget-col');
  const itemsNow = () => itemsOf(preset);
  const commit = (change) => saver.save(preset, (options) => ({ ...options, items: change(options.items ?? []) }));

  const form = el('form', 'todo-form');
  const field = el('label', 'widget-field', `${t('Tarefa')} `);
  const input = el('input', 'picker-search');
  input.placeholder = t('Ex: Pagar conta');
  input.setAttribute('aria-label', t('Nova tarefa'));
  field.append(input);
  const add = el('button', 'btn-solid', t('ADICIONAR'));
  add.type = 'submit';
  form.append(field, add);

  const empty = el('div', 'widget-sub', t('Nenhuma tarefa ainda.'));
  const list = el('ul', 'todo-list');
  const clear = el('button', 'btn-ghost', t('LIMPAR FEITAS'));
  clear.type = 'button';

  const render = () => {
    const items = itemsNow();
    const focused = [...list.querySelectorAll('input, button')].indexOf(document.activeElement);
    list.replaceChildren(
      ...items.map((task) => {
        const li = el('li', 'todo-item');
        const box = el('input');
        box.type = 'checkbox';
        box.checked = task.done;
        box.setAttribute('aria-label', task.text);
        box.onchange = () => {
          const done = box.checked;
          commit((latest) => setDone(latest, task.id, done));
        };
        const text = el('span', task.done ? 'todo-text done' : 'todo-text', task.text);
        const remove = el('button', 'icon-btn', '✕');
        remove.type = 'button';
        remove.setAttribute('aria-label', t('Remover {nome}', { nome: task.text }));
        remove.onclick = () => commit((latest) => removeTask(latest, task.id));
        li.append(box, text, remove);
        return li;
      })
    );
    if (focused >= 0) list.querySelectorAll('input, button')[focused]?.focus();
    empty.hidden = items.length > 0;
    clear.hidden = !items.some((task) => task.done);
  };

  form.onsubmit = (e) => {
    e.preventDefault();
    const items = itemsNow();
    const text = input.value;
    const id = newId();
    if (addTask(items, text, id) === items) {
      if (items.length >= MAX_ITEMS) showToast(t('Limite de {total} tarefas.', { total: MAX_ITEMS }), false);
      return;
    }
    input.value = '';
    input.focus();
    commit((latest) => addTask(latest, text, id));
  };
  clear.onclick = () => {
    const ids = itemsNow().filter((task) => task.done).map((task) => task.id);
    commit((latest) => removeTasks(latest, ids));
  };

  liveSync = (latest) => {
    if (latest.id === preset.id) render();
  };

  host.append(form, empty, list, clear);
  render();
  return () => {
    liveSync = null;
  };
}

registerWidget({
  type: 'todo',
  label: 'Tarefas',
  icon: '✅',
  category: 'Dia a dia',
  description: 'Lista curta de tarefas',
  renderTile: (face, _data, preset) => {
    paint(face, preset);
    liveSync?.(preset);
  },
  openPanel: openTodoPanel,
});
