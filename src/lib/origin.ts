import net from 'node:net';

const LOCAL_SUFFIXES = ['.local', '.lan', '.home.arpa', '.localhost', '.ts.net'];

function hostName(host: string): string {
  try {
    return new URL(`http://${host}`).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return '';
  }
}

export function isLocalHost(host: string | undefined, allowed: string[] = []): boolean {
  if (!host) return true;
  const name = hostName(host);
  if (!name) return false;
  return net.isIP(name) !== 0 || !name.includes('.') || LOCAL_SUFFIXES.some((s) => name.endsWith(s)) || allowed.includes(name);
}

export function isSameOrigin(origin: string | undefined, host: string | undefined, allowed: string[] = []): boolean {
  if (origin === undefined) return true;
  try {
    const from = new URL(origin);
    return from.host === new URL(`http://${host}`).host || allowed.includes(from.hostname);
  } catch {
    return false;
  }
}

export function parseAllowedHosts(value: string | undefined): string[] {
  return (value ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
}
