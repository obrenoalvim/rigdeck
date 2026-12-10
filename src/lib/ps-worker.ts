import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'ps-worker.ps1');
const IDLE_MS = 5 * 60 * 1000;

export type Lane = 'fast' | 'launch';

interface PendingCall {
  proc: ChildProcess;
  resolve: (line: string) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface Worker {
  proc: ChildProcess;
  idle?: NodeJS.Timeout;
}

const workers = new Map<Lane, Worker>();
const pendingCalls = new Map<number, PendingCall>();
let nextCallId = 1;

function failCallsOf(proc: ChildProcess, err: Error): void {
  for (const [id, call] of pendingCalls) {
    if (call.proc !== proc) continue;
    clearTimeout(call.timer);
    pendingCalls.delete(id);
    call.reject(err);
  }
}

function stopWorker(lane: Lane, proc: ChildProcess): void {
  if (workers.get(lane)?.proc === proc) workers.delete(lane);
  proc.kill();
}

function getWorker(lane: Lane): Worker {
  const existing = workers.get(lane);
  if (existing) return existing;
  const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', WORKER_SCRIPT], {
    windowsHide: true,
  });
  proc.stdout!.setEncoding('utf8');
  proc.stdin!.setDefaultEncoding('utf8');
  readline.createInterface({ input: proc.stdout! }).on('line', (line) => {
    let id: number;
    try {
      id = JSON.parse(line).id;
    } catch {
      return;
    }
    const call = pendingCalls.get(id);
    if (!call) return;
    pendingCalls.delete(id);
    clearTimeout(call.timer);
    call.resolve(line);
  });
  const onEnd = (err?: Error) => {
    if (workers.get(lane)?.proc === proc) workers.delete(lane);
    failCallsOf(proc, err ?? new Error('processo do PowerShell encerrou'));
  };
  proc.on('exit', () => onEnd());
  proc.on('error', onEnd);
  const worker: Worker = { proc };
  workers.set(lane, worker);
  return worker;
}

export function callPsWorker(lane: Lane, request: Record<string, unknown>, timeoutMs = 10000): Promise<string> {
  const worker = getWorker(lane);
  const { proc } = worker;
  clearTimeout(worker.idle);
  worker.idle = setTimeout(() => stopWorker(lane, proc), IDLE_MS);
  return new Promise((resolve, reject) => {
    const id = nextCallId++;
    const timer = setTimeout(() => {
      pendingCalls.delete(id);
      reject(new Error(`PowerShell nao respondeu em ${timeoutMs / 1000}s`));
      stopWorker(lane, proc);
    }, timeoutMs);
    pendingCalls.set(id, { proc, resolve, reject, timer });
    proc.stdin!.write(`${JSON.stringify({ id, ...request })}\n`);
  });
}

export async function runPsScript(
  lane: Lane,
  script: string,
  args: Record<string, string | number | boolean> = {},
  timeoutMs = 10000
): Promise<string> {
  const result = JSON.parse(await callPsWorker(lane, { op: 'script', script, args }, timeoutMs));
  if (!result.ok) throw new Error(result.error || 'falha no script');
  return String(result.stdout ?? '');
}
