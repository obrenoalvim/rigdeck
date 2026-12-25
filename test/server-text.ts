import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
export const EXTRA_MESSAGES = ['arquivo', 'preferências', 'estatísticas', 'predefinição do equalizador', 'regra do equalizador'];
export const LOG_ONLY = [
  'lib/audio.ts: ${EQ_BLOCK_START}',
  'lib/currency.ts: HTTP ${res.status}',
  'lib/lyrics.ts: status ${res.status}',
];
const BEFORE = String.raw`(?:\berror: |\bnew \w*Error\([^;\n'\x60]*|\bbad\(|\bbodyOf\(|\bstepName\(|\breturn |\?\? |\|\| |(?:ERROR|MSG|NOT_ACCEPTED) = )`;
const LITERAL = new RegExp(BEFORE + String.raw`'((?:[^'\\\n]|\\.)*)'`, 'g');
const TEMPLATE = new RegExp(BEFORE + String.raw`\x60((?:[^\x60\\]|\\.)*)\x60`, 'g');

function sourceFiles(): string[] {
  const lib = fs.readdirSync(path.join(src, 'lib')).filter((name) => name.endsWith('.ts')).map((name) => `lib/${name}`);
  return ['server.ts', ...lib];
}

const read = (file: string) => fs.readFileSync(path.join(src, file), 'utf8');
const isText = (text: string) => /[ \u00C0-\u024F]/.test(text);

export function templateMessages(code: string): string[] {
  return [...code.matchAll(TEMPLATE)]
    .map((match) => match[1])
    .filter((text) => text.includes('${') && isText(text) && /[A-Za-z]{2}/.test(text.replace(/\$\{[^}]*\}/g, '')));
}

export function templateOffenders(): string[] {
  return sourceFiles()
    .flatMap((file) => templateMessages(read(file)).map((text) => `${file}: ${text}`))
    .filter((found) => !LOG_ONLY.some((allowed) => found.startsWith(allowed)));
}

export function sourceMessages(): string[] {
  const found = new Set<string>(EXTRA_MESSAGES);
  for (const file of sourceFiles()) {
    for (const match of read(file).matchAll(LITERAL)) {
      if (isText(match[1])) found.add(match[1]);
    }
  }
  return [...found].sort();
}
