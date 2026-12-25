import { api } from '../api.js';
import { showToast } from '../toast.js';
import { createLatestSender } from '../volume-sender.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { widgetSaver } from './widget-save.js';
import {
  TAP_MAX_MS,
  choiceOf,
  dragMove,
  keepRead,
  normalizeVolumeOptions,
  optionsOfChoice,
  pathsOf,
  sessionName,
  shownLevel,
  startDrag,
  stepLevel,
  targetOf,
  volumeView,
  withTarget,
} from './volume-core.js';

const POLL_MS = 2000;

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

let latest = null;
let liveSync = null;
let muteRevision = 0;
const gestures = new WeakMap();
const holding = new Set();

const saver = widgetSaver('Volume', (preset) => {
  refreshWidgetTiles();
  liveSync?.(preset);
});

const optionsOf = (preset) => normalizeVolumeOptions(saver.optionsOf(preset));

async function pushVolume(options, body) {
  const paths = pathsOf(latest, options);
  await Promise.all(paths.map((path) => api(path, { method: 'POST', body: JSON.stringify(body) })));
  return paths.length > 0;
}

const sender = createLatestSender(
  (_id, { options, level }) => pushVolume(options, { volume: level }),
  (e) => showToast(t('Erro ajustando volume: {erro}', { erro: e.message }), false)
);

async function readAudio() {
  const revision = sender.revision();
  const muteBefore = muteRevision;
  const audio = await api('/audio');
  const dragging = [...holding].some((node) => node.isConnected);
  if (muteBefore === muteRevision && keepRead(sender, revision, dragging)) latest = audio;
  return latest;
}

function setLevel(preset, options, level) {
  latest = withTarget(latest, options, { volume: level });
  refreshWidgetTiles();
  sender.set(preset.id, { options, level });
}

async function toggleMute(preset) {
  const options = optionsOf(preset);
  const target = latest && targetOf(latest, options);
  if (!target) return;
  muteRevision++;
  try {
    if (!(await pushVolume(options, { muted: !target.muted }))) return;
    muteRevision++;
    latest = withTarget(latest, options, { muted: !target.muted });
    refreshWidgetTiles();
  } catch (e) {
    showToast(t('Erro ajustando volume: {erro}', { erro: e.message }), false);
  }
}

function paint(face, preset) {
  if (!gestures.has(face)) wire(face);
  const g = gestures.get(face);
  g.preset = preset;
  if (!face.firstElementChild) face.append(el('div', 'volume-fill'), el('span', 'widget-value'), el('span', 'widget-sub'));
  const [fill, valueNode, nameNode] = face.children;
  const view = volumeView(latest, optionsOf(preset));
  const live = view.state === 'ok';
  const level = shownLevel(view, g.drag);
  fill.style.height = `${live ? level : 0}%`;
  setText(valueNode, live ? `${level}%` : view.value);
  setText(nameNode, view.muted ? t('{nome}, mudo', { nome: view.name }) : view.name);
  face.classList.add('volume-face');
  face.classList.toggle('closed', view.state === 'closed');
  face.classList.toggle('unavailable', view.state === 'unavailable');
  face.classList.toggle('muted', view.muted);
  face.setAttribute('role', 'slider');
  face.setAttribute('aria-label', t('Volume de {nome}', { nome: view.name }));
  face.setAttribute('aria-valuemin', '0');
  face.setAttribute('aria-valuemax', '100');
  face.setAttribute('aria-valuenow', String(level));
  face.setAttribute('aria-valuetext', valueNode.textContent);
  face.setAttribute('aria-disabled', String(!live));
  face.tabIndex = live ? 0 : -1;
}

