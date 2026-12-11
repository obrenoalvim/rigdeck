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
  return tenths ? `${base},${Math.floor((ms % 1000) / 100)}` : base;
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

export const POMODORO = { focus: 25 * 60000, short: 5 * 60000, long: 15 * 60000, cycle: 4 };

export function pomodoroAt(totalElapsedMs) {
  const { focus, short, long, cycle } = POMODORO;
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
