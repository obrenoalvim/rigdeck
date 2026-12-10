import fs from 'node:fs';
import type { Preset } from '../types.js';

const backupPath = (p: string) => `${p}.bak`;

export function reorderSiblings<T extends { id: string; parentId?: string | null }>(
  list: T[],
  parentId: string | null,
  ids: string[]
): T[] {
  const positions: number[] = [];
  list.forEach((item, i) => {
    if ((item.parentId ?? null) === parentId) positions.push(i);
  });
  const byId = new Map(positions.map((i) => [list[i].id, list[i]]));
  const sameSet = ids.length === positions.length && new Set(ids).size === ids.length && ids.every((id) => byId.has(id));
  if (!sameSet) throw new Error('lista nao bate com os itens da pasta');
  const result = [...list];
  positions.forEach((pos, k) => {
    result[pos] = byId.get(ids[k])!;
  });
  return result;
}

export function createStore<T extends { id: string } = Preset>(filePath: string) {
  function load(): T[] {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    try {
      return JSON.parse(raw);
    } catch (e) {
      const bak = backupPath(filePath);
      const hint = fs.existsSync(bak) ? ` Backup do ultimo estado valido em "${bak}".` : '';
      throw new Error(`presets.json corrompido (${(e as Error).message}).${hint}`);
    }
  }

  function save(presets: T[]): void {
    if (fs.existsSync(filePath)) fs.copyFileSync(filePath, backupPath(filePath));
    fs.writeFileSync(filePath, JSON.stringify(presets, null, 2));
  }

  function list(): T[] {
    return load();
  }

  function get(id: string): T | undefined {
    return load().find((p) => p.id === id);
  }

  function create(preset: T): T {
    const presets = load();
    presets.push(preset);
    save(presets);
    return preset;
  }

  function update(id: string, data: Partial<T>): T | null {
    const presets = load();
    const idx = presets.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    presets[idx] = { ...presets[idx], ...data, id };
    save(presets);
    return presets[idx];
  }

  function remove(id: string): boolean {
    const presets = load();
    const next = presets.filter((p) => p.id !== id);
    save(next);
    return next.length !== presets.length;
  }

  function replaceAll(items: T[]): T[] {
    save(items);
    return items;
  }

  return { list, get, create, update, remove, replaceAll };
}
