import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createStore } from './presets-store.js';
import type { Preset } from '../types.js';

export interface ProfilePrefs {
  visibleStats?: string[];
  weatherCity?: string;
}

export interface Profile {
  id: string;
  name: string;
  theme?: string;
  prefs?: ProfilePrefs;
}

interface ProfileIndex {
  active: string;
  profiles: Profile[];
}

const DEFAULT_ID = 'default';

export function createProfiles(presetsFile: string) {
  const base = presetsFile.replace(/\.json$/i, '');
  const indexFile = `${base}.profiles.json`;
  const fileFor = (id: string) => (id === DEFAULT_ID ? presetsFile : `${base}.${id}.json`);

  function read(): ProfileIndex {
    if (!fs.existsSync(indexFile)) return { active: DEFAULT_ID, profiles: [{ id: DEFAULT_ID, name: 'Padrão' }] };
    return JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  }
  const write = (data: ProfileIndex) => fs.writeFileSync(indexFile, JSON.stringify(data, null, 2));
  const current = () => createStore<Preset>(fileFor(read().active));

  return {
    read,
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
      write({ active: profile.id, profiles: [...data.profiles, profile] });
      return profile;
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
      const target = createStore<Preset>(fileFor(profileId));
      target.replaceAll([...target.list(), ...copies]);
      return true;
    },
    remove(id: string): boolean {
      const data = read();
      if (id === DEFAULT_ID || !data.profiles.some((p) => p.id === id)) return false;
      write({ active: data.active === id ? DEFAULT_ID : data.active, profiles: data.profiles.filter((p) => p.id !== id) });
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
