import { t } from '../i18n.js';

export const MAX_ITEMS = 30;
const MAX_TEXT = 80;

export function addTask(items, text, id) {
  const clean = String(text).trim().slice(0, MAX_TEXT).trim();
  if (!clean || items.length >= MAX_ITEMS || items.some((task) => task.id === id)) return items;
  return [...items, { id, text: clean, done: false }];
}

export function toggleTask(items, id) {
  return items.map((task) => (task.id === id ? { ...task, done: !task.done } : task));
}

export function setDone(items, id, done) {
  return items.map((task) => (task.id === id ? { ...task, done } : task));
}

export function removeTasks(items, ids) {
  return items.filter((task) => !ids.includes(task.id));
}

export function removeTask(items, id) {
  return items.filter((task) => task.id !== id);
}

export function clearDone(items) {
  return items.filter((task) => !task.done);
}

export function todoFace(items) {
  if (!items.length) return { value: '0', sub: t('sem tarefas') };
  const pending = items.filter((task) => !task.done);
  if (!pending.length) return { value: '✓', sub: t('tudo feito') };
  return { value: String(pending.length), sub: pending[0].text };
}
