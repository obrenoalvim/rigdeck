import { api } from '../api.js';
import { state } from '../state.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { createWidgetSaver } from './widget-save-core.js';

export const widgetSaver = (label, changed) =>
  createWidgetSaver({
    local: (preset) => state.presets.find((p) => p.id === preset.id) ?? preset,
    read: async (id) => (await api('/presets')).find((p) => p.id === id),
    write: (id, widget) => api(`/presets/${id}`, { method: 'PUT', body: JSON.stringify({ widget }) }),
    changed,
    failed: (e) => showToast(t('Erro salvando {nome}: {erro}', { nome: t(label), erro: e.message }), false),
  });
