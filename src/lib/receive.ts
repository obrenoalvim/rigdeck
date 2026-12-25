import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform, type Readable } from 'node:stream';
import { KeyedError } from './messages.js';

export const RECEIVE_MAX = 2 * 1024 ** 3;
export const RECEIVE_CONCURRENT = 2;
export const RECEIVE_MARGIN = 512 * 1024 * 1024;
export const RECEIVE_IDLE_MS = 60_000;
const NAME_MAX = 200;
const EXT_MAX = 16;
const RESERVED = /^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])$/i;
const FORBIDDEN = /[<>:"|?*\x00-\x1f\x7f]/g;
const MARK_OF_THE_WEB = '[ZoneTransfer]\r\nZoneId=3\r\n';

let active = 0;

export function safeFileName(raw: string): string {
  const last = raw.replace(/\\/g, '/').split('/').pop() ?? '';
  const clean = last.replace(FORBIDDEN, '').replace(/^ +/, '').replace(/[. ]+$/, '');
  let ext = path.extname(clean);
  if (ext === '.' || ext.length > EXT_MAX) ext = '';
  let base = clean.slice(0, clean.length - ext.length).replace(/[. ]+$/, '');
  if (RESERVED.test(base.split('.')[0].replace(/ +$/, ''))) base = `_${base}`;
  base = base.slice(0, NAME_MAX - ext.length).replace(/[. ]+$/, '');
  return base ? `${base}${ext}` : 'arquivo';
}

function reserveName(dir: string, name: string): string {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let n = 1; ; n++) {
    const candidate = path.join(dir, n === 1 ? name : `${base} (${n})${ext}`);
    try {
      fs.closeSync(fs.openSync(candidate, 'wx'));
      return candidate;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
}

function failureOf(e: unknown): Error {
  if (e instanceof KeyedError) return e;
  const code = (e as NodeJS.ErrnoException).code;
  if (code === 'ENOSPC') return new KeyedError('Sem espaço livre suficiente no PC');
  if (code === 'EACCES' || code === 'EPERM') return new KeyedError('Sem permissão para gravar na pasta de Downloads do PC');
  if (code === 'ECONNRESET' || code === 'ERR_STREAM_PREMATURE_CLOSE' || code === 'ECONNABORTED') return new KeyedError('A conexão caiu no meio do envio.');
  return new KeyedError('Não foi possível gravar o arquivo no PC');
}

export interface Received {
  name: string;
  bytes: number;
}

export async function receiveFile(dir: string, rawName: string, size: number, source: Readable, idleMs = RECEIVE_IDLE_MS): Promise<Received> {
  if (!Number.isSafeInteger(size) || size < 0) throw new KeyedError('Tamanho do arquivo não informado');
  if (size > RECEIVE_MAX) throw new KeyedError('Arquivo passa do limite de 2 GB');
  if (active >= RECEIVE_CONCURRENT) throw new KeyedError('Muitos envios ao mesmo tempo, espere um terminar');
  active++;
  let temp: string | null = null;
  let final: string | null = null;
  let idle: NodeJS.Timeout | undefined;
  const waitMore = () => {
    clearTimeout(idle);
    idle = setTimeout(() => source.destroy(Object.assign(new Error('parado'), { code: 'ECONNABORTED' })), idleMs);
  };
  try {
    fs.mkdirSync(dir, { recursive: true });
    const free = fs.statfsSync(dir);
    if (free.bavail * free.bsize < size + RECEIVE_MARGIN) throw new KeyedError('Sem espaço livre suficiente no PC');
    temp = path.join(dir, `.rigdeck-${randomUUID()}.part`);
    final = reserveName(dir, safeFileName(rawName));
    let bytes = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        bytes += chunk.length;
        waitMore();
        if (bytes > size) return done(new KeyedError('Tamanho recebido diferente do anunciado'));
        done(null, chunk);
      },
    });
    waitMore();
    await pipeline(source, counter, fs.createWriteStream(temp, { flags: 'wx' }));
    if (bytes !== size) throw new KeyedError('Tamanho recebido diferente do anunciado');
    fs.renameSync(temp, final);
    temp = null;
    const saved = final;
    final = null;
    try {
      fs.writeFileSync(`${saved}:Zone.Identifier`, MARK_OF_THE_WEB);
    } catch {}
    return { name: path.basename(saved), bytes };
  } catch (e) {
    if (temp) fs.rmSync(temp, { force: true });
    if (final) fs.rmSync(final, { force: true });
    throw failureOf(e);
  } finally {
    clearTimeout(idle);
    active--;
  }
}
