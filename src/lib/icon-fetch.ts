import fs from 'node:fs';
import { KeyedError } from './messages.js';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CACHE_DIR = process.env.ICON_CACHE_DIR ?? path.join(__dirname, '..', '..', 'icon-cache');
const INDEX_PATH = path.join(CACHE_DIR, 'index.json');
const HTTP_TIMEOUT_MS = 10_000;

type CacheIndex = Record<string, string | null>;

function ensureCacheDir(): void {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function loadIndex(): CacheIndex {
  ensureCacheDir();
  if (!fs.existsSync(INDEX_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveIndex(index: CacheIndex): void {
  ensureCacheDir();
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2));
}

export function cacheKeyFor(name: string, target?: string | null): string {
  return crypto.createHash('sha1').update(target || name).digest('hex');
}

function httpsGetJson<T>(url: string, redirectsLeft = 5): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https
      .get(url, { headers: { 'User-Agent': 'rigdeck' }, timeout: HTTP_TIMEOUT_MS }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new Error('redirect demais'));
          const nextUrl = new URL(res.headers.location, url).toString();
          return resolve(httpsGetJson(nextUrl, redirectsLeft - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new KeyedError('status {codigo}', { codigo: res.statusCode ?? 0 }));
        }
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
    req.on('timeout', () => req.destroy(new Error('tempo esgotado falando com a Steam')));
  });
}

function httpsDownload(url: string, destPath: string, redirectsLeft = 5): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = https
      .get(url, { headers: { 'User-Agent': 'rigdeck' }, timeout: HTTP_TIMEOUT_MS }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode ?? 0) && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new Error('redirect demais'));
          const nextUrl = new URL(res.headers.location, url).toString();
          return resolve(httpsDownload(nextUrl, destPath, redirectsLeft - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new KeyedError('status {codigo}', { codigo: res.statusCode ?? 0 }));
        }
        const file = fs.createWriteStream(destPath);
        res.pipe(file);
        file.on('finish', () => file.close(() => resolve()));
        file.on('error', reject);
      })
      .on('error', reject);
    req.on('timeout', () => req.destroy(new Error('tempo esgotado baixando o ícone')));
  });
}

async function searchAppId(name: string): Promise<number | undefined> {
  const search = await httpsGetJson<{ items?: Array<{ type: string; id: number }> }>(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&cc=us&l=en`
  );
  return search.items?.find((it) => it.type === 'app')?.id;
}

export async function lookupIcon(name: string, target?: string | null): Promise<string | null> {
  if (!name) return null;
  ensureCacheDir();
  const key = cacheKeyFor(name, target);
  const index = loadIndex();
  if (key in index) {
    return index[key] ? path.join(CACHE_DIR, index[key]!) : null;
  }

  try {
    const appId = /^steam:\/\/rungameid\/(\d{1,10})$/i.exec(target ?? '')?.[1] ?? (await searchAppId(name));
    if (!appId) {
      saveIndex({ ...loadIndex(), [key]: null });
      return null;
    }
    const fileName = `${key}.jpg`;
    const destPath = path.join(CACHE_DIR, fileName);
    await httpsDownload(`https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`, destPath).catch(async () => {
      const details = await httpsGetJson<Record<string, { data: { header_image: string } }>>(
        `https://store.steampowered.com/api/appdetails?filters=basic&appids=${appId}`
      );
      await httpsDownload(details[appId]!.data.header_image, destPath);
    });
    saveIndex({ ...loadIndex(), [key]: fileName });
    return destPath;
  } catch {
    return null;
  }
}
