const LRCLIB_URL = 'https://lrclib.net/api';
const USER_AGENT = 'RigDeck';
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 500 * 1024;
const CACHE_MAX = 100;
const SAME_VERSION_S = 5;
const TITLE_NOISE = /\s*[([][^)\]]*(official|lyrics?|letra|video|audio|clipe|remaster|\bhd\b|4k)[^)\]]*[)\]]/gi;
const TITLE_FEAT = /\s*[([]?\b(?:feat|ft|featuring)\b.*$/i;

export interface Lyrics {
  synced: string | null;
  plain: string | null;
}

type Fetcher = (url: string) => Promise<Response>;

export interface LyricsDeps {
  fetcher?: Fetcher;
}

interface Track {
  duration?: unknown;
  syncedLyrics?: unknown;
  plainLyrics?: unknown;
}

export class LyricsUnavailable extends Error {}

const defaultFetcher: Fetcher = (url) => fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });

export function cleanTitle(title: string): string {
  const cleaned = title.replace(TITLE_NOISE, '').replace(TITLE_FEAT, '').trim();
  return cleaned || title;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);

function lyricsOf(track: Track): Lyrics | null {
  const synced = text(track.syncedLyrics);
  const plain = text(track.plainLyrics);
  return synced || plain ? { synced, plain } : null;
}

function bestMatch(list: unknown, duration: number, exactOnly: boolean): Lyrics | null {
  let best: { lyrics: Lyrics; gap: number } | null = null;
  for (const track of Array.isArray(list) ? (list as Track[]) : []) {
    const gap = Math.abs((typeof track.duration === 'number' ? track.duration : 0) - duration);
    const sameVersion = gap <= SAME_VERSION_S;
    const lyrics = lyricsOf(sameVersion ? track : { plainLyrics: track.plainLyrics });
    if (!lyrics || (exactOnly && !sameVersion)) continue;
    if (!best || gap < best.gap) best = { lyrics, gap };
  }
  return best?.lyrics ?? null;
}

async function getJson(fetcher: Fetcher, url: string): Promise<unknown> {
  try {
    const res = await fetcher(url);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`status ${res.status}`);
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) throw new Error('resposta grande demais');
    return JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch {
    throw new LyricsUnavailable();
  }
}

async function lookup(fetcher: Fetcher, title: string, artist: string, duration: number): Promise<Lyrics | null> {
  let found: Lyrics | null = null;
  if (artist) {
    const exact = await getJson(fetcher, `${LRCLIB_URL}/get?${new URLSearchParams({ track_name: title, artist_name: artist, duration: String(Math.round(duration)) })}`);
    found = exact ? lyricsOf(exact as Track) : null;
  }
  if (!found) {
    const query: Record<string, string> = artist ? { track_name: cleanTitle(title), artist_name: artist } : { track_name: cleanTitle(title) };
    found = bestMatch(await getJson(fetcher, `${LRCLIB_URL}/search?${new URLSearchParams(query)}`), duration, !artist);
  }
  if (!found && title.includes(' - ')) {
    found = bestMatch(await getJson(fetcher, `${LRCLIB_URL}/search?${new URLSearchParams({ q: cleanTitle(title).replace(' - ', ' ') })}`), duration, true);
  }
  return found;
}

export function createLyrics(deps: LyricsDeps = {}) {
  const fetcher = deps.fetcher ?? defaultFetcher;
  const cache = new Map<string, Promise<Lyrics | null>>();

  return {
    find(title: string, artist: string, duration: number): Promise<Lyrics | null> {
      const key = JSON.stringify([title, artist, duration]);
      const known = cache.get(key);
      if (known) return known;
      if (cache.size >= CACHE_MAX) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      const search = lookup(fetcher, title, artist, duration);
      cache.set(key, search);
      search.catch(() => {
        if (cache.get(key) === search) cache.delete(key);
      });
      return search;
    },
  };
}
