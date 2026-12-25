import { api } from './api.js';
import { dateLocale, t } from './i18n.js';
import { state, STAT_KEYS, saveVisibleStats } from './state.js';

const statusEl = document.getElementById('status');
const statusText = document.getElementById('status-text');
const statsEl = document.getElementById('stats');

let lastStats = null;

export function getLastStats() {
  return lastStats;
}

export async function pingStatus() {
  try {
    await api('/version');
    statusEl.className = 'status online';
    statusText.textContent = t('online');
    statusEl.title = t('Servidor online');
  } catch {
    statusEl.className = 'status offline';
    statusText.textContent = t('offline');
    statusEl.title = t('Servidor offline');
  }
}

export async function checkVersion() {
  try {
    const { version } = await api('/version');
    if (state.knownVersion === null) {
      state.knownVersion = version;
    } else if (version !== state.knownVersion) {
      location.reload();
    }
  } catch {}
}

function statLevel(pct) {
  if (pct >= 90) return 'crit';
  if (pct >= 70) return 'warn';
  return 'ok';
}

function statMini({ label, short = label, pct, value, shortValue = value, extraClass = '', stale = false }) {
  const el = document.createElement('div');
  const level = stale ? 'stale' : statLevel(pct);
  el.className = `stat-mini ${level} ${extraClass}`.trim();
  el.title = `${label} ${value}`;
  el.innerHTML = `
    <span class="stat-mini-label"><span class="full">${label}</span><span class="short">${short}</span></span>
    <span class="stat-mini-bar"><span class="stat-mini-fill" style="width:${Math.min(pct, 100)}%"></span></span>
    <span class="stat-mini-val"><span class="full">${value}</span><span class="short">${shortValue}</span></span>
  `;
  return el;
}

function claude5hLabel(claude) {
  const { claudePercent: pct, claudeResetsAt: resetsAt } = claude;
  if (!pct || !resetsAt) return t('CLAUDE 5H');
  const time = new Date(resetsAt).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
  return t('CLAUDE 5H ({hora})', { hora: time });
}

function fpsText(game) {
  if (game?.fps != null) return String(game.fps);
  return game?.rtss ? t('sem jogo') : t('abra o RTSS');
}

function buildStatTiles(s) {
  const stale = !!s.claude?.claudeStale;
  return {
    cpu: statMini({ label: 'CPU', pct: s.cpuPercent, value: `${s.cpuPercent}%` }),
    ram: statMini({ label: 'RAM', pct: s.ramPercent, value: `${s.ramUsedGB}/${s.ramTotalGB}GB`, shortValue: `${Math.round(s.ramPercent)}%` }),
    fps: statMini({ label: 'FPS', pct: 0, value: fpsText(s.game), extraClass: 'fps', stale: s.game?.fps == null }),
    disk: statMini({ label: t('DISCO'), pct: s.diskPercent, value: t('{gb}GB livre', { gb: s.diskFreeGB }), shortValue: `${s.diskFreeGB}G`, extraClass: 'disk' }),
    claude5h: s.claude
      ? statMini({ label: claude5hLabel(s.claude), short: '5H', pct: s.claude.claudePercent, value: `${s.claude.claudePercent}%`, extraClass: 'claude', stale })
      : null,
    claudeWeek:
      s.claude && s.claude.claudeWeeklyPercent !== null
        ? statMini({ label: t('CLAUDE SEM'), short: t('SEM'), pct: s.claude.claudeWeeklyPercent, value: `${s.claude.claudeWeeklyPercent}%`, extraClass: 'claude', stale })
        : null,
  };
}

function renderStats(s) {
  const tiles = buildStatTiles(s);
  statsEl.innerHTML = '';
  for (const key of STAT_KEYS) {
    if (state.visibleStats.has(key) && tiles[key]) statsEl.appendChild(tiles[key]);
  }
}

document.addEventListener('prefs:loaded', () => {
  if (lastStats) renderStats(lastStats);
});

export async function pollStats() {
  try {
    const s = await api('/stats');
    if (state.visibleStats.has('fps')) s.game = await api('/fps').catch(() => null);
    lastStats = s;
    document.dispatchEvent(new Event('stats:update'));
    renderStats(s);
  } catch {
    statsEl.innerHTML = '';
  }
}