function wire(face) {
  const g = { preset: null, drag: null, downAt: 0, suppressTap: false };
  gestures.set(face, g);
  const current = () => volumeView(latest, optionsOf(g.preset));

  face.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || g.drag) return;
    g.downAt = Date.now();
    g.suppressTap = false;
    const view = current();
    if (view.state !== 'ok') return;
    face.setPointerCapture(e.pointerId);
    g.drag = startDrag(view.level, e.clientX, e.clientY);
    holding.add(face);
  });

  face.addEventListener('pointermove', (e) => {
    if (!g.drag) return;
    const before = g.drag.level;
    g.drag = dragMove(g.drag, e.clientX, e.clientY, face.clientHeight);
    if (g.drag.anchored) e.preventDefault();
    if (g.drag.level !== before) setLevel(g.preset, optionsOf(g.preset), g.drag.level);
  });

  const endDrag = () => {
    if (!g.drag) return;
    if (g.drag.anchored) g.suppressTap = true;
    g.drag = null;
    holding.delete(face);
    paint(face, g.preset);
  };
  face.addEventListener('pointerup', endDrag);
  face.addEventListener('pointercancel', endDrag);
  face.addEventListener('lostpointercapture', (e) => {
    if (e.target === face) endDrag();
  });

  face.addEventListener(
    'wheel',
    (e) => {
      if (!e.deltaY) return;
      e.preventDefault();
      e.stopPropagation();
      const view = current();
      if (view.state === 'ok') setLevel(g.preset, optionsOf(g.preset), stepLevel(view.level, e.deltaY < 0 ? 1 : -1));
    },
    { passive: false }
  );

  face.addEventListener('keydown', (e) => {
    const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (direction) {
      e.preventDefault();
      const view = current();
      if (view.state === 'ok') setLevel(g.preset, optionsOf(g.preset), stepLevel(view.level, direction));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleMute(g.preset);
    }
  });
}

function onTap(preset, btn) {
  const g = gestures.get(btn.querySelector('.widget-face'));
  if (!g) return;
  const tapped = !g.suppressTap && Date.now() - g.downAt < TAP_MAX_MS;
  g.suppressTap = false;
  if (tapped) toggleMute(preset);
}

function choicesOf(audio, options) {
  const names = new Set((audio?.sessions ?? []).map(sessionName));
  if (options.target === 'session') names.add(options.name);
  return [
    ['master', t('Som do PC')],
    ['mic', t('Microfone')],
    ...[...names].map((name) => [choiceOf({ target: 'session', name }), name]),
  ];
}

function openVolumePanel(host, preset) {
  host.classList.add('widget-col');
  const big = el('div', 'volume-big');
  const hint = el('p', 'widget-sub');
  const slider = el('input', 'volume-slider');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.step = '1';
  const mute = el('button', 'btn-ghost', t('Mudo'));
  mute.type = 'button';
  const choice = el('select', 'picker-search');
  const field = el('label', 'widget-field', `${t('O que controlar')} `);
  field.append(choice);
  host.append(big, hint, slider, mute, field);

  let shownChoices = '';
  const paintPanel = () => {
    const options = optionsOf(preset);
    const view = volumeView(latest, options);
    const live = view.state === 'ok';
    setText(big, live ? `${view.level}%` : view.value);
    setText(hint, view.muted ? t('{nome}, mudo', { nome: view.name }) : view.name);
    if (!holding.has(slider)) slider.value = String(view.level);
    slider.disabled = !live;
    slider.setAttribute('aria-label', t('Volume de {nome}', { nome: view.name }));
    mute.disabled = !live;
    mute.setAttribute('aria-pressed', String(view.muted));
    const choices = choicesOf(latest, options);
    const key = JSON.stringify(choices);
    if (key !== shownChoices) {
      shownChoices = key;
      choice.replaceChildren(...choices.map(([value, label]) => Object.assign(document.createElement('option'), { value, textContent: label })));
    }
    if (choice.value !== choiceOf(options)) choice.value = choiceOf(options);
  };

  const read = () =>
    readAudio()
      .then(() => {
        refreshWidgetTiles();
        paintPanel();
      })
      .catch((e) => showToast(t('Erro lendo áudio: {erro}', { erro: e.message }), false));

  slider.onpointerdown = () => {
    holding.add(slider);
  };
  slider.onpointerup = slider.onpointercancel = () => {
    holding.delete(slider);
  };
  slider.oninput = () => {
    const options = optionsOf(preset);
    if (volumeView(latest, options).state !== 'ok') return;
    setLevel(preset, options, Number(slider.value));
    paintPanel();
  };
  mute.onclick = () => toggleMute(preset).then(paintPanel);
  choice.onchange = () => {
    const next = optionsOfChoice(choice.value);
    saver.save(preset, () => next);
  };

  liveSync = (changed) => {
    if (changed.id === preset.id) paintPanel();
  };
  const timer = setInterval(() => {
    if (!document.hidden) read();
  }, POLL_MS);
  read();
  paintPanel();
  return () => {
    clearInterval(timer);
    holding.delete(slider);
    liveSync = null;
  };
}

registerWidget({
  type: 'volume',
  label: 'Volume',
  icon: '🔊',
  category: 'Sistema',
  description: 'Volume do PC, do mic ou de um programa, num controle deslizante',
  poll: { ms: POLL_MS, fetch: readAudio },
  menuPanel: true,
  renderTile: (face, _data, preset) => paint(face, preset),
  onTap,
  openPanel: openVolumePanel,
});
