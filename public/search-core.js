import { t } from './i18n.js';
import { folderPath, isTab } from './tabs-core.js';

const MAX_RESULTS = 30;

const norm = (s) => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
const words = (s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function rank(name, q) {
  const n = norm(name);
  if (n.startsWith(q)) return 0;
  if (words(n).some((w) => w.startsWith(q))) return 1;
  if (n.includes(q)) return 2;
  if (words(n).map((w) => w[0]).join('').startsWith(q)) return 3;
  return null;
}

function pathOf(presets, preset) {
  if (isTab(preset)) return [t('Abas')];
  const chain = folderPath(presets, preset.parentId);
  const names = chain.map((p) => p.name);
  return chain.length && isTab(chain[0]) ? names : [t('Início'), ...names];
}

export function searchButtons(presets, query) {
  const q = norm(query.trim());
  if (!q) return [];
  return presets
    .map((preset) => ({ preset, rank: rank(preset.name, q) }))
    .filter((hit) => hit.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_RESULTS)
    .map(({ preset }) => ({ preset, path: pathOf(presets, preset) }));
}

export function searchWidgets(defs, query) {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  return defs.filter((def) => {
    const text = norm(`${t(def.label)} ${t(def.description)} ${t(def.category)}`);
    return terms.every((term) => text.includes(term));
  });
}
