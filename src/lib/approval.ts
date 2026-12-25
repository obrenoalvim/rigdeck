import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import { writeAtomic } from './presets-store.js';
import { logError } from './log.js';

export const APPROVAL_COOKIE = 'rigdeck_aparelho';
export const APPROVAL_PAGE = '/aprovacao.html';
export const APPROVAL_STATUS_URL = '/api/approval/status';
export const APPROVAL_INVITE_URL = '/api/approval/invite';
const OPEN_PATHS = [APPROVAL_PAGE, '/aprovacao.js', '/i18n.js', '/i18n-en.js', APPROVAL_STATUS_URL, APPROVAL_INVITE_URL];
const PENDING_MS = 10 * 60 * 1000;
const MAX_PENDING = 10;
const INVITE_MS = 5 * 60 * 1000;
const BAD_INVITE_LIMIT = 10;
const BAD_INVITE_WINDOW_MS = 10 * 60 * 1000;
const TOUCH_MS = 10 * 60 * 1000;
const COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

export interface Device {
  id: string;
  name: string;
  hash: string;
  createdAt: number;
  lastUsed: number;
}

interface Pending {
  id: string;
  name: string;
  code: string;
  hash: string;
  createdAt: number;
  refused: boolean;
}

interface ApprovalData {
  enabled: boolean;
  devices: Device[];
}

export interface Status {
  state: 'ok' | 'pending' | 'refused';
  code?: string;
  secret?: string;
  created?: boolean;
}

export function isLoopback(ip: string | undefined): boolean {
  return ip !== undefined && (ip === '::1' || /^(::ffff:)?127\./.test(ip));
}

export function isThisPc(socket: { remoteAddress?: string; localAddress?: string }): boolean {
  return isLoopback(socket.remoteAddress) || (socket.remoteAddress !== undefined && socket.remoteAddress === socket.localAddress);
}

export function cookieOf(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq !== -1 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

export function cookieLine(secret: string): string {
  return APPROVAL_COOKIE + '=' + secret + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + COOKIE_MAX_AGE;
}

export function deviceNameOf(ua: string): string {
  const kind = /Android|iPhone|iPad|iPod|Mobi/i.test(ua) ? 'Celular' : 'Computador';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'navegador';
  return `${kind} (${browser})`;
}

const hashSecret = (secret: string): string => createHash('sha256').update(secret).digest('hex');
const newSecret = (): string => randomBytes(32).toString('base64url');
const newCode = (): string => String(randomInt(10000)).padStart(4, '0');

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function isApprovalData(data: unknown): data is ApprovalData {
  const candidate = data as ApprovalData | null;
  return typeof candidate === 'object' && candidate !== null && typeof candidate.enabled === 'boolean' && Array.isArray(candidate.devices);
}

function isDevice(device: unknown): device is Device {
  const candidate = device as Device | null;
  return (
    typeof candidate === 'object' &&
    candidate !== null &&
    typeof candidate.id === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.hash === 'string' &&
    typeof candidate.createdAt === 'number' &&
    typeof candidate.lastUsed === 'number'
  );
}

function readData(file: string): ApprovalData {
  if (!fs.existsSync(file)) return { enabled: false, devices: [] };
  let data: unknown = null;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    data = null;
  }
  if (isApprovalData(data)) {
    const devices = data.devices.filter(isDevice);
    if (devices.length !== data.devices.length) logError(`aparelhos: ${data.devices.length - devices.length} item(ns) inválido(s) ignorado(s)`);
    return { enabled: data.enabled, devices };
  }
  logError('aparelhos: arquivo ilegível, só o PC entra até ele ser corrigido');
  return { enabled: true, devices: [] };
}

