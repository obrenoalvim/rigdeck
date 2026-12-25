import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ITEMS, addTask, clearDone, removeTask, toggleTask, todoFace } from '../public/widgets/todo-core.js';

const base = [
  { id: 'a', text: 'Pagar conta', done: false },
  { id: 'b', text: 'Lavar louça', done: true },
];

const frozen = (items: unknown) => JSON.stringify(items);

test('addTask acrescenta item com texto aparado e não altera a lista', () => {
  const before = frozen(base);
  const next = addTask(base, '  Ligar pro banco  ', 'c');
  assert.deepEqual(next, [...base, { id: 'c', text: 'Ligar pro banco', done: false }]);
  assert.equal(frozen(base), before);
});

test('addTask corta o texto em 80 caracteres sem sobrar espaço nas pontas', () => {
  const text = 'a'.repeat(79) + ' b' + 'c'.repeat(10);
  const [item] = addTask([], text, 'x');
  assert.equal(item.text, 'a'.repeat(79));
  assert.equal(addTask([], 'a'.repeat(100), 'y')[0].text.length, 80);
});

test('addTask devolve a mesma lista para texto vazio', () => {
  assert.equal(addTask(base, '   ', 'c'), base);
  assert.equal(addTask(base, '', 'c'), base);
});

test('addTask devolve a mesma lista ao chegar no limite de 30 itens', () => {
  const full = Array.from({ length: MAX_ITEMS }, (_, i) => ({ id: String(i), text: 't', done: false }));
  assert.equal(addTask(full, 'nova', 'x'), full);
  const almost = full.slice(1);
  assert.equal(addTask(almost, 'nova', 'x').length, MAX_ITEMS);
});

test('toggleTask inverte só o item pedido e não altera a lista', () => {
  const before = frozen(base);
  assert.deepEqual(toggleTask(base, 'a')[0], { id: 'a', text: 'Pagar conta', done: true });
  assert.deepEqual(toggleTask(base, 'b')[1], { id: 'b', text: 'Lavar louça', done: false });
  assert.equal(frozen(base), before);
});

test('removeTask tira o item pedido e não altera a lista', () => {
  const before = frozen(base);
  assert.deepEqual(removeTask(base, 'a'), [base[1]]);
  assert.equal(frozen(base), before);
});

test('clearDone mantém só as pendentes e não altera a lista', () => {
  const before = frozen(base);
  assert.deepEqual(clearDone(base), [base[0]]);
  assert.equal(frozen(base), before);
});

test('todoFace mostra estado vazio, pendentes e tudo feito', () => {
  assert.deepEqual(todoFace([]), { value: '0', sub: 'sem tarefas' });
  assert.deepEqual(todoFace(base), { value: '1', sub: 'Pagar conta' });
  assert.deepEqual(todoFace([base[1]]), { value: '✓', sub: 'tudo feito' });
});
