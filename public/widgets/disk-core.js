import { dateLocale, t } from '../i18n.js';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
const LOW_PERCENT = 10;

const freePercent = (disk) => (disk.totalBytes > 0 ? (disk.freeBytes / disk.totalBytes) * 100 : 0);

export function formatBytes(bytes) {
  let n = bytes;
  let unit = 0;
  while (n >= 1024 && unit < UNITS.length - 1) {
    n /= 1024;
    unit++;
  }
  const maximumFractionDigits = n >= 10 || unit === 0 ? 0 : 1;
  return `${n.toLocaleString(dateLocale(), { maximumFractionDigits })} ${UNITS[unit]}`;
}

export function usedPercent(disk) {
  return Math.min(100, Math.max(0, Math.round(100 - freePercent(disk))));
}

export function isLow(disk) {
  return freePercent(disk) < LOW_PERCENT;
}

export function pickDisk(disks, preferred) {
  const chosen = disks.find((disk) => disk.drive === preferred);
  if (chosen) return chosen;
  const writable = disks.filter((disk) => disk.freeBytes > 0);
  return (writable.length ? writable : disks).reduce((least, disk) => (least === null || freePercent(disk) < freePercent(least) ? disk : least), null);
}

export function diskFace(disks, preferred) {
  const disk = pickDisk(disks, preferred);
  if (!disk) return null;
  return {
    value: disk.drive,
    sub: t('{livre} livres', { livre: formatBytes(disk.freeBytes) }),
    usedPercent: usedPercent(disk),
    low: isLow(disk),
  };
}
