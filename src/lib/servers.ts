import { PROTECTED_PROCESSES } from './apps.js';
import { isLoopback } from './approval.js';
import { killByPid } from './executor.js';
import { launch } from './launch.js';
import { runPsScript } from './ps-worker.js';

export const SERVERS_MIN_PORT = 1024;
const CACHE_MS = 2_000;
const KEEP_MS = 60_000;
const RUNTIME = /^(node|bun|deno|python|php|ruby|dotnet|java)[\dw.]*$/i;
const PROGRAM_DIRS = ['ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'LOCALAPPDATA', 'APPDATA'].flatMap((name) => process.env[name] ?? []);

export interface Listener {
  port: number;
  address: string;
  pid: number;
  name: string;
  started: string | null;
  path: string | null;
  user: string | null;
  session: number | null;
}

export interface Scan {
  me: { user: string | null; session: number | null };
  windows: string | null;
  ancestors: number[];
  listeners: Listener[];
}

export interface ServerRow {
  port: number;
  pid: number;
  name: string;
  started: string | null;
  network: boolean;
  closable: boolean;
}

export interface Reading {
  scan: Scan;
  at: number;
  failed: boolean;
}

export interface KillRequest {
  port: number;
  pid: number;
  started: string;
}

interface RawScan {
  me?: { user?: string | null; session?: number | null } | null;
  windows?: string | null;
  ancestors?: number[] | number | null;
  listeners?: Partial<Listener>[] | Partial<Listener> | null;
}

const EMPTY_SCAN: Scan = { me: { user: null, session: null }, windows: null, ancestors: [], listeners: [] };

function validListener(l: Partial<Listener>): l is Listener {
  return (
    Number.isInteger(l.port) &&
    Number.isInteger(l.pid) &&
    typeof l.address === 'string' &&
    typeof l.name === 'string' &&
    (l.started == null || typeof l.started === 'string')
  );
}

export function parseScan(text: string): Scan {
  if (!text.trim()) return EMPTY_SCAN;
  const raw = JSON.parse(text) as RawScan;
  return {
    me: { user: raw.me?.user ?? null, session: raw.me?.session ?? null },
    windows: raw.windows ?? null,
    ancestors: [raw.ancestors ?? []].flat() as number[],
    listeners: [raw.listeners ?? []].flat().filter(validListener).map((l) => ({
      ...l,
      started: l.started ?? null,
      path: l.path ?? null,
      user: l.user ?? null,
      session: l.session ?? null,
    })),
  };
}

function inWindows(path: string | null, windows: string | null): boolean {
  if (!path || !windows) return false;
  return path.toLowerCase().startsWith(`${windows.toLowerCase()}\\`);
}

function ownedHere(listener: Listener, scan: Scan): boolean {
  return scan.me.user !== null && listener.started !== null && listener.user === scan.me.user && listener.session === scan.me.session;
}

export function isDevProgram(name: string, exe: string | null, programs: string[]): boolean {
  if (RUNTIME.test(name)) return true;
  if (!exe) return false;
  const lower = exe.toLowerCase();
  return !lower.includes('\\steamapps\\') && !programs.some((dir) => lower.startsWith(`${dir.toLowerCase()}\\`));
}

function isUserServer(listener: Listener, scan: Scan, programs: string[]): boolean {
  return (
    ownedHere(listener, scan) &&
    listener.port >= SERVERS_MIN_PORT &&
    !inWindows(listener.path, scan.windows) &&
    isDevProgram(listener.name, listener.path, programs)
  );
}

function closable(listener: Listener, scan: Scan): boolean {
  return (
    ownedHere(listener, scan) &&
    listener.path !== null &&
    !inWindows(listener.path, scan.windows) &&
    !PROTECTED_PROCESSES.includes(listener.name.toLowerCase()) &&
    !scan.ancestors.includes(listener.pid)
  );
}

export function serverRows(scan: Scan, all: boolean, programs = PROGRAM_DIRS): ServerRow[] {
  const byKey = new Map<string, { listener: Listener; network: boolean }>();
  for (const listener of scan.listeners) {
    const key = `${listener.pid}:${listener.port}`;
    const entry = byKey.get(key) ?? { listener, network: false };
    entry.network ||= !isLoopback(listener.address);
    byKey.set(key, entry);
  }
  return [...byKey.values()]
    .filter(({ listener }) => all || isUserServer(listener, scan, programs))
    .map(({ listener, network }) => ({
      port: listener.port,
      pid: listener.pid,
      name: listener.name,
      started: listener.started,
      network,
      closable: closable(listener, scan),
    }))
    .sort((a, b) => a.port - b.port || a.pid - b.pid);
}

export function parseKill(body: unknown): KillRequest | null {
  const { port, pid, started } = (body ?? {}) as Partial<Record<keyof KillRequest, unknown>>;
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid < 1) return null;
  if (typeof started !== 'string' || !/^\d{1,30}$/.test(started)) return null;
  return { port, pid, started };
}

export function checkKill(scan: Scan, req: KillRequest): { ok: true; name: string } | { ok: false; status: number; error: string } {
  const listener = scan.listeners.find((l) => l.pid === req.pid && l.port === req.port);
  if (!listener) return { ok: false, status: 409, error: 'esse servidor não está mais aberto, a lista foi atualizada' };
  if (listener.started !== req.started) return { ok: false, status: 409, error: 'o programa mudou desde a leitura, a lista foi atualizada' };
  if (!closable(listener, scan)) return { ok: false, status: 403, error: 'processo protegido, nada foi encerrado' };
  return { ok: true, name: listener.name };
}

export function createServersReader(run: () => Promise<string>, now: () => number = Date.now) {
  let cache: Reading | null = null;
  let pending: Promise<Reading> | null = null;
  let generation = 0;

  async function refresh(): Promise<Reading> {
    const started = generation;
    try {
      const reading = { scan: parseScan(await run()), at: now(), failed: false };
      if (started === generation) cache = reading;
      return reading;
    } catch (err) {
      if (cache && now() - cache.at < KEEP_MS) return { ...cache, failed: true };
      throw err;
    }
  }

  return {
    read(maxAgeMs = CACHE_MS): Promise<Reading> {
      if (cache && now() - cache.at < maxAgeMs) return Promise.resolve(cache);
      if (pending) return pending;
      const current: Promise<Reading> = refresh().finally(() => {
        if (pending === current) pending = null;
      });
      pending = current;
      return current;
    },
    forget(): void {
      generation++;
      cache = null;
      pending = null;
    },
  };
}

export const serversDeps = {
  reader: createServersReader(() => runPsScript('slow', 'get-listening-ports.ps1', { Self: process.pid }, 20000)),
  kill: killByPid,
  open: (url: string): void => launch(url, true),
};
