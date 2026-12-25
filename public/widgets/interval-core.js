const SEC = 1000;
export const DEFAULTS = { prep: 10, work: 40, rest: 20, sets: 8 };
export const LIMITS = { prep: [0, 60], work: [5, 600], rest: [0, 600], sets: [1, 50] };

const isValid = (key, value) => {
  const [min, max] = LIMITS[key];
  return Number.isInteger(value) && value >= min && value <= max;
};

export function intervalOptions(options) {
  const pick = (key) => (isValid(key, options?.[key]) ? options[key] : DEFAULTS[key]);
  return { prep: pick('prep'), work: pick('work'), rest: pick('rest'), sets: pick('sets') };
}

export function adjustInterval(cfg, key, delta) {
  const [min, max] = LIMITS[key];
  return { ...cfg, [key]: Math.min(max, Math.max(min, cfg[key] + delta)) };
}

export function intervalSegments({ prep, work, rest, sets }) {
  const segments = [];
  if (prep > 0) segments.push({ phase: 'prep', set: 1, ms: prep * SEC });
  for (let set = 1; set <= sets; set++) {
    segments.push({ phase: 'work', set, ms: work * SEC });
    if (set < sets && rest > 0) segments.push({ phase: 'rest', set, ms: rest * SEC });
  }
  return segments;
}

export function intervalAt(elapsedMs, cfg) {
  const segments = intervalSegments(cfg);
  let t = elapsedMs;
  for (let index = 0; index < segments.length; index++) {
    const { phase, set, ms } = segments[index];
    if (t < ms) return { phase, set, index, remainingMs: ms - t };
    t -= ms;
  }
  return { phase: 'done', set: cfg.sets, index: segments.length, remainingMs: 0 };
}
