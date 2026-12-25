const STEP_LISTS = ['steps', 'doubleSteps', 'altSteps'];

const isBlank = (step) =>
  (step.type === 'text' && !step.text) ||
  (step.type === 'close' && !step.processName?.trim() && !/\.exe$/i.test(step.target?.trim() || '')) ||
  (step.type === 'wake' && !step.mac) ||
  (step.type === 'http' && !step.url) ||
  (step.type === 'profile' && !step.profileId) ||
  (step.type === 'audio' && step.volume === undefined && step.muted === undefined && step.deviceId === undefined);

export function savable(data) {
  const out = { ...data };
  for (const key of STEP_LISTS) {
    if (out[key]) out[key] = out[key].filter((step) => !isBlank(step));
  }
  return out;
}

const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().filter((k) => value[k] != null).map((k) => [k, canonical(value[k])]));
};

export const sameData = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

const filled = (steps) => (steps ?? []).filter((step) => !isBlank(step));

export function keepDrafts(list, local) {
  return list.map((preset) => {
    const mine = local.find((p) => p.id === preset.id);
    const out = { ...preset };
    for (const key of STEP_LISTS) {
      if (mine?.[key]?.some(isBlank) && sameData(filled(mine[key]), filled(preset[key]))) out[key] = mine[key];
    }
    return out;
  });
}
