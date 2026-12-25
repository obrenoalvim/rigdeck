import { runPsScript } from './ps-worker.js';

export interface BatteryDevice {
  key: string;
  name: string;
  percent: number;
  charging: boolean;
}

export interface BatteryView {
  devices: BatteryDevice[];
  at: number;
}

type Runner = () => Promise<string>;

interface RawPc {
  percent: number | null;
  charging: boolean;
}

interface RawDevice {
  id: string;
  name: string | null;
  percent: number | null;
  connected: boolean;
}

interface RawBatteries {
  pc?: RawPc | null;
  devices?: RawDevice[] | RawDevice | null;
}

const CACHE_MS = 5 * 60 * 1000;
const KEEP_MS = 30 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const NAME_MAX = 40;
const FALLBACK_NAME = 'Aparelho Bluetooth';
const SERVICE_SUFFIX = /[\s(–-]*\b(hands-free|avrcp|a2dp|audio gateway|servi[cç]o|rfcomm|gatt|generic (access|attribute)|device information|sdp|hid)\b.*$/i;

function validPercent(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100 ? value : null;
}

export function cleanName(name: string | null): string {
  return Array.from((name ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').replace(SERVICE_SUFFIX, '').trim())
    .slice(0, NAME_MAX)
    .join('');
}

function addressOf(id: string): string {
  return /(?:DEV_|&0&|^BTHLEDEVICE\\[^\\]*_)([0-9A-F]{12})/i.exec(id)?.[1].toUpperCase() ?? id;
}

export function parseBatteries(text: string): BatteryDevice[] {
  if (!text.trim()) return [];
  const raw = JSON.parse(text) as RawBatteries;
  const devices: BatteryDevice[] = [];
  const pcPercent = validPercent(raw.pc?.percent);
  if (raw.pc && pcPercent !== null) devices.push({ key: 'pc', name: 'Notebook', percent: pcPercent, charging: raw.pc.charging === true });

  const groups = new Map<string, { name: string; percent: number | null; connected: boolean }>();
  for (const device of [raw.devices ?? []].flat()) {
    const key = addressOf(device.id);
    const group = groups.get(key) ?? { name: '', percent: null, connected: false };
    group.name ||= cleanName(device.name);
    group.percent ??= validPercent(device.percent);
    group.connected ||= device.connected === true;
    groups.set(key, group);
  }
  for (const [key, { name, percent, connected }] of groups) {
    if (connected && percent !== null) devices.push({ key, name: name || FALLBACK_NAME, percent, charging: false });
  }
  return devices.sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));
}

export function createBattery(run: Runner, now: () => number = Date.now) {
  let cache: BatteryView | null = null;
  let pending: Promise<BatteryView> | null = null;
  let retryAt = 0;
  let lastError = new Error('baterias indisponíveis');

  function keep(): BatteryView {
    if (cache && now() - cache.at < KEEP_MS) return cache;
    throw lastError;
  }

  async function refresh(): Promise<BatteryView> {
    try {
      cache = { devices: parseBatteries(await run()), at: now() };
      return cache;
    } catch (err) {
      lastError = err as Error;
      retryAt = now() + RETRY_MS;
      return keep();
    }
  }

  return function readBatteries(): Promise<BatteryView> {
    if (cache && now() - cache.at < CACHE_MS) return Promise.resolve(cache);
    if (pending) return pending;
    if (now() < retryAt) return Promise.resolve().then(keep);
    pending = refresh().finally(() => {
      pending = null;
    });
    return pending;
  };
}

export const readBatteries = createBattery(() => runPsScript('slow', 'get-batteries.ps1', {}, 20000));
