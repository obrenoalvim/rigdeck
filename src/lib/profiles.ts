import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createStore, writeAtomic } from './presets-store.js';
import { log } from './log.js';
import type { Preset } from '../types.js';

export interface ProfilePrefs {
  visibleStats?: string[];
  weatherCity?: string;
  accent?: string | null;
}

export const isAccentColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);

export interface Profile {
  id: string;
  name: string;
  theme?: string;
  prefs?: ProfilePrefs;
}

export interface ProfileIndex {
  active: string;
  profiles: Profile[];
  schedulePaused?: boolean;
}

const DEFAULT_ID = 'default';
const DEFAULT_PROFILE: Profile = { id: DEFAULT_ID, name: 'Padrão' };
const PROFILE_FILE_ID = /^[0-9a-f]{8}$/;

function parseIndex(file: string): ProfileIndex | null {
  if (!fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data?.profiles) && typeof data.active === 'string' ? data : null;
  } catch {
    return null;
  }
}

export function createProfiles(presetsFile: string) {
  const base = presetsFile.replace(/\.json$/i, '');
  const indexFile = `${base}.profiles.json`;
  const backupFile = `${indexFile}.bak`;
  const fileFor = (id: string) => (id === DEFAULT_ID ? presetsFile : `${base}.${id}.json`);
  let warned = false;

  function rebuildFromFiles(): ProfileIndex {
    const dir = path.dirname(base);
    const prefix = `${path.basename(base)}.`;
    const ids = fs
      .readdirSync(dir)
      .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
      .map((name) => name.slice(prefix.length, -'.json'.length))
      .filter((id) => PROFILE_FILE_ID.test(id))
      .sort();
    return {
      active: DEFAULT_ID,
      profiles: [DEFAULT_PROFILE, ...ids.map((id, i) => ({ id, name: `Perfil ${i + 1}` }))],
    };
  }

  function read(): ProfileIndex {
    const current = parseIndex(indexFile);
    if (current) return current;
    if (!fs.existsSync(indexFile) && !fs.existsSync(backupFile)) return { active: DEFAULT_ID, profiles: [DEFAULT_PROFILE] };
    const recovered = parseIndex(backupFile) ?? rebuildFromFiles();
    if (!warned) {
      warned = true;
      log(`perfis: índice ${indexFile} inválido, usando ${parseIndex(backupFile) ? 'a cópia .bak' : 'os arquivos de botões'}`);
    }
    return recovered;
  }

  const indexTextOf = (data: ProfileIndex) => JSON.stringify(data, null, 2);

  function write(data: ProfileIndex): void {
    const text = indexTextOf(data);
    writeAtomic(indexFile, text);
    writeAtomic(backupFile, text);
  }
  const activeFile = () => fileFor(read().active);
  const current = () => createStore<Preset>(activeFile(), { dailyBackup: true });

  return {
    read,
    activeFile,
    fileOf: fileFor,
    indexFiles: (): string[] => [indexFile, backupFile],
    indexText: indexTextOf,
    presetsOf: (id: string): Preset[] => createStore<Preset>(fileFor(id)).list(),
    summary() {
      const data = read();
      return {
        active: data.active,
        profiles: data.profiles.map((p) => {
          const items = createStore<Preset>(fileFor(p.id)).list().filter((i) => i.kind !== 'folder');
          return { ...p, buttons: items.length };
        }),
      };
    },
    create(name: string, copyCurrent: boolean): Profile {
      const data = read();
      const { theme, prefs } = data.profiles.find((p) => p.id === data.active) ?? {};
      const profile: Profile = { id: randomUUID().slice(0, 8), name, ...(theme && { theme }), ...(prefs && { prefs }) };
      createStore<Preset>(fileFor(profile.id)).replaceAll(copyCurrent ? current().list() : []);
      write({ ...data, active: profile.id, profiles: [...data.profiles, profile] });
      return profile;
    },
    rename(id: string, name: string): boolean {
      const data = read();
      if (!data.profiles.some((p) => p.id === id)) return false;
      write({ ...data, profiles: data.profiles.map((p) => (p.id === id ? { ...p, name } : p)) });
      return true;
    },
    setTheme(theme: string): void {
      const data = read();
      write({ ...data, profiles: data.profiles.map((p) => (p.id === data.active ? { ...p, theme } : p)) });
    },
    prefs(): ProfilePrefs {
      const data = read();
      return data.profiles.find((p) => p.id === data.active)?.prefs ?? {};
    },
    setPrefs(patch: ProfilePrefs): void {
      const data = read();
      write({ ...data, profiles: data.profiles.map((p) => (p.id === data.active ? { ...p, prefs: { ...p.prefs, ...patch } } : p)) });
    },
    schedulePaused(): boolean {
      return read().schedulePaused === true;
    },
    setSchedulePaused(paused: boolean): void {
      write({ ...read(), schedulePaused: paused });
    },
    activate(id: string): boolean {
      const data = read();
      if (!data.profiles.some((p) => p.id === id)) return false;
      write({ ...data, active: id });
      return true;
    },
    copyTo(presetId: string, profileId: string): boolean {
      const data = read();
      const all = current().list();
      const source = all.find((p) => p.id === presetId);
      if (!source || profileId === data.active || !data.profiles.some((p) => p.id === profileId)) return false;
      const copies: Preset[] = [];
      const clone = (item: Preset, parentId: string | null) => {
        const id = randomUUID();
        copies.push({ ...item, id, parentId });
        for (const child of all.filter((p) => p.parentId === item.id)) clone(child, id);
      };
      clone(source, null);
      const target = createStore<Preset>(fileFor(profileId), { dailyBackup: true });
      target.replaceAll([...target.list(), ...copies]);
      return true;
    },
    remove(id: string): boolean {
      const data = read();
      if (id === DEFAULT_ID || !data.profiles.some((p) => p.id === id)) return false;
      write({ ...data, active: data.active === id ? DEFAULT_ID : data.active, profiles: data.profiles.filter((p) => p.id !== id) });
      return true;
    },
    store: {
      list: () => current().list(),
      get: (id: string) => current().get(id),
      create: (preset: Preset) => current().create(preset),
      update: (id: string, data: Partial<Preset>) => current().update(id, data),
      remove: (id: string) => current().remove(id),
      replaceAll: (items: Preset[]) => current().replaceAll(items),
    },
  };
}
