import { logError } from './log.js';
import type { ScheduleRun } from './schedule.js';
import type { SleepEvent } from './sleep-timer.js';

export type DeckEvent =
  | SleepEvent
  | { type: 'presets-changed' }
  | { type: 'profile-changed' }
  | { type: 'prefs-changed' }
  | { type: 'schedule-pause-changed'; paused: boolean }
  | ({ type: 'schedule-ran'; id: string; name: string } & ScheduleRun)
  | { type: 'states'; states: Record<string, boolean> }
  | { type: 'alt'; ids: string[] }
  | { type: 'approvals-changed' }
  | { type: 'approval-request' };

type Listener = (e: DeckEvent) => void;

const listeners = new Set<Listener>();

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emit(e: DeckEvent): void {
  for (const fn of listeners) {
    try {
      fn(e);
    } catch (err) {
      logError('evento falhou no listener:', (err as Error).message);
    }
  }
}

export function subscriberCount(): number {
  return listeners.size;
}
