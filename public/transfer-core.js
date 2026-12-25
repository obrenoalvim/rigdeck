export const BUNDLE_FORMAT = 'botoes';
export const BUNDLE_VERSION = 1;
const RISKY_STEPS = ['launch', 'cmd', 'text', 'power', 'http'];

export function exportPlan(presets, id) {
  const root = presets.find((p) => p.id === id);
  if (!root) return [];
  const out = [];
  const walk = (preset, parentId) => {
    const item = structuredClone(preset);
    delete item.schedule;
    out.push({ ...item, parentId });
    for (const child of presets.filter((p) => p.parentId === preset.id)) walk(child, preset.id);
  };
  walk(root, null);
  return out;
}

export function bundleOf(presets, id) {
  return { rigdeck: BUNDLE_FORMAT, version: BUNDLE_VERSION, presets: exportPlan(presets, id) };
}

export function bundleFileName(name) {
  const clean = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '');
  return `${clean || 'botoes'}.json`;
}

export function isBundle(data) {
  return data?.rigdeck === BUNDLE_FORMAT;
}

export function bundleRisky(presets) {
  return presets.some((p) => [...(p.steps || []), ...(p.doubleSteps || []), ...(p.altSteps || [])].some((s) => RISKY_STEPS.includes(s.type)));
}

export function bundleHasSecret(presets) {
  return presets.some((p) => [...(p.steps || []), ...(p.doubleSteps || []), ...(p.altSteps || [])].some((s) => s.type === 'http'));
}

export function isAllBundle(data) {
  return Number.isInteger(data?.rigdeck);
}

export function allCounts(data) {
  const profiles = data.profiles || [];
  return {
    profiles: profiles.length,
    buttons: profiles.reduce((n, p) => n + (p.presets || []).filter((item) => item.kind !== 'folder').length, 0),
    sounds: (data.sounds || []).length,
    risky: profiles.some((p) => bundleRisky(p.presets || [])),
  };
}
