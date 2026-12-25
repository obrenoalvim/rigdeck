export const CURRENCIES = ['USD', 'EUR', 'BRL', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'MXN'];

export interface CurrencyQuote {
  rate: number;
  previous: number | null;
  date: string;
}

const QUOTE_TTL_MS = 3 * 60 * 60 * 1000;
const LOOKBACK_MS = 10 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

const cache = new Map<string, { at: number; quote: CurrencyQuote }>();
const inFlight = new Map<string, Promise<CurrencyQuote>>();

export function readQuote(json: unknown, to: string): CurrencyQuote | null {
  const rates = (json as { rates?: unknown } | null)?.rates;
  if (!rates || typeof rates !== 'object') return null;
  const points = Object.entries(rates as Record<string, unknown>)
    .filter(([date]) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .map(([date, day]) => ({ date, rate: (day as Record<string, unknown> | null)?.[to] }))
    .filter((p): p is { date: string; rate: number } => typeof p.rate === 'number' && p.rate > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const last = points.at(-1);
  if (!last) return null;
  return { rate: last.rate, previous: points.at(-2)?.rate ?? null, date: last.date };
}

async function fetchQuote(from: string, to: string): Promise<CurrencyQuote> {
  const since = new Date(Date.now() - LOOKBACK_MS).toISOString().slice(0, 10);
  const res = await fetch(`https://api.frankfurter.dev/v1/${since}..?base=${from}&symbols=${to}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const quote = readQuote(await res.json(), to);
  if (!quote) throw new Error('cotação inválida');
  return quote;
}

export function getQuote(from: string, to: string): Promise<CurrencyQuote> {
  const key = `${from}/${to}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < QUOTE_TTL_MS) return Promise.resolve(cached.quote);
  let pending = inFlight.get(key);
  if (!pending) {
    pending = fetchQuote(from, to)
      .then((quote) => {
        cache.set(key, { at: Date.now(), quote });
        return quote;
      })
      .catch((e) => {
        if (cached) return cached.quote;
        throw e;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}
