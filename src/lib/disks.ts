import fs from 'node:fs';

export interface DiskInfo {
  drive: string;
  freeBytes: number;
  totalBytes: number;
}

interface StatsLike {
  blocks: number;
  bavail: number;
  bsize: number;
}

type StatFn = (path: string) => Promise<StatsLike>;

interface ReaderOptions {
  now?: () => number;
  timeoutMs?: number;
  cooldownMs?: number;
  cacheMs?: number;
}

const LETTERS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

export function createDiskReader(statfs: StatFn, { now = Date.now, timeoutMs = 2000, cooldownMs = 300_000, cacheMs = 30_000 }: ReaderOptions = {}) {
  const skipUntil = new Map<string, number>();
  let cache: { at: number; disks: DiskInfo[] } | null = null;
  let pending: Promise<DiskInfo[]> | null = null;

  const probe = async (letter: string): Promise<DiskInfo | null> => {
    const drive = `${letter}:`;
    if ((skipUntil.get(drive) ?? 0) > now()) return null;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
    });
    try {
      const stats = await Promise.race([statfs(`${drive}\\`), timeout]);
      if (stats === 'timeout') {
        skipUntil.set(drive, now() + cooldownMs);
        return null;
      }
      return { drive, freeBytes: stats.bavail * stats.bsize, totalBytes: stats.blocks * stats.bsize };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const scan = async () => (await Promise.all(LETTERS.map(probe))).filter((disk): disk is DiskInfo => disk !== null);

  return function readDisks(): Promise<DiskInfo[]> {
    if (cache && now() - cache.at < cacheMs) return Promise.resolve(cache.disks);
    pending ??= scan()
      .then((disks) => {
        cache = { at: now(), disks };
        return disks;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  };
}

export const readDisks = createDiskReader((path) => fs.promises.statfs(path));
