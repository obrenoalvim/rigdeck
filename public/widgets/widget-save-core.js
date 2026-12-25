import { t } from '../i18n.js';

export function createWidgetSaver({ local, read, write, changed, failed }) {
  const pending = new Map();
  let queue = Promise.resolve();

  const opsOf = (id) => {
    if (!pending.has(id)) pending.set(id, []);
    return pending.get(id);
  };
  const apply = (ops, options) => ops.reduce((result, op) => op(result), options ?? {});
  const optionsOf = (preset) => apply(opsOf(preset.id), local(preset).widget?.options);

  const flush = async (preset) => {
    const ops = opsOf(preset.id);
    if (!ops.length) return;
    let taken = ops.length;
    try {
      const fresh = await read(preset.id);
      if (!fresh) throw new Error(t('botão não encontrado, talvez tenha sido apagado em outro aparelho'));
      taken = ops.length;
      const widget = { ...fresh.widget, options: apply(ops, fresh.widget.options) };
      await write(preset.id, widget);
      ops.splice(0, taken);
      local(preset).widget = widget;
      changed(preset);
    } catch (e) {
      ops.splice(0, taken);
      changed(preset);
      failed(e);
    }
  };

  const save = (preset, op) => {
    opsOf(preset.id).push(op);
    changed(preset);
    queue = queue.then(() => flush(preset));
    return queue;
  };

  return { optionsOf, save };
}
