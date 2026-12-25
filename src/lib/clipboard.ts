import type { FastifyReply, FastifyRequest } from 'fastify';
import { logError } from './log.js';
import { runPsScript } from './ps-worker.js';

export interface ClipboardScriptOutput {
  ok: boolean;
  text?: string;
  protected?: boolean;
  busy?: boolean;
  error?: string;
}

export type ClipboardReply =
  | { ok: true; text: string; truncated?: boolean }
  | { ok: false; protected: true }
  | { ok: false; error: string };

const READ_ERROR = 'Não foi possível ler a área de transferência do PC.';
const BUSY_ERROR = 'A área de transferência está ocupada por outro programa. Tente de novo.';
const ATTEMPTS = 3;
const RETRY_MS = 50;

export function clipboardReply(out: ClipboardScriptOutput, max: number): ClipboardReply {
  if (out.busy) return { ok: false, error: BUSY_ERROR };
  if (!out.ok) return { ok: false, error: READ_ERROR };
  if (out.protected) return { ok: false, protected: true };
  const text = out.text ?? '';
  if (text === '') return { ok: true, text: '' };
  if (text.length <= max) return { ok: true, text, truncated: false };
  return { ok: true, text: text.slice(0, max), truncated: true };
}

export async function readClipboardOnce(): Promise<ClipboardScriptOutput> {
  const raw = await runPsScript('fast', 'get-clipboard.ps1', {}, 5000);
  try {
    return JSON.parse(raw) as ClipboardScriptOutput;
  } catch {
    throw new Error(READ_ERROR);
  }
}

export async function readClipboardText(read: () => Promise<ClipboardScriptOutput>, max: number): Promise<ClipboardReply> {
  let out = await read();
  for (let attempt = 1; out.busy && attempt < ATTEMPTS; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    out = await read();
  }
  return clipboardReply(out, max);
}

export function clipboardHandler(read: () => Promise<ClipboardScriptOutput>, max: number) {
  return async (_request: FastifyRequest, reply: FastifyReply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      const result = await readClipboardText(read, max);
      if ('error' in result) return reply.code(500).send(result);
      return result;
    } catch (e) {
      logError('POST /api/widgets/clipboard failed:', (e as Error).message);
      return reply.code(500).send({ ok: false, error: READ_ERROR });
    }
  };
}
