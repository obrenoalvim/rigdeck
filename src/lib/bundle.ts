import type { Preset } from '../types.js';
import { bodyOf, type MessageBody } from './messages.js';

export const BUNDLE_MAX_ITEMS = 500;

export function planBundle(items: Preset[], parentId: string | null, makeId: () => string): { presets: Preset[] } | MessageBody {
  const byId = new Map(items.map((item) => [item.id, item]));
  if (byId.size !== items.length) return { error: 'há botões com o mesmo id no arquivo' };
  for (const item of items) {
    if (item.parentId != null && !byId.has(item.parentId)) return bodyOf('"{nome}" aponta para uma pasta fora do arquivo', { nome: item.name });
  }
  for (const item of items) {
    const seen = new Set([item.id]);
    let up = item.parentId ?? null;
    while (up !== null) {
      if (seen.has(up)) return bodyOf('"{nome}" forma um ciclo de pastas', { nome: item.name });
      seen.add(up);
      up = byId.get(up)!.parentId ?? null;
    }
  }
  const newIds = new Map(items.map((item) => [item.id, makeId()]));
  return {
    presets: items.map((item) => ({
      ...item,
      id: newIds.get(item.id)!,
      parentId: item.parentId == null ? parentId : newIds.get(item.parentId)!,
    })),
  };
}
