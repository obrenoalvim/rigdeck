import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_BYTES = 1_500_000;

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80');
}

export function parseTitle(html: string): string | null {
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1].trim();
  if (!title) return null;
  const clean = title.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
  const parts = clean.split(/\s+[|·•–—-]\s+/).filter(Boolean);
  return parts.reduce((short, part) => (part.length < short.length ? part : short), parts[0] ?? clean);
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('endereco nao permitido');
  const addresses = await dns.lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) throw new Error('endereco nao permitido');
}

function decodeHtml(bytes: Buffer, contentType: string | null): string {
  const label =
    /charset=["']?([^"';\s]+)/i.exec(contentType ?? '')?.[1] ??
    /<meta[^>]+charset=["']?([^"'\s;>/]+)/i.exec(bytes.toString('latin1'))?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return bytes.toString('utf8');
  }
}

export async function getLinkTitle(url: string): Promise<string | null> {
  let target = new URL(url);
  let res: Response | null = null;
  for (let hop = 0; hop <= 3; hop++) {
    await assertPublic(target);
    res = await fetch(target, { signal: AbortSignal.timeout(6000), redirect: 'manual', headers: { 'Accept-Language': 'pt-BR' } });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!next) break;
    target = new URL(next, target);
    res = null;
  }
  if (!res || !res.ok || !res.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= MAX_BYTES) break;
  }
  return parseTitle(decodeHtml(Buffer.concat(chunks), res.headers.get('content-type')));
}