export function createApprovals(file: string, now: () => number = Date.now) {
  const data = readData(file);
  const pending = new Map<string, Pending>();
  const invites = new Map<string, number>();
  let badInvites: number[] = [];
  const streams = new Map<string, Set<() => void>>();

  const save = () => writeAtomic(file, JSON.stringify(data, null, 2));

  function passed(since: number, ms: number): boolean {
    const at = now();
    return at < since || at - since >= ms;
  }

  function prune(): void {
    for (const [hash, p] of pending) if (passed(p.createdAt, PENDING_MS)) pending.delete(hash);
  }

  function deviceFor(secret: string | undefined): Device | undefined {
    if (!secret) return undefined;
    const hash = hashSecret(secret);
    const device = data.devices.find((d) => sameHash(d.hash, hash));
    if (device && now() - device.lastUsed >= TOUCH_MS) {
      device.lastUsed = now();
      try {
        save();
      } catch (e) {
        logError('aparelhos: não deu para gravar o último uso:', (e as Error).message);
      }
    }
    return device;
  }

  function insertDevice(hash: string, name: string): void {
    const at = now();
    data.devices.push({ id: randomUUID(), name, hash, createdAt: at, lastUsed: at });
    try {
      save();
    } catch (e) {
      data.devices.pop();
      throw e;
    }
    pending.delete(hash);
  }

  function pendingById(id: string): Pending | undefined {
    prune();
    return [...pending.values()].find((p) => p.id === id);
  }

  function gate(thisPc: boolean, secret: string | undefined, path: string): { pass: boolean; device?: string } {
    if (thisPc) return { pass: true };
    const device = deviceFor(secret);
    if (device) return { pass: true, device: device.id };
    return { pass: !data.enabled || OPEN_PATHS.includes(path) };
  }

  function status(thisPc: boolean, secret: string | undefined, ua: string): Status | null {
    if (!data.enabled || thisPc || deviceFor(secret)) return { state: 'ok' };
    prune();
    const known = secret ? pending.get(hashSecret(secret)) : undefined;
    if (known) {
      known.createdAt = now();
      return { state: known.refused ? 'refused' : 'pending', code: known.code, created: false };
    }
    if (pendingList().length >= MAX_PENDING) return null;
    const next = newSecret();
    const entry: Pending = { id: randomUUID(), name: deviceNameOf(ua), code: newCode(), hash: hashSecret(next), createdAt: now(), refused: false };
    pending.set(entry.hash, entry);
    return { state: 'pending', code: entry.code, secret: next, created: true };
  }

  function trust(secret: string | undefined, ua: string): string {
    if (secret && deviceFor(secret)) return secret;
    const next = newSecret();
    insertDevice(hashSecret(next), deviceNameOf(ua));
    return next;
  }

  function createInvite(): string {
    for (const [hash, issued] of invites) if (passed(issued, INVITE_MS)) invites.delete(hash);
    const secret = randomBytes(32).toString('base64url');
    invites.set(hashSecret(secret), now());
    return secret;
  }

  function redeemInvite(secret: string, ua: string, current?: string): string | undefined {
    badInvites = badInvites.filter((when) => !passed(when, BAD_INVITE_WINDOW_MS));
    if (badInvites.length >= BAD_INVITE_LIMIT) return undefined;
    const hash = hashSecret(secret);
    const issued = invites.get(hash);
    invites.delete(hash);
    if (issued === undefined || passed(issued, INVITE_MS)) {
      badInvites.push(now());
      return undefined;
    }
    return trust(current, ua);
  }

  function setEnabled(on: boolean): void {
    const before = data.enabled;
    data.enabled = on;
    try {
      save();
    } catch (e) {
      data.enabled = before;
      throw e;
    }
    if (on) closeStreams('');
    else {
      pending.clear();
      invites.clear();
    }
  }

  function closeStreams(id: string): void {
    for (const close of streams.get(id) ?? []) close();
    streams.delete(id);
  }

  function approve(id: string): boolean {
    const p = pendingById(id);
    if (!p || p.refused) return false;
    insertDevice(p.hash, p.name);
    return true;
  }

  function refuse(id: string): boolean {
    const p = pendingById(id);
    if (!p || p.refused) return false;
    p.refused = true;
    return true;
  }

  function remove(id: string): boolean {
    const index = data.devices.findIndex((d) => d.id === id);
    if (index === -1) return false;
    const [device] = data.devices.splice(index, 1);
    try {
      save();
    } catch (e) {
      data.devices.splice(index, 0, device);
      throw e;
    }
    closeStreams(id);
    return true;
  }

  function track(id = '', close: () => void): () => void {
    const set = streams.get(id) ?? new Set<() => void>();
    set.add(close);
    streams.set(id, set);
    return () => {
      set.delete(close);
    };
  }

  function pendingList() {
    prune();
    return [...pending.values()].filter((p) => !p.refused).map(({ id, name, code, createdAt }) => ({ id, name, code, createdAt }));
  }

  function devicesList() {
    return data.devices.map(({ id, name, createdAt, lastUsed }) => ({ id, name, createdAt, lastUsed }));
  }

  return {
    enabled: () => data.enabled,
    setEnabled,
    gate,
    status,
    trust,
    createInvite,
    redeemInvite,
    approve,
    refuse,
    remove,
    track,
    pendingList,
    devicesList,
  };
}
