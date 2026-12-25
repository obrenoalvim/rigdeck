import { bodyOf, toBody, type MessageBody } from './messages.js';
import { reasonOf, validAddress } from './uptime.js';
import type { PresetStep, StepResult } from '../types.js';

export const WEBHOOK_TIMEOUT_MS = 10_000;
export const WEBHOOK_BODY_MAX = 2000;
export const WEBHOOK_VALUE_MAX = 1000;
const MAX_REDIRECTS = 3;
const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/;
const HEADER_VALUE = /^[\x20-\x7e]*$/;

class TooManyRedirects extends Error {}

export function webhookError(step: PresetStep): string | MessageBody | null {
  if (!validAddress(step.url)) return 'endereço do webhook inválido, use http ou https, sem usuário e senha';
  if (step.method !== 'GET' && step.method !== 'POST') return 'método do webhook inválido';
  if (step.body !== undefined && (typeof step.body !== 'string' || step.body.length > WEBHOOK_BODY_MAX)) {
    return bodyOf('corpo passa de {total} caracteres', { total: WEBHOOK_BODY_MAX });
  }
  if (step.headerName) {
    const value = step.headerValue ?? '';
    if (!HEADER_NAME.test(step.headerName)) return 'nome do cabeçalho inválido';
    if (value.length > WEBHOOK_VALUE_MAX || !HEADER_VALUE.test(value)) return 'valor do cabeçalho inválido';
  }
  return null;
}

export function webhookDomain(url: unknown): string {
  return validAddress(url) ? new URL(url as string).host : '';
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

async function send(step: PresetStep, signal: AbortSignal): Promise<Response> {
  const headers = new Headers();
  const name = step.headerName;
  if (name) headers.set(name, step.headerValue ?? '');
  let method = step.method!;
  let body = method === 'POST' && step.body ? step.body : undefined;
  if (body !== undefined && !headers.has('content-type')) headers.set('content-type', isJson(body) ? 'application/json' : 'text/plain; charset=utf-8');
  let url = step.url!;
  for (let hop = 0; ; hop++) {
    const res = await fetch(url, { method, headers, body, redirect: 'manual', signal });
    const location = res.headers.get('location');
    if (res.status < 300 || res.status > 399 || !location) return res;
    res.body?.cancel().catch(() => {});
    if (hop === MAX_REDIRECTS) throw new TooManyRedirects();
    const next = new URL(location, url);
    if (next.origin !== new URL(url).origin && name) headers.delete(name);
    if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === 'POST')) {
      method = 'GET';
      body = undefined;
    }
    url = next.toString();
  }
}

export async function runWebhook(step: PresetStep, timeoutMs = WEBHOOK_TIMEOUT_MS): Promise<StepResult> {
  const invalid = webhookError(step);
  if (invalid) return { ok: false, ...toBody(invalid) };
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const res = await send(step, controller.signal);
    res.body?.cancel().catch(() => {});
    return res.status >= 200 && res.status < 300 ? { ok: true } : { ok: false, ...bodyOf('respondeu com código {codigo}', { codigo: res.status }) };
  } catch (err) {
    return { ok: false, ...bodyOf(err instanceof TooManyRedirects ? 'redirecionamentos demais' : reasonOf(err, timedOut)) };
  } finally {
    clearTimeout(timer);
  }
}
