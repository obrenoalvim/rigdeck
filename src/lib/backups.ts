import fs from 'node:fs';
import path from 'node:path';
import { logError } from './log.js';
import type { Preset } from '../types.js';

const KEEP = 14;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.json$/;
const RESTORE_FILE = 'antes-de-restaurar.json';

export function isBackupDate(text: unknown): text is string {
  if (typeof text !== 'string' || !DATE.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export function localDate(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function backupDirOf(presetsFile: string): string {
  return path.join(path.dirname(presetsFile), 'backups', path.basename(presetsFile, '.json'));
}

export function backupFileOf(presetsFile: string, date: string): string {
  return path.join(backupDirOf(presetsFile), `${date}.json`);
}

export function backupDaily(presetsFile: string, date: string): void {
  if (!isBackupDate(date)) throw new Error('data inválida');
  if (!fs.existsSync(presetsFile)) return;
  const file = backupFileOf(presetsFile, date);
  try {
    if (fs.existsSync(file)) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(presetsFile, file);
    const old = fs
      .readdirSync(path.dirname(file))
      .filter((name) => DAY_FILE.test(name))
      .sort()
      .reverse()
      .slice(KEEP);
    for (const name of old) fs.rmSync(path.join(path.dirname(file), name));
  } catch (e) {
    logError('cópia diária dos botões falhou:', (e as Error).message);
  }
}

export function keepBeforeRestore(presetsFile: string): void {
  if (!fs.existsSync(presetsFile)) return;
  const dir = backupDirOf(presetsFile);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(presetsFile, path.join(dir, RESTORE_FILE));
}

export function readBackups(presetsFile: string): { date: string; buttons: number }[] {
  const dir = backupDirOf(presetsFile);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => DAY_FILE.test(name))
    .sort()
    .reverse()
    .flatMap((name) => {
      try {
        const items: Preset[] = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        return [{ date: name.slice(0, 10), buttons: items.filter((p) => p.kind !== 'folder').length }];
      } catch {
        return [];
      }
    });
}
