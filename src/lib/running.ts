import { processNameFor } from './executor.js';
import type { Preset } from '../types.js';

const NON_LAUNCH_TYPES = ['cmd', 'key', 'sound', 'obs', 'text', 'power', 'close', 'audio', 'window'];

export function runningPresetIds(presets: Preset[], running: Set<string>): string[] {
  const byId = new Map(presets.map((p) => [p.id, p]));
  const leafIds = new Set(
    presets
      .filter((p) => p.kind !== 'folder')
      .filter((p) =>
        [...(p.steps ?? []), ...(p.altSteps ?? [])].some((s) => {
          if (NON_LAUNCH_TYPES.includes(s.type)) return false;
          const name = processNameFor(s);
          return !!name && running.has(name.toLowerCase());
        })
      )
      .map((p) => p.id)
  );

  const ancestorIds = new Set<string>();
  for (const id of leafIds) {
    const seen = new Set<string>([id]);
    let parentId = byId.get(id)?.parentId ?? null;
    while (parentId && !seen.has(parentId) && byId.has(parentId)) {
      seen.add(parentId);
      ancestorIds.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
  }

  return presets
    .filter((p) => leafIds.has(p.id) || (p.kind === 'folder' && ancestorIds.has(p.id)))
    .map((p) => p.id);
}
