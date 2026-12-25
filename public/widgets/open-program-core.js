export const RECENT_MAX = 8;

const norm = (s) => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
const words = (s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function rankOf(name, q) {
  const n = norm(name);
  if (n.startsWith(q)) return 0;
  if (words(n).some((w) => w.startsWith(q))) return 1;
  if (n.includes(q)) return 2;
  return null;
}

export function searchPrograms(programs, query) {
  const q = norm(query.trim());
  if (!q) return programs;
  return programs
    .map((program) => ({ program, rank: rankOf(program.name, q) }))
    .filter((hit) => hit.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .map((hit) => hit.program);
}

export function pushRecent(targets, target) {
  return [target, ...targets.filter((item) => item !== target)].slice(0, RECENT_MAX);
}

export function recentPrograms(programs, targets) {
  return targets.map((target) => programs.find((p) => p.target === target)).filter(Boolean);
}

export function parseRecent(text) {
  try {
    const list = JSON.parse(text);
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}
