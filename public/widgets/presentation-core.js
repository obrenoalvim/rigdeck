import { elapsed, formatClock } from './time-core.js';
import { t } from '../i18n.js';

export const MINUTES_MAX = 180;
export const MINUTES_STEP = 5;
const WARN_MS = 5 * 60000;
export const KEY_STALE_MS = 2000;

export function presentationMinutes(options) {
  const minutes = options?.minutes;
  return Number.isInteger(minutes) && minutes >= 0 && minutes <= MINUTES_MAX ? minutes : 0;
}

export function presentationAdjust(minutes, direction) {
  return Math.min(MINUTES_MAX, Math.max(0, minutes + direction * MINUTES_STEP));
}

export function presentationTime(state, minutes, now) {
  const spent = Math.max(0, elapsed(state, now));
  if (!minutes) return { value: formatClock(spent), sub: t('Decorrido'), warn: false, done: false };
  const left = Math.max(0, minutes * 60000 - spent);
  if (left === 0) return { value: formatClock(0), sub: t('Fim do tempo'), warn: false, done: true };
  return { value: formatClock(left), sub: t('Faltam'), warn: left <= WARN_MS, done: false };
}

export function createConfirmTap({ ms, onArm, onDisarm, onConfirm, schedule = setTimeout, cancel = clearTimeout }) {
  let armed = null;
  const disarm = () => {
    if (armed === null) return;
    cancel(armed);
    armed = null;
    onDisarm();
  };
  const tap = () => {
    if (armed === null) {
      armed = schedule(disarm, ms);
      onArm();
      return;
    }
    disarm();
    onConfirm();
  };
  return { tap, disarm };
}

export function createKeyQueue(send, onFail, now = Date.now) {
  let chain = Promise.resolve();
  return (key) => {
    const tappedAt = now();
    chain = chain
      .then(() => {
        if (now() - tappedAt > KEY_STALE_MS) throw new Error(t('O PC não respondeu a tempo.'));
        return send(key);
      })
      .catch((error) => onFail(key, error));
    return chain;
  };
}
