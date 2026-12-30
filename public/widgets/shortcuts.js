import { api } from '../api.js';
import { registerWidget } from './registry.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { POLL_MS, createLatestGate, sameView } from './shortcuts-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

function paintTile(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value', '⌨️'), el('span', 'widget-sub'));
  const sub = face.children[1];
  if (sub.textContent !== preset.name) sub.textContent = preset.name;
}

function openShortcutsPanel(host) {
  host.classList.add('widget-col');
  const title = el('div', 'widget-sub shortcuts-title');
  const grid = el('div', 'shortcuts-grid');
  host.append(title, grid);

  let view = null;
  let failing = false;
  let closed = false;
  const gate = createLatestGate();

  const press = async (item) => {
    navigator.vibrate?.(15);
    try {
      await api('/shortcuts/key', { method: 'POST', body: JSON.stringify({ processName: view.processName ?? '', id: item.id }) });
    } catch (e) {
      showToast(t('O PC não recebeu o atalho: {erro}', { erro: e.message }), false);
      load();
    }
  };

  const render = () => {
    title.textContent = view.processName ?? t('Nenhum programa em foco');
    grid.replaceChildren(...view.items.map((item) => {
      const btn = el('button', 'btn-ghost shortcuts-btn', t(item.label));
      btn.type = 'button';
      btn.onclick = () => press(item);
      return btn;
    }));
  };

  async function load() {
    if (closed || document.hidden) return;
    const stamp = gate.issue();
    try {
      const next = await api('/shortcuts');
      failing = false;
      if (!gate.accept(stamp) || sameView(next, view)) return;
      view = next;
      render();
    } catch (e) {
      if (!failing) showToast(t('Erro lendo os atalhos: {erro}', { erro: e.message }), false);
      failing = true;
    }
  }

  load();
  const timer = setInterval(load, POLL_MS);
  return () => {
    closed = true;
    clearInterval(timer);
  };
}

registerWidget({
  type: 'shortcuts',
  label: 'Atalhos do programa',
  icon: '⌨️',
  category: 'Dia a dia',
  description: 'Teclas do programa que está em foco no PC',
  renderTile: (face, _data, preset) => paintTile(face, preset),
  openPanel: openShortcutsPanel,
});
