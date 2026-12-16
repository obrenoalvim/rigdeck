import { logError } from './log.js';

export type DeckEvent = { type: 'presets-changed' } | { type: 'profile-changed' } | { type: 'prefs-changed' } | { type: 'states'; states: Record<string, boolean> };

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
