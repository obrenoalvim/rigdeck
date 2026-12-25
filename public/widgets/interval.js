import { api } from '../api.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { alertUser, beeps, ensureAudio, readState, writeState } from './timers.js';
import { elapsed, formatClock, pause, reset, start } from './time-core.js';
import { adjustInterval, intervalAt, intervalOptions } from './interval-core.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';

const CUE_MS = 3000;
const PANEL_MS = 100;
const PHASES = ['prep', 'work', 'rest', 'done'];
const FIELDS = [
  ['prep', 5],
  ['work', 5],
  ['rest', 5],
  ['sets', 1],
];

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

const phaseLabel = (phase) => ({ prep: t('Preparar'), work: t('Esforço'), rest: t('Descanso'), done: t('Pronto') })[phase];
const fieldLabel = (key) => ({ prep: t('Preparo (s)'), work: t('Esforço (s)'), rest: t('Descanso (s)'), sets: t('Séries') })[key];

function setPhase(node, phase) {
  for (const name of PHASES) node.classList.toggle(`interval-${name}`, name === phase);
}

const intervalState = (id) => readState(id, reset());
const cfgOf = (preset) => intervalOptions(preset.widget?.options);

const lastCue = new Map();

function cueBeep(id, p) {
  if (p.remainingMs > CUE_MS) return;
  const cue = `${p.index}:${Math.ceil(p.remainingMs / 1000)}`;
  if (cue === lastCue.get(id)) return;
  lastCue.set(id, cue);
  beeps(1);
}

function settleInterval(preset, now) {
  const s = intervalState(preset.id);
  const p = intervalAt(elapsed(s, now), cfgOf(preset));
  if (!s.running) return p;
  if (p.phase === 'done') {
    writeState(preset.id, { ...pause(s, now), seg: p.index });
    alertUser(3, t('Pronto'));
    return p;
  }
  if (s.seg !== p.index) {
    if (s.seg !== undefined) alertUser(2, phaseLabel(p.phase));
    writeState(preset.id, { ...s, seg: p.index });
  }
  cueBeep(preset.id, p);
  return p;
}

function paintInterval(face, preset) {
  const p = settleInterval(preset, Date.now());
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [value, sub] = face.children;
  setPhase(face, p.phase);
  setText(value, p.phase === 'done' ? t('Pronto') : formatClock(p.remainingMs));
  setText(sub, p.phase === 'done' ? '' : t('{fase} · {serie} de {total}', { fase: phaseLabel(p.phase), serie: p.set, total: cfgOf(preset).sets }));
}

function openIntervalPanel(host, preset) {
  host.classList.add('widget-col');
  const big = el('div', 'widget-big interval-big');
  const sub = el('div', 'widget-sub');
  const toggleBtn = el('button', 'btn-solid');
  toggleBtn.type = 'button';
  const resetBtn = el('button', 'btn-ghost', t('ZERAR'));
  resetBtn.type = 'button';
  const actions = el('div', 'widget-actions');
  actions.append(toggleBtn, resetBtn);

  const options = el('div', 'interval-options');
  const values = {};
  for (const [key, step] of FIELDS) {
    const label = fieldLabel(key);
    const minus = el('button', 'btn-ghost interval-step', '−');
    const plus = el('button', 'btn-ghost interval-step', '+');
    minus.type = 'button';
    plus.type = 'button';
    minus.setAttribute('aria-label', t('Diminuir {campo}', { campo: label }));
    plus.setAttribute('aria-label', t('Aumentar {campo}', { campo: label }));
    values[key] = el('span', 'interval-value');
    minus.onclick = () => changeOption(key, -step);
    plus.onclick = () => changeOption(key, step);
    const row = el('div', 'interval-row');
    row.append(el('span', 'interval-label', label), minus, values[key], plus);
    options.append(row);
  }

  const saveOptions = async (next) => {
    const previous = preset.widget;
    preset.widget = { ...previous, options: next };
    show();
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget: preset.widget }) });
      refreshWidgetTiles();
    } catch (e) {
      preset.widget = previous;
      show();
      showToast(t('Erro salvando treino: {erro}', { erro: e.message }), false);
    }
  };

  function changeOption(key, delta) {
    const cfg = cfgOf(preset);
    const next = adjustInterval(cfg, key, delta);
    if (next[key] !== cfg[key]) saveOptions(next);
  }

  const show = () => {
    const now = Date.now();
    const p = settleInterval(preset, now);
    const s = intervalState(preset.id);
    const cfg = cfgOf(preset);
    const started = s.running || s.accumulated > 0;
    setPhase(big, p.phase);
    setText(big, p.phase === 'done' ? t('Pronto') : formatClock(p.remainingMs));
    setText(sub, p.phase === 'done' ? t('{serie} de {total}', { serie: cfg.sets, total: cfg.sets }) : t('{fase} · {serie} de {total}', { fase: phaseLabel(p.phase), serie: p.set, total: cfg.sets }));
    toggleBtn.hidden = p.phase === 'done';
    setText(toggleBtn, s.running ? t('PAUSAR') : started ? t('CONTINUAR') : t('INICIAR'));
    options.hidden = started;
    for (const [key] of FIELDS) setText(values[key], String(cfg[key]));
  };

  toggleBtn.onclick = () => {
    ensureAudio();
    const now = Date.now();
    settleInterval(preset, now);
    const s = intervalState(preset.id);
    writeState(preset.id, { ...(s.running ? pause(s, now) : start(s, now)), seg: s.seg });
    show();
  };
  resetBtn.onclick = () => {
    writeState(preset.id, reset());
    show();
  };

  host.append(big, sub, actions, options);
  show();
  const timer = setInterval(() => {
    if (!document.hidden) show();
  }, PANEL_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'interval',
  label: 'Treino intervalado',
  icon: '⏳',
  category: 'Tempo',
  description: 'Séries de esforço e descanso, com aviso sonoro',
  renderTile: (face, _data, preset) => paintInterval(face, preset),
  tick: paintInterval,
  openPanel: openIntervalPanel,
});
