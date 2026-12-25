import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describeExes, pickDisplayName } from './friendly-names.js';
import { extractIcon } from './icons.js';
import { launch } from './launch.js';
import { logError } from './log.js';
import { runPsScript } from './ps-worker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WATCH_SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'notifications-watch.ps1');
const DATABASE = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');
const DISMISSED_FILE = process.env.DISMISSED_FILE ?? path.join(__dirname, '..', '..', 'dismissed-notifications.json');
const RESTART_MS = 30000;
const GONE_MS = 10000;
const MAX_MESSAGES = 5;
const SITE_NAMES: Record<string, string> = {
  'teams.microsoft.com': 'Microsoft Teams',
  'teams.cloud.microsoft': 'Microsoft Teams',
  'teams.live.com': 'Microsoft Teams',
  'web.whatsapp.com': 'WhatsApp',
  'mail.google.com': 'Gmail',
};
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const BROWSERS = ['brave', 'chrome', 'msedge', 'firefox', 'opera', 'vivaldi'];

interface WatchSnapshot {
  windows: { hwnd: number; title: string; exe: string | null }[];
  families: string[];
}

export interface Badge {
  appId: string;
  count: number | null;
}

export interface Message {
  title: string;
  body: string;
  at: number | null;
}

export interface Toast extends Message {
  appId: string;
  header: string;
  site: string;
}

export interface NotificationSource {
  id: string;
  name: string;
  count: number | null;
  messages: Message[];
  url?: string;
  hwnd?: number;
  appId?: string;
  exe?: string;
}

export interface Dismissal {
  count: number;
  at: number;
  seen: number;
}

export type Dismissals = Record<string, Dismissal>;

interface AppTile {
  name: string;
  icon: string;
}

export function parseBadge(payload: string): number | null {
  const value = /value="([^"]*)"/.exec(payload)?.[1] ?? 'none';
  if (/^\d+$/.test(value)) return Number(value);
  return value === 'none' || value === '' ? 0 : null;
}

function unescapeXml(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    if (hex || dec) {
      const code = parseInt(hex ?? dec, hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
    return ENTITIES[name] ?? all;
  });
}

export function parseToast(payload: string): Pick<Toast, 'title' | 'body' | 'header' | 'site'> {
  const texts = [...payload.matchAll(/<text\b([^>]*[^/>])?>([\s\S]*?)<\/text>/g)].map(([, attrs = '', text]) => ({
    attribution: attrs.includes('placement="attribution"'),
    text: unescapeXml(text).trim(),
  }));
  const [title = '', ...body] = texts.filter((t) => !t.attribution && t.text).map((t) => t.text);
  const attribution = texts.find((t) => t.attribution)?.text ?? '';
  return {
    title,
    body: body.join('\n'),
    header: unescapeXml(/<header\b[^>]*\btitle="([^"]*)"/.exec(payload)?.[1] ?? ''),
    site: /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(attribution) ? attribution.toLowerCase() : '',
  };
}

export function titleCount(title: string): number {
  return Number(/^\((\d{1,4})\+?\)\s/.exec(title)?.[1] ?? 0);
}

export function isBrowser(exe: string | null): boolean {
  return !!exe && BROWSERS.includes(path.win32.basename(exe, '.exe').toLowerCase());
}

function titleParts(title: string): string[] {
  return title
    .replace(/^\(\d{1,4}\+?\)\s+/, '')
    .replace(/ [-—] (Brave|Google Chrome|Mozilla Firefox|Opera|Vivaldi|Microsoft\W*Edge)$/, '')
    .split(/ [|/·•–—-] /)
    .map((part) => part.trim());
}

export function siteName(title: string): string {
  return titleParts(title).at(-1)!;
}

export function titleDetail(title: string, name: string): string {
  return titleParts(title)
    .filter((part) => part && part !== name)
    .join(' · ');
}

export function runningBadges(badges: Badge[], families: string[]): Badge[] {
  const running = new Set(families.map((f) => f.toLowerCase()));
  return badges.filter((b) => b.count !== 0 && (!b.appId.includes('!') || running.has(b.appId.split('!')[0].toLowerCase())));
}

