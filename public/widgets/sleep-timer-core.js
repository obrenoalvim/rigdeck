export const SLEEP_ACTIONS = ['shutdown', 'sleep', 'lock'];
export const SLEEP_PRESETS = [15, 30, 45, 60, 90, 120];
export const SLEEP_MIN = 1;
export const SLEEP_MAX = 720;
export const SLEEP_EXTRA_MIN = 15;

export function sleepMinutesOf(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= SLEEP_MIN && n <= SLEEP_MAX ? n : null;
}

export function sleepLeft(view, received, now) {
  return Math.max(0, view.dueIn - (now - received));
}

export function sleepMinutesLeft(ms) {
  return Math.ceil(ms / 60000);
}
