import { registerWidget, openWidgetPanel } from './registry.js';
import { formatClock, elapsed, start, pause, reset, remaining, pomodoroAt, POMODORO } from './time-core.js';
import { showToast } from '../toast.js';

const MIN = 60000;
const LAPS_MAX = 20;
const DOUBLE_TAP_MS = 400;
const TIMER_CHOICES = [1, 3, 5, 10, 15, 30];
const PANEL_MS = 100;

const key = (id) => `rigdeck.widget.${id}`;

function readState(id, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key(id))) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeState(id, value) {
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

function ensureAudio() {
  audioCtx ??= new AudioContext();
  audioCtx.resume?.();
}

function beeps(count) {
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

function alertUser(beepCount, message) {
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
  setText(sub, s.running ? 'rodando' : ms === 0 ? 'parado' : 'segure p/ zerar');
}

function stopwatchHold(preset, tile) {
  writeState(preset.id, { ...reset(), laps: [] });
  paintStopwatch(tile.querySelector('.widget-face'), preset);
  showToast('Zerado.');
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
  const lapBtn = el('button', 'btn-ghost', 'VOLTA');
  const resetBtn = el('button', 'btn-ghost', 'ZERAR');
  const actions = el('div', 'widget-actions');
  actions.append(toggleBtn, lapBtn, resetBtn);
  const list = el('ol', 'widget-laps');
  host.append(big, actions, list);

  const renderLaps = (laps) => {
    list.replaceChildren(
      ...[...laps].reverse().map((ms, i) => el('li', null, `Volta ${laps.length - i} · ${formatClock(ms, { tenths: true })}`))
    );
  };
  const show = () => {
    const s = stopwatchState(preset.id);
    big.textContent = formatClock(elapsed(s, Date.now()), { tenths: true });
    toggleBtn.textContent = s.running ? 'PAUSAR' : 'INICIAR';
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
  alertUser(3, 'Tempo esgotado!');
  return done;
}

function paintTimer(face, preset) {
  const now = Date.now();
  const s = settleTimer(preset, timerState(preset), now);
  const { value, sub } = faceParts(face);
  setText(value, formatClock(remaining(s.minutes * MIN, s, now)));
  setText(sub, `de ${s.minutes} min`);
  setTileAlarm(face, s.alarm);
}

function timerHold(preset, tile) {
  writeState(preset.id, { ...reset(), minutes: timerState(preset).minutes, alarm: false });
  paintTimer(tile.querySelector('.widget-face'), preset);
  showToast('Zerado.');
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
  input.setAttribute('aria-label', 'Minutos');
  const field = el('label', 'widget-field', 'Minutos ');
  field.append(input);
  const toggleBtn = el('button', 'btn-solid');
  const resetBtn = el('button', 'btn-ghost', 'ZERAR');
  const actions = el('div', 'widget-actions');
  actions.append(toggleBtn, resetBtn);
  host.append(big, chips, field, actions);

  const show = () => {
    const now = Date.now();
    const s = settleTimer(preset, timerState(preset), now);
    big.textContent = formatClock(remaining(s.minutes * MIN, s, now));
    toggleBtn.textContent = s.running ? 'PAUSAR' : 'INICIAR';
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
      showToast('Use de 1 a 180 minutos.', false);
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

function phaseLabel(p) {
  if (p.phase === 'focus') return `Foco ${p.index + 1}/${POMODORO.cycle}`;
  return p.phase === 'short' ? 'Pausa' : 'Pausa longa';
}

function settlePomodoro(preset, s, now) {
  const p = pomodoroAt(elapsed(s, now));
  const phaseKey = `${p.phase}:${p.index}`;
  if (s.phaseKey === phaseKey) return p;
  if (s.phaseKey !== undefined) alertUser(2, p.phase === 'focus' ? 'Hora de focar' : 'Hora da pausa');
  writeState(preset.id, { ...s, phaseKey });
  return p;
}

function paintPomodoro(face, preset) {
  const p = settlePomodoro(preset, pomodoroState(preset.id), Date.now());
  const { value, sub } = faceParts(face);
  setText(value, formatClock(p.remainingMs));
  setText(sub, phaseLabel(p));
}

function pomodoroHold(preset, tile) {
  writeState(preset.id, reset());
  paintPomodoro(tile.querySelector('.widget-face'), preset);
  showToast('Zerado.');
}

function openPomodoroPanel(host, preset) {
  const big = el('div', 'widget-big');
  const sub = el('div', 'widget-sub');
  const toggleBtn = el('button', 'btn-solid');
  const resetBtn = el('button', 'btn-ghost', 'ZERAR');
  const skipBtn = el('button', 'btn-ghost', 'PULAR FASE');
  const actions = el('div', 'widget-actions');
  actions.append(toggleBtn, resetBtn, skipBtn);
  host.append(big, sub, actions);

  const show = () => {
    const now = Date.now();
    const s = pomodoroState(preset.id);
    const p = settlePomodoro(preset, s, now);
    big.textContent = formatClock(p.remainingMs);
    sub.textContent = phaseLabel(p);
    toggleBtn.textContent = s.running ? 'PAUSAR' : 'INICIAR';
  };

  toggleBtn.onclick = () => {
    ensureAudio();
    const now = Date.now();
    const s = pomodoroState(preset.id);
    writeState(preset.id, { ...(s.running ? pause(s, now) : start(s, now)), phaseKey: s.phaseKey });
    show();
  };
  resetBtn.onclick = () => {
    writeState(preset.id, reset());
    show();
  };
  skipBtn.onclick = () => {
    const now = Date.now();
    const s = pomodoroState(preset.id);
    const p = pomodoroAt(elapsed(s, now));
    const next = { ...s, accumulated: s.accumulated + p.remainingMs };
    writeState(preset.id, next);
    settlePomodoro(preset, next, now);
    show();
  };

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
  holdHint: 'Segure para zerar',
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
  holdHint: 'Segure para zerar',
  openPanel: openTimerPanel,
});

registerWidget({
  type: 'pomodoro',
  label: 'Pomodoro',
  icon: '🍅',
  category: 'Tempo',
  description: 'Foco de 25 min com pausas',
  ...paintWidget(paintPomodoro),
  onHold: pomodoroHold,
  holdHint: 'Segure para zerar',
  openPanel: openPomodoroPanel,
});
