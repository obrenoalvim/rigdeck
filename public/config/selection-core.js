import { isTab } from '../tabs-core.js';
import { t } from '../i18n.js';

export function rangeIds(ids, fromId, toId) {
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0) return [toId];
  return ids.slice(Math.min(from, to), Math.max(from, to) + 1);
}

export function descendantIds(presets, id) {
  const out = [];
  const walk = (parentId) => {
    for (const p of presets) {
      if (p.parentId === parentId && !out.includes(p.id)) {
        out.push(p.id);
        walk(p.id);
      }
    }
  };
  walk(id);
  return out;
}

export function withDescendants(presets, ids) {
  const out = new Set(ids);
  for (const id of ids) for (const d of descendantIds(presets, id)) out.add(d);
  return [...out];
}

export function topLevelIds(presets, ids) {
  const inside = new Set();
  for (const id of ids) for (const d of descendantIds(presets, id)) inside.add(d);
  return ids.filter((id) => !inside.has(id));
}

export function undoOrder(presets, ids) {
  const tops = topLevelIds(presets, ids);
  const parents = tops.map((id) => presets.find((p) => p.id === id)?.parentId || null);
  return [...new Set([...parents, ...withDescendants(presets, tops)])]
    .map((parentId) => [parentId, presets.filter((p) => (p.parentId || null) === parentId).map((p) => p.id)])
    .filter(([, siblings]) => siblings.length);
}

export function moveTargets(presets, ids) {
  const blocked = new Set(withDescendants(presets, ids));
  const folders = presets
    .filter((p) => (isTab(p) || p.kind === 'folder') && !blocked.has(p.id))
    .map((p) => ({ id: p.id, label: isTab(p) ? t('Aba: {nome}', { nome: p.name }) : t('Pasta: {nome}', { nome: p.name }) }));
  return [{ id: null, label: t('Início') }, ...folders];
}
