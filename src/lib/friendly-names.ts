import { runPsScript } from './ps-worker.js';

const GENERIC_DESCRIPTIONS = ['application', 'app', 'program', 'launcher'];
const descriptionCache = new Map<string, string | null>();

export function prettifyProcessName(name: string): string {
  const base = name.replace(/\.(root|app|exe)$/i, '').replace(/_/g, ' ');
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function pickDisplayName(description: string | null | undefined, processName: string): string {
  const trimmed = description?.trim() ?? '';
  if (trimmed.length >= 2 && trimmed.length <= 40 && !GENERIC_DESCRIPTIONS.includes(trimmed.toLowerCase())) {
    return trimmed;
  }
  return prettifyProcessName(processName);
}

export async function describeExes(paths: string[]): Promise<Map<string, string | null>> {
  const unknown = [...new Set(paths.filter((p) => !descriptionCache.has(p)))];
  if (unknown.length) {
    try {
      const fresh: Record<string, string | null> = JSON.parse(
        await runPsScript('fast', 'get-file-descriptions.ps1', { PathsJson: JSON.stringify(unknown) })
      );
      for (const p of unknown) descriptionCache.set(p, fresh[p] ?? null);
    } catch {}
  }
  const out = new Map<string, string | null>();
  for (const p of paths) if (descriptionCache.has(p)) out.set(p, descriptionCache.get(p) ?? null);
  return out;
}
