import { api } from '../api.js';
import { state } from '../state.js';
import { registerWidget, openWidgetPanel, refreshWidgetTiles } from './registry.js';
import { formatClock, elapsed, start, pause, reset, remaining, pomodoroAt, pomodoroTimes, isPomodoroValue, POMODORO_LIMITS } from './time-core.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';

const MIN = 60000;
const LAPS_MAX = 20;
const DOUBLE_TAP_MS = 400;
const TIMER_CHOICES = [1, 3, 5, 10, 15, 30];
const pomodoroFields = () => [
  ['focus', t('Foco (min)')],
  ['short', t('Pausa curta (min)')],
  ['long', t('Pausa longa (min)')],
  ['cycle', t('Focos até a pausa longa')],
];
const PANEL_MS = 100;

const key = (id) => `rigdeck.widget.${id}`;

export function readState(id, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key(id))) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeState(id, value) {
  localStorage.setItem(key(id), JSON.stringify(value));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function faceParts(face) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  return { value: face.children[0], sub: face.children[1] };
}

function setTileAlarm(face, on) {
  face.parentElement?.classList.toggle('alarm', on);
}

let audioCtx = null;

export function ensureAudio() {
  audioCtx ??= new AudioContext();
  audioCtx.resume?.();
}

export function beeps(count) {
  if (!audioCtx) return;
  for (let i = 0; i < count; i++) {
    const t = audioCtx.currentTime + i * 0.35;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}

export function alertUser(beepCount, message) {
  beeps(beepCount);
  navigator.vibrate?.([200, 100, 200, 100, 200]);
  showToast(message);
}

const paintWidget = (paint) => ({
  renderTile: (face, _data, preset) => paint(face, preset),
  tick: paint,
});

const stopwatchState = (id) => readState(id, { ...reset(), laps: [] });
const lastTapAt = new Map();

function paintStopwatch(face, preset) {
  const s = stopwatchState(preset.id);
  const ms = elapsed(s, Date.now());
  const { value, sub } = faceParts(face);
  setText(value, formatClock(ms));
  setText(sub, s.running ? t('rodando') : ms === 0 ? t('parado') : t('segure p/ zerar'));
}

function stopwatchHold(preset, tile) {
  writeState(preset.id, { ...reset(), laps: [] });
  paintStopwatch(tile.querySelector('.widget-face'), preset);
  showToast(t('Zerado.'));
}

function stopwatchTap(preset, tile) {
  const now = Date.now();
  if (now - (lastTapAt.get(preset.id) ?? 0) < DOUBLE_TAP_MS) {
    lastTapAt.delete(preset.id);
    openWidgetPanel(preset);
    return;
  }
  lastTapAt.set(preset.id, now);
  const s = stopwatchState(preset.id);
  writeState(preset.id, { ...(s.running ? pause(s, now) : start(s, now)), laps: s.laps });
  paintStopwatch(tile.querySelector('.widget-face'), preset);
}

function openStopwatchPanel(host, preset) {
  const big = el('div', 'widget-big');
  const toggleBtn = el('button', 'btn-solid');
  const lapBtn = el('button', 'btn-ghost', t('VOLTA'));
  const resetBtn = el('button', 'btn-ghost', t('ZERAR'));
  const actions = el('div', 'widget-actions');
  actions.append(toggleBtn, lapBtn, resetBtn);
  const list = el('ol', 'widget-laps');
  host.append(big, actions, list);

  const renderLaps = (laps) => {
    list.replaceChildren(
      ...[...laps].reverse().map((ms, i) => el('li', null, t('Volta {numero} · {tempo}', { numero: laps.length - i, tempo: formatClock(ms, { tenths: true }) })))
    );
  };
  const show = () => {
    const s = stopwatchState(preset.id);
    big.textContent = formatClock(elapsed(s, Date.now()), { tenths: true });
    toggleBtn.textContent = s.running ? t('PAUSAR') : t('INICIAR');
  };

  toggleBtn.onclick = () => {
    const s = stopwatchState(preset.id);
    const now = Date.now();
    writeState(preset.id, { ...(s.running ? pause(s, now) : start(s, now)), laps: s.laps });
    show();
  };
  lapBtn.onclick = () => {
    const s = stopwatchState(preset.id);
    const laps = [...s.laps, elapsed(s, Date.now())].slice(-LAPS_MAX);
    writeState(preset.id, { ...s, laps });
    renderLaps(laps);
  };
  resetBtn.onclick = () => {
    writeState(preset.id, { ...reset(), laps: [] });
    renderLaps([]);
    show();
  };

  renderLaps(stopwatchState(preset.id).laps);
  show();
  const timer = setInterval(() => {
    if (!document.hidden) show();
  }, PANEL_MS);
  return () => clearInterval(timer);
}

const timerState = (preset) => readState(preset.id, { ...reset(), minutes: preset.widget?.options?.minutes ?? 5, alarm: false });

function settleTimer(preset, s, now) {
  if (!s.running || remaining(s.minutes * MIN, s, now) > 0) return s;
  const done = { ...pause(s, now), minutes: s.minutes, alarm: true };
  writeState(preset.id, done);
  alertUser(3, t('Tempo esgotado!'));
  return done;
}

function paintTimer(face, preset) {
  const now = Date.now();
  const s = settleTimer(preset, timerState(preset), now);
  const { value, sub } = faceParts(face);
  setText(value, formatClock(remaining(s.minutes * MIN, s, now)));
  setText(sub, t('de {total} min', { total: s.minutes }));
  setTileAlarm(face, s.alarm);
}

function timerHold(preset, tile) {
  writeState(preset.id, { ...reset(), minutes: timerState(preset).minutes, alarm: false });
  paintTimer(tile.querySelector('.widget-face'), preset);
  showToast(t('Zerado.'));
}

function timerTap(preset, tile) {
  const s = timerState(preset);
  if (s.alarm) {
    writeState(preset.id, { ...s, alarm: false });
    tile.classList.remove('alarm');
  }
  openWidgetPanel(preset);
}

function openTimerPanel(host, preset) {
  const big = el('div', 'widget-big');
  const chips = el('div', 'widget-actions');
  const chipBtns = new Map();
  for (const m of TIMER_CHOICES) {
    const b = el('button', 'btn-ghost small', `${m} min`);
    b.onclick = () => setMinutes(m);
    chipBtns.set(m, b);
    chips.append(b);
  }
  const input = el('input');
  input.type = 'number';
  input.min = '1';
  input.max = '180';
  input.step = '1';
  input.setAttribute('aria-label', t('Minutos'));
  const field = el('label', 'widget-field', `${t('Minutos')} `);
  field.append(input);
  const toggleBtn = el('button', 'btn-solid');
  const resetBtn = el('button', 'btn-ghost', t('ZERAR'));
  const actions = el('div', 'widget-actions');
  actions.append(toggleBtn, resetBtn);
  host.append(big, chips, field, actions);

  const show = () => {
    const now = Date.now();
    const s = settleTimer(preset, timerState(preset), now);
    big.textContent = formatClock(remaining(s.minutes * MIN, s, now));
    toggleBtn.textContent = s.running ? t('PAUSAR') : t('INICIAR');
    for (const [m, b] of chipBtns) {
      b.classList.toggle('active', m === s.minutes);
      b.setAttribute('aria-pressed', String(m === s.minutes));
    }
    if (document.activeElement !== input) input.value = s.minutes;
  };

  function setMinutes(m) {
    writeState(preset.id, { ...reset(), minutes: m, alarm: false });
    show();
  }

  input.onchange = () => {
    const m = Number(input.value);
    if (Number.isInteger(m) && m >= 1 && m <= 180) setMinutes(m);
    else {
      showToast(t('Use de 1 a 180 minutos.'), false);
      show();
    }
  };

  toggleBtn.onclick = () => {
    ensureAudio();
    const now = Date.now();
    let s = timerState(preset);
    if (!s.running && remaining(s.minutes * MIN, s, now) === 0) s = { ...reset(), minutes: s.minutes };
    const next = s.running ? pause(s, now) : start(s, now);
    writeState(preset.id, { ...next, minutes: s.minutes, alarm: false });
    show();
  };
  resetBtn.onclick = () => {
    writeState(preset.id, { ...reset(), minutes: timerState(preset).minutes, alarm: false });
    show();
  };

  show();
  const timer = setInterval(() => {
    if (!document.hidden) show();
  }, PANEL_MS);
  return () => clearInterval(timer);
}

const pomodoroState = (id) => readState(id, reset());
const presetNow = (preset) => state.presets.find((p) => p.id === preset.id) ?? preset;
const timesOf = (preset) => pomodoroTimes(presetNow(preset).widget?.options);

function phaseLabel(p, cycle) {
  if (p.phase === 'focus') return t('Foco {atual}/{total}', { atual: p.index + 1, total: cycle });
  return p.phase === 'short' ? t('Pausa') : t('Pausa longa');
}

function settlePomodoro(preset, s, now) {
  const times = timesOf(preset);
  const timesKey = JSON.stringify(times);
  if ((s.timesKey ?? JSON.stringify(pomodoroTimes())) !== timesKey) {
    writeState(preset.id, { ...reset(), timesKey });
    return pomodoroAt(0, times);
  }
  const p = pomodoroAt(elapsed(s, now), times);
  const phaseKey = `${p.phase}:${p.index}`;
  if (s.phaseKey === phaseKey) return p;
  if (s.phaseKey !== undefined) alertUser(2, p.phase === 'focus' ? t('Hora de focar') : t('Hora da pausa'));
  writeState(preset.id, { ...s, phaseKey });
  return p;
}

function paintPomodoro(face, preset) {
  const p = settlePomodoro(preset, pomodoroState(preset.id), Date.now());
  const { value, sub } = faceParts(face);
  setText(value, formatClock(p.remainingMs));
  setText(sub, phaseLabel(p, timesOf(preset).cycle));
}

function pomodoroHold(preset, tile) {
  writeState(preset.id, reset());
  paintPomodoro(tile.querySelector('.widget-face'), preset);
  showToast(t('Zerado.'));
}

function openPomodoroPanel(host, preset) {
  host.classList.add('widget-col');
  const big = el('div', 'widget-big');
  const sub = el('div', 'widget-sub');
  const toggleBtn = el('button', 'btn-solid');
  const resetBtn = el('button', 'btn-ghost', t('ZERAR'));
  const skipBtn = el('button', 'btn-ghost', t('PULAR FASE'));
  const actions = el('div', 'widget-actions');
  actions.append(toggleBtn, resetBtn, skipBtn);

  const fields = {};
  const timesBox = el('div', 'pomodoro-times');
  for (const [key, label] of pomodoroFields()) {
    const input = el('input');
    input.type = 'number';
    input.inputMode = 'numeric';
    input.step = '1';
    input.min = String(POMODORO_LIMITS[key][0]);
    input.max = String(POMODORO_LIMITS[key][1]);
    input.setAttribute('aria-label', label);
    const field = el('label', 'widget-field', label);
    field.append(input);
    fields[key] = input;
    timesBox.append(field);
  }
  const saveTimesBtn = el('button', 'btn-solid', t('SALVAR TEMPOS'));
  const defaultTimesBtn = el('button', 'btn-ghost', t('VOLTAR AO PADRÃO'));
  const timesActions = el('div', 'widget-actions');
  timesActions.append(saveTimesBtn, defaultTimesBtn);
  const settings = el('details', 'pomodoro-settings');
  settings.append(el('summary', null, t('Ajustar tempos')), timesBox, timesActions);
  host.append(big, sub, actions, settings);

  const show = () => {
    const now = Date.now();
    const p = settlePomodoro(preset, pomodoroState(preset.id), now);
    const s = pomodoroState(preset.id);
    big.textContent = formatClock(p.remainingMs);
    sub.textContent = phaseLabel(p, timesOf(preset).cycle);
    toggleBtn.textContent = s.running ? t('PAUSAR') : t('INICIAR');
  };

  const fill = () => {
    const t = timesOf(preset);
    fields.focus.value = t.focus / MIN;
    fields.short.value = t.short / MIN;
    fields.long.value = t.long / MIN;
    fields.cycle.value = t.cycle;
  };

  const saveTimes = async (options) => {
    const changed = JSON.stringify(pomodoroTimes(options)) !== JSON.stringify(timesOf(preset));
    const before = pomodoroState(preset.id);
    const hadProgress = before.running || elapsed(before, Date.now()) > 0;
    try {
      await api(`/presets/${preset.id}`, { method: 'PUT', body: JSON.stringify({ widget: { ...presetNow(preset).widget, options } }) });
    } catch (e) {
      showToast(t('Erro salvando tempos: {erro}', { erro: e.message }), false);
      return;
    }
    const current = presetNow(preset);
    current.widget = { ...current.widget, options };
    refreshWidgetTiles();
    fill();
    show();
    showToast(changed && hadProgress ? t('Tempos salvos. O Pomodoro foi zerado.') : t('Tempos salvos.'));
  };

  saveTimesBtn.onclick = () => {
    const options = {};
    for (const [key] of pomodoroFields()) {
      const value = Number(fields[key].value);
      if (!isPomodoroValue(key, value)) {
        showToast(t('Use números inteiros dentro dos limites.'), false);
        return;
      }
      options[key] = value;
    }
    saveTimes(options);
  };
  defaultTimesBtn.onclick = () => saveTimes({});

  toggleBtn.onclick = () => {
    ensureAudio();
    const now = Date.now();
    const s = pomodoroState(preset.id);
    writeState(preset.id, { ...(s.running ? pause(s, now) : start(s, now)), phaseKey: s.phaseKey, timesKey: s.timesKey });
    show();
  };
  resetBtn.onclick = () => {
    writeState(preset.id, reset());
    show();
  };
  skipBtn.onclick = () => {
    const now = Date.now();
    const s = pomodoroState(preset.id);
    const p = pomodoroAt(elapsed(s, now), timesOf(preset));
    const next = { ...s, accumulated: s.accumulated + p.remainingMs };
    writeState(preset.id, next);
    settlePomodoro(preset, next, now);
    show();
  };

  fill();

  show();
  const timer = setInterval(() => {
    if (!document.hidden) show();
  }, PANEL_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'stopwatch',
  label: 'Cronômetro',
  icon: '⏱️',
  category: 'Tempo',
  description: 'Conta o tempo, com voltas',
  ...paintWidget(paintStopwatch),
  onTap: stopwatchTap,
  onHold: stopwatchHold,
  get holdHint() {
    return t('Segure para zerar');
  },
  openPanel: openStopwatchPanel,
});

registerWidget({
  type: 'timer',
  label: 'Timer',
  icon: '⏲️',
  category: 'Tempo',
  description: 'Contagem regressiva com alarme',
  onAdd: async () => ({ minutes: 5 }),
  ...paintWidget(paintTimer),
  onTap: timerTap,
  onHold: timerHold,
  get holdHint() {
    return t('Segure para zerar');
  },
  openPanel: openTimerPanel,
});

registerWidget({
  type: 'pomodoro',
  label: 'Pomodoro',
  icon: '🍅',
  category: 'Tempo',
  description: 'Foco e pausas no tempo que você escolher',
  ...paintWidget(paintPomodoro),
  onHold: pomodoroHold,
  get holdHint() {
    return t('Segure para zerar');
  },
  openPanel: openPomodoroPanel,
});
