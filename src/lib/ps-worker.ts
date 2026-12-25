import { spawn, type ChildProcess } from 'node:child_process';
import { KeyedError } from './messages.js';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'ps-worker.ps1');
const IDLE_MS = 5 * 60 * 1000;
const SHARED_READS = new Set(['get-foreground-process.ps1', 'get-now-playing.ps1']);

export type Lane = 'fast' | 'launch' | 'slow';

type PsQueue = (request: Record<string, unknown>, timeoutMs: number) => Promise<string>;

interface Call {
  id: number;
  request: Record<string, unknown>;
  timeoutMs: number;
  resolve: (line: string) => void;
  reject: (err: Error) => void;
}

interface Active extends Call {
  proc: ChildProcess;
  timer?: NodeJS.Timeout;
}

const inFlight = new Map<string, Promise<string>>();

function spawnWorker(): ChildProcess {
  return spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', WORKER_SCRIPT], {
    windowsHide: true,
  });
}

export function createPsQueue(spawnProc: () => ChildProcess): PsQueue {
  const queue: Call[] = [];
  let proc: ChildProcess | undefined;
  let active: Active | undefined;
  let idle: NodeJS.Timeout | undefined;
  let nextId = 1;

  function release(call: Active): void {
    clearTimeout(call.timer);
    active = undefined;
  }

  function stop(): void {
    const old = proc;
    proc = undefined;
    old?.kill();
  }

  function attach(p: ChildProcess): void {
    p.stdout!.setEncoding('utf8');
    p.stdin!.setDefaultEncoding('utf8');
    readline.createInterface({ input: p.stdout! }).on('line', (line) => {
      const call = active;
      if (!call || call.proc !== p) return;
      let id: number;
      try {
        id = JSON.parse(line).id;
      } catch {
        return;
      }
      if (id !== call.id) return;
      release(call);
      call.resolve(line);
      next();
    });
    const gone = (err?: Error) => {
      if (proc === p) proc = undefined;
      const call = active;
      if (!call || call.proc !== p) return;
      release(call);
      call.reject(err ?? new Error('processo do PowerShell encerrou'));
      next();
    };
    p.on('exit', () => gone());
    p.on('error', gone);
    p.stdin!.on('error', (err) => {
      p.kill();
      gone(err);
    });
  }

  function next(): void {
    if (active) return;
    if (queue.length === 0) {
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (!active && queue.length === 0) stop();
      }, IDLE_MS);
      idle.unref();
      return;
    }
    const call = queue.shift()!;
    if (!proc) {
      proc = spawnProc();
      attach(proc);
    }
    const current: Active = { ...call, proc };
    active = current;
    current.timer = setTimeout(() => {
      release(current);
      stop();
      call.reject(new KeyedError('PowerShell nao respondeu em {segundos}s', { segundos: call.timeoutMs / 1000 }));
      next();
    }, call.timeoutMs);
    proc.stdin!.write(`${JSON.stringify({ id: call.id, ...call.request })}\n`);
  }

  return (request, timeoutMs) => {
    clearTimeout(idle);
    return new Promise((resolve, reject) => {
      queue.push({ id: nextId++, request, timeoutMs, resolve, reject });
      next();
    });
  };
}

const queues: Record<Lane, PsQueue> = {
  fast: createPsQueue(spawnWorker),
  launch: createPsQueue(spawnWorker),
  slow: createPsQueue(spawnWorker),
};

export function callPsWorker(lane: Lane, request: Record<string, unknown>, timeoutMs = 10000): Promise<string> {
  return queues[lane](request, timeoutMs);
}

function runScript(
  lane: Lane,
  script: string,
  args: Record<string, string | number | boolean>,
  timeoutMs: number
): Promise<string> {
  return callPsWorker(lane, { op: 'script', script, args }, timeoutMs).then((line) => {
    const result = JSON.parse(line);
    if (!result.ok) throw new Error(result.error || 'falha no script');
    return String(result.stdout ?? '');
  });
}

export function runPsScript(
  lane: Lane,
  script: string,
  args: Record<string, string | number | boolean> = {},
  timeoutMs = 10000
): Promise<string> {
  if (!SHARED_READS.has(script)) return runScript(lane, script, args, timeoutMs);
  const key = JSON.stringify([lane, script, args]);
  const shared = inFlight.get(key);
  if (shared) return shared;
  const pending = runScript(lane, script, args, timeoutMs);
  inFlight.set(key, pending);
  const forget = () => inFlight.delete(key);
  pending.then(forget, forget);
  return pending;
}
