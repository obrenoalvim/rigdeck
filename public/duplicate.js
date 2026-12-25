import { api } from './api.js';
import { t } from './i18n.js';

export function newId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function duplicatePlan(presets, id, makeId = newId) {
  const root = presets.find((p) => p.id === id);
  if (!root) return [];
  const out = [];
  const copy = (preset, parentId, isRoot) => {
    const { id: _id, ...fields } = structuredClone(preset);
    const newPresetId = makeId();
    const item = { ...fields, id: newPresetId, parentId };
    delete item.schedule;
    if (isRoot) {
      item.name = t('{nome} (cópia)', { nome: preset.name });
      item.pinned = false;
      delete item.triggerProcess;
    }
    out.push(item);
    for (const child of presets.filter((p) => p.parentId === preset.id)) copy(child, newPresetId, false);
  };
  copy(root, root.parentId ?? null, true);
  return out;
}

export async function duplicatePreset(presets, id) {
  const plan = duplicatePlan(presets, id);
  if (!plan.length) return null;
  for (const item of plan) {
    await api('/presets', { method: 'POST', body: JSON.stringify(item) });
  }
  const [root] = plan;
  const parentId = root.parentId;
  const ids = presets.filter((p) => (p.parentId ?? null) === parentId).map((p) => p.id);
  ids.splice(ids.indexOf(id) + 1, 0, root.id);
  const list = await api('/presets/reorder', { method: 'POST', body: JSON.stringify({ parentId, ids }) });
  return { root, list };
}
