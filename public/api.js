import { t } from './i18n.js';

const API_TIMEOUT_MS = 30000;
const SLOW_PATHS = [
  [/^\/fs\/pick-folder$/, 310000],
  [/^\/(programs(\/refresh)?|presets\/[^/]+\/kill|apps\/[^/]+\/close|import(\/all)?|presets\/import|backups\/restore)$/, 120000],
];

const NESTED_VARS = ['erro', 'tipo'];

export function bodyText({ message, error, errorKey, errorVars = {} }) {
  const key = errorKey ?? message ?? error;
  if (!key) return '';
  const vars = { ...errorVars };
  for (const [name, value] of Object.entries(vars)) {
    if (typeof value === 'object') vars[name] = bodyText(value);
    else if (NESTED_VARS.includes(name)) vars[name] = t(value);
  }
  return t(key, vars);
}

export async function failureText(res) {
  const text = await res.text();
  try {
    return bodyText(JSON.parse(text)) || t('erro {status}', { status: res.status });
  } catch {
    return t('erro {status}', { status: res.status });
  }
}

export async function api(path, opts) {
  const controller = new AbortController();
  const limit = SLOW_PATHS.find(([pattern]) => pattern.test(path))?.[1] ?? API_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), limit);
  try {
    const res = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
      signal: controller.signal,
    });
    if (res.status === 401) location.assign('/aprovacao.html');
    if (!res.ok) throw Object.assign(new Error(await failureText(res)), { status: res.status });
    return await res.json();
  } catch (e) {
    if (controller.signal.aborted) throw new Error(t('O PC não respondeu a tempo.'));
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
