import { api } from './api.js';
import { state, STAT_KEYS, saveVisibleStats } from './state.js';

const STATS_LOCAL_KEY = 'rigdeck-stats-local';
let prefs = {};

export const statsLocalOnly = () => localStorage.getItem(STATS_LOCAL_KEY) === '1';

export function setStatsLocalOnly(on) {
  if (on) localStorage.setItem(STATS_LOCAL_KEY, '1');
  else localStorage.removeItem(STATS_LOCAL_KEY);
}

export async function loadProfilePrefs() {
  prefs = await api('/profiles/prefs').catch(() => ({}));
  if (!statsLocalOnly() && Array.isArray(prefs.visibleStats)) {
    state.visibleStats = new Set(STAT_KEYS.filter((k) => prefs.visibleStats.includes(k)));
    saveVisibleStats(state.visibleStats);
  }
  document.dispatchEvent(new Event('prefs:loaded'));
  return prefs;
}

export const weatherCityPref = () => prefs.weatherCity;

export function saveProfilePrefs(patch) {
  Object.assign(prefs, patch);
  return api('/profiles/prefs', { method: 'PUT', body: JSON.stringify(patch) });
}

export function saveStats() {
  saveVisibleStats(state.visibleStats);
  if (statsLocalOnly()) return Promise.resolve();
  return saveProfilePrefs({ visibleStats: STAT_KEYS.filter((k) => state.visibleStats.has(k)) });
}
