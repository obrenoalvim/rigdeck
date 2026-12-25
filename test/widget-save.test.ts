import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWidgetSaver } from '../public/widgets/widget-save-core.js';
import { addTask, setDone } from '../public/widgets/todo-core.js';
import { setDay } from '../public/widgets/habits-core.js';

type Options = Record<string, any>;
type Preset = { id: string; widget: { type: string; options: Options } };

const copy = <T>(value: T): T => structuredClone(value);
const bump = (options: Options) => ({ ...options, count: options.count + 1 });

function server(options: Options) {
  const stored: Preset = { id: 'w', widget: { type: 'x', options } };
  let deleted = false;
  let writes = 0;
  const device = () => {
    let local = copy(stored);
    const errors: string[] = [];
    const saver = createWidgetSaver({
      local: () => local,
      read: async () => (deleted ? undefined : copy(stored)),
      write: async (_id: string, widget: Preset['widget']) => {
        writes += 1;
        stored.widget = copy(widget);
      },
      changed: () => {},
      failed: (e: Error) => errors.push(e.message),
    });
    return {
      errors,
      save: (op: (o: Options) => Options) => saver.save(local, op),
      view: () => saver.optionsOf(local),
      refresh: () => {
        local = copy(stored);
      },
    };
  };
  return {
    device,
    options: () => stored.widget.options,
    writes: () => writes,
    remove: () => {
      deleted = true;
    },
  };
}

test('duas marcações seguidas no mesmo aparelho ficam as duas', async () => {
  const pc = server({ count: 0 });
  const a = pc.device();
  a.save(bump);
  const done = a.save(bump);
  assert.equal(a.view().count, 2);
  await done;
  assert.equal(pc.options().count, 2);
  assert.equal(a.view().count, 2);
});

test('aparelho desatualizado reaplica só a própria operação', async () => {
  const pc = server({ items: [] });
  const a = pc.device();
  const b = pc.device();
  await b.save((o) => ({ ...o, items: addTask(o.items, 'Do tablet', 'b') }));
  await a.save((o) => ({ ...o, items: addTask(o.items, 'Do celular', 'a') }));
  assert.deepEqual(pc.options().items.map((t: { id: string }) => t.id), ['b', 'a']);
});

test('atualização de outro aparelho antes de salvar não apaga o toque pendente', async () => {
  const pc = server({ count: 0 });
  const a = pc.device();
  const b = pc.device();
  await b.save(bump);
  const done = a.save(bump);
  a.refresh();
  await done;
  assert.equal(pc.options().count, 2);
});

test('marcar em tela desatualizada não desfaz o que o outro marcou', async () => {
  const task = { id: 't', text: 'Lavar louça', done: false };
  const habit = { id: 'h', name: 'Ler', done: [] };
  const pc = server({ items: [task], habits: [habit] });
  const a = pc.device();
  const b = pc.device();
  for (const d of [b, a]) {
    await d.save((o) => ({ ...o, items: setDone(o.items, 't', true) }));
    await d.save((o) => ({ ...o, habits: setDay(o.habits, 'h', '2026-03-10', true, '2026-03-10') }));
  }
  assert.equal(pc.options().items[0].done, true);
  assert.deepEqual(pc.options().habits[0].done, ['2026-03-10']);
});

test('botão apagado não é recriado, o toque é desfeito e o erro explica', async () => {
  const pc = server({ count: 0 });
  const a = pc.device();
  pc.remove();
  await a.save(bump);
  assert.equal(pc.writes(), 0);
  assert.equal(a.view().count, 0);
  assert.match(a.errors[0], /apagado em outro aparelho/);
});
