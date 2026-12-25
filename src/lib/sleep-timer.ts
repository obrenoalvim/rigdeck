import type { StepResult } from '../types.js';
import { log, logError } from './log.js';

export const SLEEP_ACTIONS = ['shutdown', 'sleep', 'lock'] as const;
export type SleepAction = (typeof SLEEP_ACTIONS)[number];
export const SLEEP_MIN = 1;
export const SLEEP_MAX = 720;
export const SLEEP_EXTRA_MIN = 15;
const MIN_MS = 60_000;
const WARN_MS = 60_000;
const LATE_MS = 30_000;
const NOTICE_MS = 12 * 60 * MIN_MS;

export interface SleepView {
  action: SleepAction;
  dueIn: number;
  warning: boolean;
}

export interface SleepNotice {
  kind: 'ran' | 'missed';
  at?: number;
  ok?: boolean;
  error?: string;
}

export type SleepEvent = { type: 'sleep-timer'; timer: SleepView | null; notice?: SleepNotice } | { type: 'sleep-warn'; timer: SleepView };

export interface SleepDeps {
  run: (action: SleepAction) => Promise<StepResult>;
  emit: (event: SleepEvent) => void;
  wall?: () => number;
  mono?: () => number;
}

interface Timer {
  action: SleepAction;
  dueWall: number;
  dueMono: number;
  warned: boolean;
}

export function sleepRequestError(action: unknown, minutes: unknown): string | null {
  if (!SLEEP_ACTIONS.includes(action as SleepAction)) return 'ação inválida';
  const n = minutes as number;
  if (!Number.isInteger(n) || n < SLEEP_MIN || n > SLEEP_MAX) return 'tempo precisa ser de 1 a 720 minutos';
  return null;
}

export function createSleepTimer({ run, emit, wall = Date.now, mono = () => performance.now() }: SleepDeps) {
  let timer: Timer | null = null;
  let last: { action: SleepAction; at: number; ok: boolean; error?: string } | null = null;

  let missed: (SleepNotice & { at: number }) | null = null;
  const recentMissed = () => (missed && wall() - missed.at < NOTICE_MS ? missed : null);

  const view = (): SleepView | null => (timer ? { action: timer.action, dueIn: Math.max(0, timer.dueMono - mono()), warning: timer.warned } : null);

  return {
    view,
    last: () => last,
    missed: recentMissed,
    snapshot: (): SleepEvent => {
      const notice = recentMissed();
      return { type: 'sleep-timer', timer: view(), ...(notice && { notice }) };
    },
    start(action: SleepAction, minutes: number) {
      const replaced = view();
      missed = null;
      timer = { action, dueWall: wall() + minutes * MIN_MS, dueMono: mono() + minutes * MIN_MS, warned: false };
      const current = view();
      emit({ type: 'sleep-timer', timer: current });
      return { timer: current, replaced };
    },
    add() {
      if (!timer) return null;
      timer.dueWall += SLEEP_EXTRA_MIN * MIN_MS;
      timer.dueMono += SLEEP_EXTRA_MIN * MIN_MS;
      timer.warned = false;
      const current = view();
      emit({ type: 'sleep-timer', timer: current });
      return current;
    },
    cancel() {
      if (!timer) return false;
      timer = null;
      emit({ type: 'sleep-timer', timer: null });
      return true;
    },
    async tick() {
      const due = timer;
      if (!due) return;
      if (wall() - due.dueWall > LATE_MS || mono() - due.dueMono > LATE_MS) {
        timer = null;
        missed = { kind: 'missed', at: wall() };
        logError(`desligar depois: ${due.action} descartado, o prazo passou há mais de 30s`);
        emit({ type: 'sleep-timer', timer: null, notice: missed });
        return;
      }
      const left = due.dueMono - mono();
      if (left > 0) {
        if (!due.warned && left <= WARN_MS) {
          due.warned = true;
          emit({ type: 'sleep-warn', timer: view()! });
        }
        return;
      }
      timer = null;
      const result = await run(due.action).catch((e: Error) => ({ ok: false, error: e.message }) as StepResult);
      last = { action: due.action, at: wall(), ok: result.ok, error: result.error };
      if (result.ok) log(`desligar depois: ${due.action} executado`);
      else logError(`desligar depois: ${due.action} falhou:`, result.error);
      emit({ type: 'sleep-timer', timer: null, notice: { kind: 'ran', ok: result.ok, error: result.error } });
    },
  };
}
