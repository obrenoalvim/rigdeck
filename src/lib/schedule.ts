import type { Preset, Schedule, StepResult } from '../types.js';
import { errorBody, type MessageBody, type MessageVars } from './messages.js';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const TOLERANCE_MS = 60_000;
const NO_RUN_KINDS = ['folder', 'fs-folder', 'widget'];
const ERROR_MAX = 200;

export interface ScheduleRun {
  at: number;
  ok: boolean;
  error?: string;
  errorKey?: string;
  errorVars?: MessageVars;
}

function failureOf({ error, errorKey, errorVars }: MessageBody) {
  return { error: error.slice(0, ERROR_MAX), ...(errorKey && { errorKey, errorVars }) };
}

export function scheduleRunOf(results: StepResult[] | Error, at: number): ScheduleRun {
  if (results instanceof Error) return { at, ok: false, ...failureOf(errorBody(results)) };
  const failed = results.find((r) => !r.ok);
  if (!failed) return { at, ok: true };
  return failed.error ? { at, ok: false, ...failureOf({ ...failed, error: failed.error }) } : { at, ok: false };
}

export function isValidSchedule(value: unknown): value is Schedule {
  if (!value || typeof value !== 'object') return false;
  const { time, days } = value as Schedule;
  return (
    typeof time === 'string' &&
    TIME_RE.test(time) &&
    Array.isArray(days) &&
    days.length > 0 &&
    days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
    new Set(days).size === days.length
  );
}

export function hasPowerStep(preset: Partial<Preset>): boolean {
  return [...(preset.steps ?? []), ...(preset.altSteps ?? [])].some((step) => step.type === 'power');
}

export function withoutBadSchedule(preset: Preset): Preset {
  if (preset.schedule === undefined || preset.schedule === null) return preset;
  if (isValidSchedule(preset.schedule) && !hasPowerStep(preset)) return preset;
  const copy = { ...preset };
  delete copy.schedule;
  return copy;
}

export function dueNow(presets: Preset[], now: Date, last: Map<string, number>): Preset[] {
  const due: Preset[] = [];
  for (const preset of presets) {
    const schedule = preset.schedule;
    if (!isValidSchedule(schedule)) continue;
    if (NO_RUN_KINDS.includes(preset.kind ?? '')) continue;
    if (!preset.steps?.length || hasPowerStep(preset)) continue;
    if (!schedule.days.includes(now.getDay())) continue;
    const [hours, minutes] = schedule.time.split(':').map(Number);
    const start = new Date(now);
    start.setHours(hours, minutes, 0, 0);
    const startMs = start.getTime();
    const elapsed = now.getTime() - startMs;
    if (elapsed < 0 || elapsed >= TOLERANCE_MS) continue;
    if (last.get(preset.id) === startMs) continue;
    last.set(preset.id, startMs);
    due.push(preset);
  }
  return due;
}
