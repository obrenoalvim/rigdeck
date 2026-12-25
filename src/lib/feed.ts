import { createHash } from 'node:crypto';
import { fetchGet, followRedirects, reasonOf, validAddress, type Fetcher } from './uptime.js';
import { KeyedError, bodyOf, errorBody, type MessageBody, type MessageVars } from './messages.js';

export const FEED_ITEMS = 30;
export const FEED_TITLE_MAX = 200;
export const FEED_BYTES_MAX = 2 * 1024 * 1024;
export const FEED_NAME_MAX = 30;
const AUTO_GAP_MS = 10 * 60_000;
const MANUAL_GAP_MS = 30_000;
const TIMEOUT_MS = 8_000;
const TEXT_BYTES_MAX = 10_000;
const MARKUP = /<\/?[a-zA-Z!][^<>]*>/g;

export interface FeedItem {
  key: string;
  title: string;
  link: string | null;
  date: number | null;
}

export interface FeedData {
  title: string | null;
  items: FeedItem[];
}

export interface FeedView {
  title: string | null;
  items: FeedItem[];
  goodAt: number | null;
  error: string | null;
  errorKey?: string;
  errorVars?: MessageVars;
  errorAt: number | null;
  now: number;
}

type Template = Pick<MessageBody, 'errorKey' | 'errorVars'>;
export type Fetched = { data: FeedData } | ({ reason: string } & Template);

class FeedError extends KeyedError {}

const ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
  ['copy', '\u00a9'],
  ['reg', '\u00ae'],
  ['hellip', '\u2026'],
  ['ndash', '\u2013'],
  ['mdash', '\u2014'],
  ['lsquo', '\u2018'],
  ['rsquo', '\u2019'],
  ['ldquo', '\u201c'],
  ['rdquo', '\u201d'],
  ['eacute', '\u00e9'],
  ['aacute', '\u00e1'],
  ['acirc', '\u00e2'],
  ['atilde', '\u00e3'],
  ['ccedil', '\u00e7'],
  ['iacute', '\u00ed'],
  ['oacute', '\u00f3'],
  ['otilde', '\u00f5'],
  ['uacute', '\u00fa'],
]);

export function decodeEntities(text: string): string {
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body[0] !== '#') return ENTITIES.get(body) ?? match;
    const hex = body[1] === 'x' || body[1] === 'X';
    const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return valid ? String.fromCodePoint(code) : match;
  });
}

function textOf(raw: string): string {
  const plain = decodeEntities(raw.slice(0, TEXT_BYTES_MAX).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(MARKUP, ' '));
  return plain.replace(MARKUP, ' ').replace(/\s+/g, ' ').trim();
}

function tagBody(xml: string, tag: string): string | null {
  const open = new RegExp(`<${tag}\\b[^<>]*>`, 'i').exec(xml);
  if (!open) return null;
  const rest = xml.slice(open.index + open[0].length);
  const end = rest.search(new RegExp(`</${tag}>`, 'i'));
  return end < 0 ? null : rest.slice(0, end);
}

function webLink(value: string, base: string): string | null {
  if (!value.trim()) return null;
  try {
    const url = new URL(value.trim(), base);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function linkOf(body: string, base: string): string | null {
  for (const [, attrs] of body.matchAll(/<link\b([^<>]*?)\/?>/gi)) {
    const href = /\bhref\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1];
    const rel = /\brel\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1] ?? 'alternate';
    const link = href && rel === 'alternate' ? webLink(decodeEntities(href), base) : null;
    if (link) return link;
  }
  const text = tagBody(body, 'link');
  return text === null ? null : webLink(textOf(text), base);
}

function dateOf(body: string): number | null {
  for (const tag of ['pubDate', 'dc:date', 'published', 'updated']) {
    const raw = tagBody(body, tag);
    const time = raw === null ? Number.NaN : Date.parse(textOf(raw));
    if (Number.isFinite(time)) return time;
  }
  return null;
}

function keyOf(text: string): string {
  return createHash('sha1').update(text).digest('hex').slice(0, 12);
}