export function mergeSources(sources: Omit<NotificationSource, 'id'>[]): NotificationSource[] {
  const byId = new Map<string, NotificationSource>();
  for (const source of sources) {
    const id = source.name.toLowerCase();
    const known = byId.get(id);
    byId.set(id, {
      id,
      name: known?.name ?? source.name,
      count: Math.max(known?.count ?? 0, source.count ?? 0) || null,
      messages: [...(known?.messages ?? []), ...source.messages].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)),
      url: known?.url ?? source.url,
      hwnd: known?.hwnd ?? source.hwnd,
      appId: known?.appId ?? source.appId,
      exe: known?.exe ?? source.exe,
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function dismissalOf(source: NotificationSource, now: number): Dismissal {
  return { count: source.count ?? 0, at: Math.max(0, ...source.messages.map((m) => m.at ?? 0)), seen: now };
}

export function updateDismissals(dismissals: Dismissals, sources: NotificationSource[], now: number): Dismissals {
  const byId = new Map(sources.map((s) => [s.id, s]));
  return Object.fromEntries(
    Object.entries(dismissals).flatMap(([id, d]) => {
      const source = byId.get(id);
      if (source) return [[id, { ...d, count: Math.min(d.count, source.count ?? 0), seen: now }]];
      return now - d.seen < GONE_MS ? [[id, d]] : [];
    })
  );
}

export function pendingSources(sources: NotificationSource[], dismissals: Dismissals): NotificationSource[] {
  return sources.flatMap((source) => {
    const d = dismissals[source.id];
    const messages = source.messages.filter((m) => m.at === null || m.at > (d?.at ?? 0));
    const fresh = messages.filter((m) => m.at !== null).length;
    if (d && !fresh && (source.count ?? 0) <= d.count) return [];
    return [{ ...source, count: Math.max(source.count ?? 0, fresh) || null, messages: messages.slice(0, MAX_MESSAGES) }];
  });
}

function loadDismissals(): Dismissals {
  if (!fs.existsSync(DISMISSED_FILE)) return {};
  try {
    const saved: Dismissals = JSON.parse(fs.readFileSync(DISMISSED_FILE, 'utf8'));
    return Object.fromEntries(Object.entries(saved).map(([id, d]) => [id, { ...d, seen: Date.now() }]));
  } catch (err) {
    logError('avisos fechados:', (err as Error).message);
    return {};
  }
}

function saveDismissals(next: Dismissals): void {
  const key = (d: Dismissals) => JSON.stringify(Object.entries(d).map(([id, { count, at }]) => [id, count, at]));
  const changed = key(next) !== key(dismissals);
  dismissals = next;
  if (changed) fs.writeFileSync(DISMISSED_FILE, JSON.stringify(next));
}

let dismissals = loadDismissals();
let snapshotReady = false;
let snapshot: WatchSnapshot = { windows: [], families: [] };
let watcher: ChildProcess | null = null;
let startedAt = 0;
let stored: { badges: Badge[]; toasts: Toast[] } = { badges: [], toasts: [] };
const known = new Map<string, NotificationSource>();
const tiles = new Map<string, Promise<AppTile | null>>();

function ensureWatcher(): void {
  if (watcher || Date.now() - startedAt < RESTART_MS) return;
  startedAt = Date.now();
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', WATCH_SCRIPT, '-ParentPid', String(process.pid)],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  watcher = child;
  child.stdout.setEncoding('utf8');
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    snapshot = JSON.parse(line);
    snapshotReady = true;
  });
  child.stderr.on('data', (chunk) => logError('notifications-watch:', String(chunk).trim()));
  const onEnd = () => {
    watcher = null;
    snapshotReady = false;
    snapshot = { windows: [], families: [] };
  };
  child.on('exit', onEnd);
  child.on('error', (err) => {
    logError('notifications-watch:', err.message);
    onEnd();
  });
}

