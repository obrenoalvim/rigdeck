import { bodyOf, type MessageBody } from './messages.js';

export const UPTIME_HISTORY = 20;
export const UPTIME_NAME_MAX = 30;
const AUTO_GAP_MS = 60_000;
const MANUAL_GAP_MS = 5_000;
const TIMEOUT_MS = 8_000;
const RETRY_MS = 3_000;
const MAX_REDIRECTS = 5;

export type UptimeState = 'up' | 'error' | 'down';

export interface Probe {
  state: UptimeState;
  ms: number | null;
  code: number | null;
  reason: string | null;
  at: number;
}

export interface UptimeView extends Probe {
  since: number;
  now: number;
  history: Probe[];
}

export type Fetcher = (url: string, signal: AbortSignal) => Promise<Response>;

class TooManyRedirects extends Error {}

export const fetchGet: Fetcher = (url, signal) => fetch(url, { method: 'GET', redirect: 'manual', signal });

export function validAddress(text: unknown): boolean {
  if (typeof text !== 'string' || text.length > 2000) return false;
  try {
    const url = new URL(text);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname !== '' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function uptimeError(widget: { type?: string; options?: Record<string, unknown> } | undefined): string | MessageBody | null {
  if (widget?.type !== 'uptime') return null;
  if (!validAddress(widget.options?.address)) return 'endereço do site inválido, use http ou https, sem usuário e senha';
  const name = widget.options?.name;
  if (name !== undefined && name !== null && (typeof name !== 'string' || name.length > UPTIME_NAME_MAX)) {
    return bodyOf('nome do site passa de {total} caracteres', { total: UPTIME_NAME_MAX });
  }
  return null;
}

export function reasonOf(err: unknown, timedOut: boolean): string {
  if (timedOut) return 'demorou demais';
  if (err instanceof TooManyRedirects) return 'redirecionamentos demais';
  const cause = (err as { cause?: { code?: string } } | null)?.cause;
  const code = cause?.code ?? '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'endereço não existe';
  if (/CERT|TLS|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) return 'certificado inválido';
  return 'sem resposta';
}

export async function followRedirects(url: string, fetcher: Fetcher, signal: AbortSignal): Promise<Response> {
  let current = url;
  for (let hop = 0; ; hop++) {
    const res = await fetcher(current, signal);
    const location = res.headers.get('location');
    if (res.status < 300 || res.status > 399 || !location) return res;
    res.body?.cancel().catch(() => {});
    if (hop === MAX_REDIRECTS) throw new TooManyRedirects();
    current = new URL(location, current).toString();
  }
}

export async function probe(address: string, fetcher: Fetcher, now: () => number): Promise<Probe> {
  const started = now();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  try {
    const res = await followRedirects(address, fetcher, controller.signal);
    res.body?.cancel().catch(() => {});
    return { state: res.status < 400 ? 'up' : 'error', ms: now() - started, code: res.status, reason: null, at: now() };
  } catch (err) {
    return { state: 'down', ms: null, code: null, reason: reasonOf(err, timedOut), at: now() };
  } finally {
    clearTimeout(timer);
  }
}

interface Entry {
  last: Probe | null;
  since: number;
  checkedAt: number;
  history: Probe[];
  pending: Promise<void> | null;
}

export interface UptimeDeps {
  fetcher?: Fetcher;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

export function createUptime(deps: UptimeDeps = {}) {
  const fetcher = deps.fetcher ?? fetchGet;
  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const entries = new Map<string, Entry>();

  const entryOf = (address: string): Entry => {
    let entry = entries.get(address);
    if (!entry) {
      entry = { last: null, since: 0, checkedAt: 0, history: [], pending: null };
      entries.set(address, entry);
    }
    return entry;
  };

  async function run(address: string, entry: Entry): Promise<void> {
    let result = await probe(address, fetcher, now);
    if (result.state === 'down') {
      await wait(RETRY_MS);
      result = await probe(address, fetcher, now);
    }
    if (entry.last?.state !== result.state) entry.since = result.at;
    entry.last = result;
    entry.checkedAt = now();
    entry.history = [...entry.history, result].slice(-UPTIME_HISTORY);
  }

  return {
    check(address: string, manual = false): Promise<void> {
      const entry = entryOf(address);
      if (entry.pending) return entry.pending;
      const gap = manual ? MANUAL_GAP_MS : AUTO_GAP_MS;
      if (entry.last && now() - entry.checkedAt < gap) return Promise.resolve();
      entry.pending = run(address, entry).finally(() => {
        entry.pending = null;
      });
      return entry.pending;
    },
    view(address: string): UptimeView | null {
      const entry = entries.get(address);
      if (!entry?.last) return null;
      return { ...entry.last, since: entry.since, now: now(), history: entry.history };
    },
  };
}