export function decodeFeed(bytes: Uint8Array, contentType: string | null): string {
  const sniff = new TextDecoder('latin1').decode(bytes.subarray(0, 512));
  const label =
    /charset\s*=\s*["']?([\w-]+)/i.exec(contentType ?? '')?.[1] ??
    /encoding\s*=\s*["']([\w-]+)["']/i.exec(sniff)?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

export function parseFeed(xml: string, base: string): FeedData | null {
  if (!/<(?:rss|feed|rdf:RDF)\b/i.test(xml)) return null;
  const seen = new Set<string>();
  const items: FeedItem[] = [];
  for (const part of xml.split(/<(?:item|entry)\b[^<>]*>/i).slice(1)) {
    const end = part.search(/<\/(?:item|entry)>/i);
    if (end < 0) continue;
    const body = part.slice(0, end);
    const title = textOf(tagBody(body, 'title') ?? '');
    if (!title) continue;
    const clipped = [...title].slice(0, FEED_TITLE_MAX).join('');
    const link = linkOf(body, base);
    const key = keyOf(link ?? clipped);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ key, title: clipped, link, date: dateOf(body) });
  }
  const rank = (item: FeedItem) => item.date ?? Number.NEGATIVE_INFINITY;
  items.sort((a, b) => (rank(b) > rank(a) ? 1 : rank(b) < rank(a) ? -1 : 0));
  const firstItem = xml.search(/<(item|entry)\b/i);
  const head = firstItem < 0 ? xml : xml.slice(0, firstItem);
  const feedTitle = textOf(tagBody(head, 'title') ?? '');
  return {
    title: feedTitle ? [...feedTitle].slice(0, FEED_TITLE_MAX).join('') : null,
    items: items.slice(0, FEED_ITEMS),
  };
}

async function readLimited(res: Response): Promise<Uint8Array> {
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > FEED_BYTES_MAX) {
      await reader.cancel().catch(() => {});
      throw new FeedError('feed passa de 2 MB');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function readFeed(address: string, fetcher: Fetcher, signal: AbortSignal): Promise<FeedData> {
  const res = await followRedirects(address, fetcher, signal);
  if (res.status >= 400) {
    res.body?.cancel().catch(() => {});
    throw new FeedError('o site respondeu com erro {codigo}', { codigo: res.status });
  }
  const xml = decodeFeed(await readLimited(res), res.headers.get('content-type'));
  const data = parseFeed(xml, address);
  if (!data) throw new FeedError('Esse endereço não é um feed RSS');
  return data;
}

export async function fetchFeed(address: string, fetcher: Fetcher): Promise<Fetched> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  try {
    return { data: await readFeed(address, fetcher, controller.signal) };
  } catch (err) {
    if (!(err instanceof FeedError)) return { reason: reasonOf(err, timedOut) };
    const { error, errorKey, errorVars } = errorBody(err);
    return { reason: error, errorKey, errorVars };
  } finally {
    clearTimeout(timer);
  }
}

export function feedError(widget: { type?: string; options?: Record<string, unknown> } | undefined): string | MessageBody | null {
  if (widget?.type !== 'feed') return null;
  if (!validAddress(widget.options?.address)) return 'endereço do feed inválido, use http ou https, sem usuário e senha';
  const name = widget.options?.name;
  if (name !== undefined && name !== null && (typeof name !== 'string' || name.length > FEED_NAME_MAX)) {
    return bodyOf('nome do feed passa de {total} caracteres', { total: FEED_NAME_MAX });
  }
  return null;
}

interface Snapshot {
  title: string | null;
  items: FeedItem[];
  goodAt: number;
}

interface Entry {
  snapshot: Snapshot | null;
  error: string | null;
  template: Template;
  errorAt: number | null;
  checkedAt: number | null;
  pending: Promise<void> | null;
}

export interface FeedDeps {
  fetcher?: Fetcher;
  now?: () => number;
}

export function createFeed(deps: FeedDeps = {}) {
  const fetcher = deps.fetcher ?? fetchGet;
  const now = deps.now ?? Date.now;
  const entries = new Map<string, Entry>();

  const entryOf = (address: string): Entry => {
    let entry = entries.get(address);
    if (!entry) {
      entry = { snapshot: null, error: null, template: {}, errorAt: null, checkedAt: null, pending: null };
      entries.set(address, entry);
    }
    return entry;
  };

  async function run(address: string, entry: Entry): Promise<void> {
    const result = await fetchFeed(address, fetcher);
    const at = now();
    entry.checkedAt = at;
    if ('data' in result) {
      entry.snapshot = { title: result.data.title, items: result.data.items, goodAt: at };
      entry.error = null;
      entry.template = {};
      entry.errorAt = null;
    } else {
      entry.error = result.reason;
      entry.template = { errorKey: result.errorKey, errorVars: result.errorVars };
      entry.errorAt = at;
    }
  }

  return {
    check(address: string, manual = false): Promise<void> {
      const entry = entryOf(address);
      if (entry.pending) return entry.pending;
      const gap = manual ? MANUAL_GAP_MS : AUTO_GAP_MS;
      if (entry.checkedAt !== null && now() - entry.checkedAt < gap) return Promise.resolve();
      entry.pending = run(address, entry).finally(() => {
        entry.pending = null;
      });
      return entry.pending;
    },
    view(address: string): FeedView {
      const entry = entryOf(address);
      return {
        title: entry.snapshot?.title ?? null,
        items: entry.snapshot?.items ?? [],
        goodAt: entry.snapshot?.goodAt ?? null,
        error: entry.error,
        ...entry.template,
        errorAt: entry.errorAt,
        now: now(),
      };
    },
    linkOf(address: string, index: number, key: string): string | null {
      const item = entries.get(address)?.snapshot?.items[index];
      return item && item.key === key ? item.link : null;
    },
  };
}