function readStored(): typeof stored {
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(DATABASE, { readOnly: true });
    const rows = db
      .prepare(
        "select h.PrimaryId as appId, n.Type as type, n.Payload as payload, (n.ArrivalTime / 10000000 - 11644473600) * 1000 as at from Notification n join NotificationHandler h on h.RecordId = n.HandlerId where n.Type in ('badge', 'toast')"
      )
      .all() as unknown as { appId: string; type: string; payload: Uint8Array; at: number }[];
    const read = rows.map((r) => ({ ...r, payload: Buffer.from(r.payload).toString('utf8') }));
    stored = {
      badges: read.filter((r) => r.type === 'badge').map((r) => ({ appId: r.appId, count: parseBadge(r.payload) })),
      toasts: read.filter((r) => r.type === 'toast').map((r) => ({ appId: r.appId, at: r.at, ...parseToast(r.payload) })),
    };
  } catch (err) {
    logError('notificacoes do Windows:', (err as Error).message);
  } finally {
    db?.close();
  }
  return stored;
}

function appTile(args: Record<string, string>): Promise<AppTile | null> {
  const key = JSON.stringify(args);
  let tile = tiles.get(key);
  if (!tile) {
    tile = runPsScript('fast', 'get-app-tile.ps1', args).then((out) => JSON.parse(out) as AppTile | null);
    tile.catch(() => tiles.delete(key));
    tiles.set(key, tile);
  }
  return tile;
}

export async function listNotifications(): Promise<NotificationSource[]> {
  ensureWatcher();
  const { windows, families } = snapshot;
  const { badges, toasts } = readStored();
  const fromBadges = await Promise.all(
    runningBadges(badges, families).map(async ({ appId, count }) => {
      const tile = await appTile({ AppId: appId }).catch(() => null);
      return { name: tile?.name ?? appId, count, appId, messages: [] };
    })
  );
  const fromToasts = await Promise.all(
    toasts.map(async ({ appId, header, site, title, body, at }) => {
      const messages = [{ title, body, at }];
      if (site) return { name: SITE_NAMES[site] ?? site, count: null, url: `https://${site}`, messages };
      const tile = await appTile({ AppId: appId }).catch(() => null);
      return { name: tile?.name ?? (header || appId), count: null, appId: tile ? appId : undefined, messages };
    })
  );
  const descriptions = await describeExes(windows.map((w) => w.exe).filter((exe): exe is string => exe !== null));
  const fromWindows = windows.map(({ hwnd, title, exe }) => {
    const count = titleCount(title) || null;
    const site = count !== null && isBrowser(exe) ? siteName(title) : '';
    const program = exe ? pickDisplayName(descriptions.get(exe), path.win32.basename(exe, '.exe')) : title;
    const name = site && site.length <= 40 ? site : program;
    const detail = titleDetail(title, name);
    return { name, count, hwnd, exe: exe ?? undefined, messages: detail ? [{ title: detail, body: '', at: null }] : [] };
  });
  const sources = mergeSources([...fromBadges, ...fromToasts, ...fromWindows]);
  for (const source of sources) known.set(source.id, source);
  if (snapshotReady) saveDismissals(updateDismissals(dismissals, sources, Date.now()));
  return pendingSources(sources, dismissals);
}

export function dismissNotification(id: string): boolean {
  const source = known.get(id);
  if (!source) return false;
  saveDismissals({ ...dismissals, [id]: dismissalOf(source, Date.now()) });
  return true;
}

export async function notificationIcon(id: string): Promise<Buffer | null> {
  const source = known.get(id);
  if (!source) return null;
  const tile = await appTile(source.appId ? { AppId: source.appId } : { Name: source.name }).catch(() => null);
  if (tile) return Buffer.from(tile.icon, 'base64');
  return source.exe ? extractIcon(source.exe) : null;
}

export async function openNotification(id: string): Promise<boolean> {
  const source = known.get(id);
  if (!source) return false;
  if (source.hwnd) await runPsScript('fast', 'focus-window.ps1', { Hwnd: source.hwnd });
  else if (source.url) launch(source.url);
  else if (source.appId) launch(`shell:AppsFolder\\${source.appId}`);
  else return false;
  return true;
}
