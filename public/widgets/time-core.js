import { dateLocale } from '../i18n.js';

export function formatClock(ms, { tenths = false } = {}) {
  const totalSec = Math.floor(ms / 1000);
  if (ms >= 3600000) {
    const h = Math.floor(totalSec / 3600);
    const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const s = String(totalSec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  const base = `${m}:${s}`;
  return tenths ? `${base}${dateLocale() === 'en-US' ? '.' : ','}${Math.floor((ms % 1000) / 100)}` : base;
}

export function elapsed(state, now) {
  return state.accumulated + (state.running ? now - state.startedAt : 0);
}

export function start(state, now) {
  if (state.running) return state;
  return { running: true, startedAt: now, accumulated: state.accumulated };
}

export function pause(state, now) {
  if (!state.running) return state;
  return { running: false, startedAt: null, accumulated: elapsed(state, now) };
}

export function reset() {
  return { running: false, startedAt: null, accumulated: 0 };
}

export function remaining(durationMs, state, now) {
  return Math.max(0, durationMs - elapsed(state, now));
}

const MIN = 60000;
const POMODORO_DEFAULT = { focus: 25, short: 5, long: 15, cycle: 4 };
export const POMODORO_LIMITS = { focus: [1, 120], short: [1, 60], long: [1, 120], cycle: [2, 8] };

export function isPomodoroValue(key, value) {
  const [min, max] = POMODORO_LIMITS[key];
  return Number.isInteger(value) && value >= min && value <= max;
}

export function pomodoroTimes(options) {
  const pick = (key) => (isPomodoroValue(key, options?.[key]) ? options[key] : POMODORO_DEFAULT[key]);
  return { focus: pick('focus') * MIN, short: pick('short') * MIN, long: pick('long') * MIN, cycle: pick('cycle') };
}

export function pomodoroAt(totalElapsedMs, { focus, short, long, cycle } = pomodoroTimes()) {
  const cycleMs = cycle * focus + (cycle - 1) * short + long;
  let t = totalElapsedMs % cycleMs;
  for (let i = 0; i < cycle; i++) {
    if (t < focus) return { phase: 'focus', index: i, remainingMs: focus - t };
    t -= focus;
    if (i < cycle - 1) {
      if (t < short) return { phase: 'short', index: i, remainingMs: short - t };
      t -= short;
    }
  }
  return { phase: 'long', index: cycle - 1, remainingMs: long - t };
}
