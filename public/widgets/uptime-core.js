import { t } from '../i18n.js';

export const POLL_MS = 10_000;
const STATE_MARK = { up: '', error: '!', down: '×' };
const MAX_BAR_MS = 2000;

export function isWebAddress(text) {
  try {
    const url = new URL(text);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname !== '' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function typedAddress(text) {
  const address = text.trim();
  return address && !address.includes('://') ? `https://${address}` : address;
}

export function onLocalClock(view, now) {
  return view && { ...view, since: view.since + now - view.now };
}

export async function checkInto(entryOf, request, now = Date.now) {
  const entry = entryOf();
  const view = await request();
  entry.view = onLocalClock(view, now());
}

export function hostOf(address) {
  try {
    return new URL(address).host;
  } catch {
    return address ?? '';
  }
}

export function nameOf(options) {
  return options?.name || hostOf(options?.address);
}

export function stateText(state) {
  if (state === 'up') return t('No ar');
  if (state === 'error') return t('Com erro');
  if (state === 'down') return t('Fora do ar');
  return '...';
}

export function detailText(view) {
  if (!view) return '';
  if (view.state === 'up') return `${view.ms} ms`;
  if (view.state === 'error') return t('Erro {codigo}', { codigo: view.code });
  return t(view.reason ?? '');
}

export function elapsedText(ms) {
  const s = Math.floor(Math.max(0, ms) / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.floor(h / 24)} d`;
}

export function sinceText(since, now) {
  return t('há {tempo}', { tempo: elapsedText(now - since) });
}

export function barsOf(history) {
  return history.map((p) => ({
    state: p.state,
    mark: STATE_MARK[p.state],
    height: p.state === 'up' ? Math.round(30 + (70 * Math.min(p.ms, MAX_BAR_MS)) / MAX_BAR_MS) : 100,
    label: `${stateText(p.state)}, ${detailText(p)}`,
  }));
}

export function uptimeFace(view, name, now) {
  if (!view) return { state: '', value: '...', name, detail: '' };
  return {
    state: view.state,
    value: stateText(view.state),
    name,
    detail: `${detailText(view)}, ${sinceText(view.since, now).replaceAll(' ', '\u00a0')}`,
  };
}
