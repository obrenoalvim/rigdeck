import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { KeyedError } from './messages.js';
import { parseJsonArray } from './json-array.js';
import { runPsScript } from './ps-worker.js';

export const OUTBOX_LIST_MAX = 50;
export const OUTBOX_CONCURRENT = 3;
const SYSTEM_NAME = /^(desktop\.ini|thumbs\.db)$/i;

export interface OutboxFile {
  code: string;
  name: string;
  size: number;
  mtime: number;
}

export interface OpenedOutbox {
  fd: number;
  name: string;
  size: number;
}

export type ByteRange = { start: number; end: number } | 'invalid';

export class OutboxGoneError extends KeyedError {}

type ListVisible = (dir: string) => Promise<string[]>;

const visibleNames: ListVisible = async (dir) => parseJsonArray(await runPsScript('fast', 'list-outbox.ps1', { Dir: dir })) as string[];

let sending = 0;

export function codeOf(name: string, stat: { size: number; mtimeMs: number; ino: number }): string {
  return createHash('sha256').update([name, stat.size, stat.mtimeMs, stat.ino].join('\0')).digest('base64url').slice(0, 16);
}

export async function scanOutbox(dir: string, listVisible = visibleNames): Promise<OutboxFile[]> {
  fs.mkdirSync(dir, { recursive: true });
  const files: OutboxFile[] = [];
  for (const name of await listVisible(dir)) {
    if (name.startsWith('.') || SYSTEM_NAME.test(name)) continue;
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(path.join(dir, name));
    } catch {
      continue;
    }
    if (stat.isFile()) files.push({ code: codeOf(name, stat), name, size: stat.size, mtime: stat.mtimeMs });
  }
  return files.sort((a, b) => b.mtime - a.mtime);
}

export async function openOutbox(dir: string, code: string, listVisible = visibleNames): Promise<OpenedOutbox> {
  const gone = () => new OutboxGoneError('Arquivo não está mais na pasta, atualize a lista');
  const entry = (await scanOutbox(dir, listVisible)).find((file) => file.code === code);
  if (!entry) throw gone();
  let fd: number;
  try {
    fd = fs.openSync(path.join(dir, entry.name), 'r');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw gone();
    throw e;
  }
  const stat = fs.fstatSync(fd);
  if (!stat.isFile() || codeOf(entry.name, stat) !== code) {
    fs.closeSync(fd);
    throw gone();
  }
  return { fd, name: entry.name, size: stat.size };
}

export function rangeOf(header: string | undefined, size: number): ByteRange | undefined {
  if (header === undefined) return undefined;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return 'invalid';
  let start: number;
  let end: number;
  if (match[1] === '') {
    start = Math.max(size - Number(match[2]), 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}

export function attachmentOf(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const utf8 = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const head = 'attachment; filename="' + ascii + '"';
  return head + '; filename*=UTF-8\'\'' + utf8;
}

export function outboxBusy(): boolean {
  return sending >= OUTBOX_CONCURRENT;
}

export function takeOutboxSlot(): (() => void) | null {
  if (outboxBusy()) return null;
  sending++;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    sending--;
  };
}
