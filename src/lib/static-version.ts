import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export function publicVersion(dir: string): string {
  const hash = createHash('sha256');
  const entries = (fs.readdirSync(dir, { recursive: true }) as string[]).sort();
  for (const rel of entries) {
    const stat = fs.statSync(path.join(dir, rel));
    if (!stat.isFile()) continue;
    hash.update(`${rel}\0${stat.size}\0${stat.mtimeMs}\n`);
  }
  return hash.digest('hex').slice(0, 12);
}

const ASSET_ATTR = { link: 'href', script: 'src' } as const;

export function versionHtml(html: string, version: string): string {
  return html.replace(/<(link|script)\b[^>]*>/g, (tag, name: keyof typeof ASSET_ATTR) => {
    const loadsModule = name === 'link' ? /\brel="(stylesheet|modulepreload)"/.test(tag) : /\btype="module"/.test(tag);
    if (!loadsModule) return tag;
    const attr = ASSET_ATTR[name];
    return tag.replace(new RegExp(`\\b${attr}="/(?!/)`), `${attr}="/v/${version}/`);
  });
}
