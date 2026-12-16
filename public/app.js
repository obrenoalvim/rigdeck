import { api } from './api.js';
import { loadIcons } from './icon.js';
import { state } from './state.js';
import { showToast } from './toast.js';
import { renderGrid, pollRunning, setTileStates } from './grid.js';
import { pingStatus, checkVersion, pollStats } from './status.js';
import { wireMediaBar } from './media-bar.js';
import { pollActiveWindow } from './autoswitch.js';
import './context-menu.js';
import './screens.js';
import './apps.js';
import './theme.js';
import { onProfileChanged } from './profiles.js';
import { loadProfilePrefs } from './profile-prefs.js';
import { preloadAudioMixer } from './audio-mixer.js';

async function loadAll() {
  state.monitors = await api('/monitors');
  state.presets = await api('/presets');
  renderGrid();
  api('/programs').then((list) => (state.programs = list)).catch(() => {});
}

document.addEventListener('deck:refresh', () => {
  loadAll().catch((e) => showToast(`Erro atualizando: ${e.message}`, false));
});

loadIcons();
loadAll()
  .then(() => setTimeout(preloadAudioMixer, 1500))
  .catch((e) => showToast(`Erro carregando: ${e.message}`, false));
loadProfilePrefs();
wireMediaBar();

const polls = [
  [pingStatus, 15000],
  [pollStats, 5000],
  [checkVersion, 10000],
  [pollActiveWindow, 4000],
  [pollRunning, 4000],
];
let pollTimers = [];
let eventSource = null;
function openEvents() {
  const es = new EventSource('/api/events');
  es.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'presets-changed') document.dispatchEvent(new Event('deck:refresh'));
    else if (msg.type === 'profile-changed') {
      loadProfilePrefs();
      onProfileChanged().finally(() => document.dispatchEvent(new Event('deck:refresh')));
    } else if (msg.type === 'prefs-changed') loadProfilePrefs();
    else if (msg.type === 'states') setTileStates(msg.states);
  };
  return es;
}
function setPolling(on) {
  pollTimers.forEach(clearInterval);
  pollTimers = on ? polls.map(([fn, ms]) => (fn(), setInterval(fn, ms))) : [];
  eventSource?.close();
  eventSource = on ? openEvents() : null;
}
setPolling(document.visibilityState === 'visible');
document.addEventListener('visibilitychange', () => setPolling(document.visibilityState === 'visible'));

const fullscreenBtn = document.getElementById('toggle-fullscreen');
if (document.documentElement.requestFullscreen) {
  fullscreenBtn.hidden = false;
  fullscreenBtn.onclick = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen().catch(() => showToast('Não foi possível entrar em tela cheia.', false));
    }
  };
  document.addEventListener('fullscreenchange', () => {
    fullscreenBtn.classList.toggle('active', !!document.fullscreenElement);
  });
}

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    await navigator.wakeLock.request('screen');
  } catch {
  }
}
requestWakeLock();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') requestWakeLock();
});

const nosleepVideo = document.getElementById('nosleep-video');
function playNosleepVideo() {
  nosleepVideo.play().catch(() => {});
}
playNosleepVideo();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') playNosleepVideo();
});
