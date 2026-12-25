import { restRearmsOn, restMinutesOf, restBlockedBy, restOffset, restDateText, restTimeText, restTrackText, restWeatherCity } from './rest-core.js';
import { api } from './api.js';
import { state } from './state.js';
import { weatherNow } from './widgets/system.js';

const section = document.getElementById('rest');
const box = document.getElementById('rest-box');
const timeNode = document.getElementById('rest-time');
const dateNode = document.getElementById('rest-date');
const weatherNode = document.getElementById('rest-weather');
const musicNode = document.getElementById('rest-music');
const RETRY_MS = 30000;
const MINUTE_MS = 60000;
const MUSIC_MS = 10000;
let idleTimer = null;
let minuteTimer = null;
let musicTimer = null;

const isOpen = () => section.classList.contains('open');

function blocked() {
  return restBlockedBy({
    overlayOpen: Boolean(document.querySelector('dialog[open], .picker-overlay, .ctx-menu, .resize-bar, #audio-mixer.open, #screens.open, #apps.open, #widget-panel.open')),
    dragging: document.body.classList.contains('tile-dragging') || document.body.classList.contains('tile-resizing'),
    widgetTypes: new Set([...document.querySelectorAll('#grid .widget-tile')].map((tile) => tile.dataset.widgetType)),
  });
}

function placeBox() {
  const rect = box.getBoundingClientRect();
  const room = { x: (innerWidth - rect.width) / 2, y: (innerHeight - rect.height) / 2 };
  const { x, y } = restOffset(Math.floor(Date.now() / MINUTE_MS), room);
  box.style.transform = `translate(${x}px, ${y}px)`;
}

function showLine(node, text) {
  node.textContent = text;
  node.hidden = !text;
}

function showFetched(node, text) {
  if (!isOpen()) return;
  showLine(node, text);
  placeBox();
}

function paint() {
  const now = new Date();
  timeNode.textContent = restTimeText(now);
  dateNode.textContent = restDateText(now);
  placeBox();
  weatherNow(restWeatherCity(state.presets)).then((text) => showFetched(weatherNode, text));
}

function refreshMusic() {
  if (document.hidden) return;
  api('/media/now-playing').then(
    (music) => showFetched(musicNode, restTrackText(music)),
    () => showFetched(musicNode, '')
  );
}

function armMinute() {
  clearTimeout(minuteTimer);
  minuteTimer = setTimeout(() => {
    paint();
    armMinute();
  }, MINUTE_MS - (Date.now() % MINUTE_MS));
}

function arm() {
  clearTimeout(idleTimer);
  const minutes = restMinutesOf(localStorage);
  if (minutes) idleTimer = setTimeout(enter, minutes * MINUTE_MS);
}

function enter() {
  if (blocked()) {
    idleTimer = setTimeout(enter, RETRY_MS);
    return;
  }
  section.classList.add('open');
  paint();
  armMinute();
  refreshMusic();
  musicTimer = setInterval(refreshMusic, MUSIC_MS);
}

function close() {
  if (!isOpen()) return;
  section.classList.remove('open');
  clearTimeout(minuteTimer);
  clearInterval(musicTimer);
  showLine(weatherNode, '');
  showLine(musicNode, '');
  arm();
}

section.addEventListener('click', close);
document.addEventListener(
  'contextmenu',
  (e) => {
    if (!isOpen()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true
);
document.addEventListener(
  'keydown',
  (e) => {
    if (!isOpen()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  },
  true
);
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, () => {
    if (!isOpen()) arm();
  }, true);
}
document.addEventListener('deck:notice', close);
window.addEventListener('storage', (e) => {
  if (restRearmsOn(e.key, isOpen())) arm();
});
window.addEventListener('resize', () => {
  if (isOpen()) placeBox();
});
arm();
