import { registerWidget } from './registry.js';
import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';

let on = null;
let toggles = 0;
let pending = false;

function paint(face) {
  if (on === null) return;
  if (!face.firstElementChild) {
    for (const className of ['widget-value', 'widget-sub']) face.append(Object.assign(document.createElement('span'), { className }));
  }
  face.classList.add('widget-night');
  face.classList.toggle('on', on);
  face.children[0].textContent = on ? '🌙' : '☀️';
  face.children[1].textContent = on ? t('Filtro ligado') : t('Filtro desligado');
}

function paintAll() {
  document.querySelectorAll('.widget-tile[data-widget-type="night-light"] .widget-face').forEach(paint);
}

async function toggle() {
  if (on === null || pending) return;
  const previous = on;
  toggles++;
  pending = true;
  on = !previous;
  paintAll();
  try {
    on = (await api('/widgets/night-light', { method: 'POST', body: JSON.stringify({ on }) })).on;
  } catch (e) {
    on = previous;
    showToast(t('Erro no filtro de luz azul: {erro}', { erro: e.message }), false);
  } finally {
    pending = false;
    paintAll();
  }
}

registerWidget({
  type: 'night-light',
  label: 'Filtro de luz azul',
  icon: '🌙',
  category: 'Sistema',
  description: 'Deixa a tela do PC mais quente, com menos azul, num toque',
  poll: {
    ms: 5000,
    fetch: async () => {
      const started = toggles;
      const state = await api('/widgets/night-light');
      if (!pending && started === toggles) on = state.on;
      return on;
    },
  },
  renderTile: paint,
  onTap: toggle,
});
