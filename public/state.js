function loadCollapsedFolders() {
  try {
    return new Set(JSON.parse(localStorage.getItem('rigdeck-collapsed-folders') || '[]'));
  } catch {
    return new Set();
  }
}

export const STAT_KEYS = ['cpu', 'ram', 'disk', 'fps', 'claude5h', 'claudeWeek'];
const OPT_IN_STATS = ['fps'];

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function loadVisibleStats() {
  const visible = readJson('rigdeck-visible-stats');
  if (Array.isArray(visible)) return new Set(STAT_KEYS.filter((k) => visible.includes(k)));
  const hidden = readJson('rigdeck-hidden-stats');
  const off = new Set([...OPT_IN_STATS, ...(Array.isArray(hidden) ? hidden : [])]);
  return new Set(STAT_KEYS.filter((k) => !off.has(k)));
}

export function saveVisibleStats(visible) {
  localStorage.setItem('rigdeck-visible-stats', JSON.stringify(STAT_KEYS.filter((k) => visible.has(k))));
}

export const state = {
  knownVersion: null,
  monitors: [],
  programs: [],
  programsByTarget: {},
  programsByProcessName: {},
  presets: [],
  presetsStale: false,
  obsScenes: [],
  editingId: null,
  steps: [],
  currentFolderId: null,
  currentFsPath: null,
  collapsedFolders: loadCollapsedFolders(),
  autoSwitched: false,
  beforeAutoSwitch: null,
  visibleStats: loadVisibleStats(),
  schedulePaused: false,
};
