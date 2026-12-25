import { runPsScript } from './ps-worker.js';

export interface BrightnessMonitor {
  index: number;
  name: string;
  level: number | null;
}

type Args = Record<string, string | number | boolean>;
type Runner = (args: Args) => Promise<string>;

export class BrightnessError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

const CACHE_MS = 10_000;
const NOT_ACCEPTED = 'Este monitor não aceita mudar o brilho pelo PC.';

interface Waiter {
  resolve: () => void;
  reject: (err: Error) => void;
}

interface Job {
  level: number;
  waiters: Waiter[];
}

export function createBrightness(run: Runner, now: () => number = Date.now) {
  let cache: { at: number; monitors: BrightnessMonitor[] } | null = null;
  let pending: Promise<BrightnessMonitor[]> | null = null;
  let generation = 0;
  const queue = new Map<number, Job>();
  let draining = false;

  function invalidate(): void {
    generation++;
    cache = null;
    pending = null;
  }

  function list(): Promise<BrightnessMonitor[]> {
    if (cache && now() - cache.at < CACHE_MS) return Promise.resolve(cache.monitors);
    if (pending) return pending;
    const started = generation;
    const read: Promise<BrightnessMonitor[]> = run({})
      .then((text) => {
        const monitors = JSON.parse(text) as BrightnessMonitor[];
        if (started === generation) cache = { at: now(), monitors };
        return monitors;
      })
      .finally(() => {
        if (pending === read) pending = null;
      });
    pending = read;
    return read;
  }

  async function drain(): Promise<void> {
    if (draining) return;
    draining = true;
    while (queue.size > 0) {
      const [index, job] = queue.entries().next().value!;
      queue.delete(index);
      try {
        await run({ Index: index, Level: job.level });
        invalidate();
        job.waiters.forEach((w) => w.resolve());
      } catch (err) {
        job.waiters.forEach((w) => w.reject(err as Error));
      }
    }
    draining = false;
  }

  function enqueue(index: number, level: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const job = queue.get(index);
      if (job) {
        job.level = level;
        job.waiters.push({ resolve, reject });
      } else {
        queue.set(index, { level, waiters: [{ resolve, reject }] });
      }
      void drain();
    });
  }

  async function setLevel(index: number, level: number): Promise<void> {
    const monitor = (await list()).find((m) => m.index === index);
    if (!monitor) throw new BrightnessError('monitor desconhecido', 400);
    if (monitor.level === null) throw new BrightnessError(NOT_ACCEPTED, 409);
    return enqueue(index, level);
  }

  return { list, setLevel };
}

export const brightness = createBrightness((args) => runPsScript('fast', 'brightness.ps1', args, 8000));
