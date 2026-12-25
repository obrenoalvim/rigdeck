import fs from 'node:fs';
import path from 'node:path';
import type { Preset, Sound } from '../types.js';
import { isAccentColor, type ProfilePrefs } from './profiles.js';
import { normalizeEqPreset, toEqBands } from './audio.js';
import { normalizeProcessName, type EqRule } from './eq-auto.js';
import { writeAtomic } from './presets-store.js';
import { localDate } from './backups.js';
import { withoutBadSchedule } from './schedule.js';
import { KeyedError, bodyOf, type MessageBody, type MessageVars } from './messages.js';

export const ALL_VERSION = 1;
const MAX_PROFILES = 50;
const PROFILE_ID = /^(default|[0-9a-f]{8})$/;
const THEME = /^[a-z-]{1,30}$/;
const STAT = /^[a-zA-Z0-9]{1,20}$/;
const SNAPSHOT_PREFIX = 'antes-de-importar-';
const SNAPSHOT_KEEP = 3;

export interface EqPreset {
  id: string;
  name: string;
  bands: number[];
}

export interface AllPlan {
  active: string;
  profiles: Array<{ id: string; name: string; theme?: string; prefs?: ProfilePrefs; presets: Preset[] }>;
  sounds: Sound[];
  eqPresets: EqPreset[];
  eqRules: EqRule[];
}

class ImportError extends KeyedError {}
const bad = (key: string, vars?: MessageVars) => new ImportError(key, vars);

function objectOf(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw bad('{tipo} inválido', { tipo: what });
  return value as Record<string, unknown>;
}

function arrayOf(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw bad('{tipo} precisa ser uma lista', { tipo: what });
  return value;
}

function recordsOf(value: unknown, what: string): Array<Record<string, unknown> & { id: string }> {
  const items = arrayOf(value, what).map((raw) => objectOf(raw, what));
  if (items.some((item) => typeof item.id !== 'string')) throw bad('{tipo} sem id', { tipo: what });
  if (new Set(items.map((item) => item.id)).size !== items.length) throw bad('há {tipo} com o mesmo id no arquivo', { tipo: what });
  return items as Array<Record<string, unknown> & { id: string }>;
}

function checked<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    throw bad((e as Error).message);
  }
}

const currentBands = (bands: unknown) => (Array.isArray(bands) ? toEqBands(bands) : bands);

function prefsOf(value: unknown): ProfilePrefs {
  const raw = objectOf(value, 'preferências');
  const prefs: ProfilePrefs = {};
  if (raw.visibleStats !== undefined) {
    const stats = arrayOf(raw.visibleStats, 'estatísticas');
    if (stats.length > 20 || !stats.every((k) => typeof k === 'string' && STAT.test(k))) throw bad('lista de estatísticas inválida');
    prefs.visibleStats = stats as string[];
  }
  if (raw.weatherCity !== undefined) {
    if (typeof raw.weatherCity !== 'string' || raw.weatherCity.length > 100) throw bad('cidade inválida');
    prefs.weatherCity = raw.weatherCity;
  }
  if (raw.accent === null) prefs.accent = null;
  else if (isAccentColor(raw.accent)) prefs.accent = raw.accent;
  return prefs;
}

function buildPlan(data: unknown, checkPreset: (preset: Partial<Preset>) => string | MessageBody | null): AllPlan {
  const root = objectOf(data, 'arquivo');
  if (Number(root.rigdeck) > ALL_VERSION) throw bad('esse arquivo foi feito numa versão mais nova do RigDeck');
  if (root.rigdeck !== ALL_VERSION) throw bad('formato não reconhecido');
  const list = recordsOf(root.profiles, 'perfil');
  if (list.length < 1 || list.length > MAX_PROFILES) throw bad('de 1 a {total} perfis por arquivo', { total: MAX_PROFILES });
  const profiles = list.map((p) => {
    if (typeof p.id !== 'string' || !PROFILE_ID.test(p.id)) throw bad('id de perfil inválido');
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (!name || name.length > 40) throw bad('nome de perfil de 1 a 40 caracteres');
    if (p.theme !== undefined && (typeof p.theme !== 'string' || !THEME.test(p.theme))) throw bad('tema inválido');
    const presets = recordsOf(p.presets, 'botão').map((item) => {
      const error = checkPreset(item as Partial<Preset>);
      if (error) throw bad('"{nome}": {erro}', { nome: String(item.name), erro: error });
      return withoutBadSchedule(item as unknown as Preset);
    });
    return {
      id: p.id,
      name,
      ...(p.theme !== undefined && { theme: p.theme as string }),
      ...(p.prefs !== undefined && { prefs: prefsOf(p.prefs) }),
      presets,
    };
  });
  if (!profiles.some((p) => p.id === 'default')) throw bad('falta o perfil Padrão no arquivo');
  if (typeof root.active !== 'string' || !profiles.some((p) => p.id === root.active)) throw bad('o perfil ativo não está no arquivo');
  const sounds = recordsOf(root.sounds, 'som').map((s) => {
    const soundPath = s.path ?? null;
    const keybind = s.keybind ?? null;
    if (typeof s.name !== 'string' || !(typeof soundPath === 'string' || soundPath === null) || !(typeof keybind === 'string' || keybind === null)) {
      throw bad('som inválido');
    }
    return { id: s.id, name: s.name, path: soundPath, keybind };
  });
  const eqPresets = recordsOf(root.eqPresets, 'predefinição do equalizador').map((p) => ({
    id: p.id,
    ...checked(() => normalizeEqPreset({ name: p.name, bands: currentBands(p.bands) })),
  }));
  const eqRules = recordsOf(root.eqRules, 'regra do equalizador').map((r) => {
    const preset = checked(() => normalizeEqPreset({ name: r.presetName, bands: currentBands(r.bands) }));
    return { id: r.id, process: checked(() => normalizeProcessName(r.process)), presetName: preset.name, bands: preset.bands };
  });
  return { active: root.active, profiles, sounds, eqPresets, eqRules };
}

export function countSchedules(plan: AllPlan): number {
  return plan.profiles.reduce((n, p) => n + p.presets.filter((preset) => preset.schedule).length, 0);
}

export function pausedAfterImport(plan: AllPlan, paused: boolean): boolean {
  return paused || countSchedules(plan) > 0;
}

export function planImportAll(data: unknown, checkPreset: (preset: Partial<Preset>) => string | MessageBody | null): AllPlan | MessageBody {
  try {
    return buildPlan(data, checkPreset);
  } catch (e) {
    if (e instanceof ImportError) return bodyOf(e.key, e.vars);
    throw e;
  }
}

function stampOf(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${localDate(now)}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function keepLatestSnapshots(dataDir: string): void {
  fs.readdirSync(dataDir)
    .filter((name) => name.startsWith(SNAPSHOT_PREFIX))
    .sort()
    .reverse()
    .slice(SNAPSHOT_KEEP)
    .forEach((name) => fs.rmSync(path.join(dataDir, name), { recursive: true, force: true }));
}

export function replaceFiles(dataDir: string, targets: string[], changes: Map<string, string>, now: Date = new Date()): void {
  const dir = path.join(dataDir, `${SNAPSHOT_PREFIX}${stampOf(now)}`);
  fs.mkdirSync(dir);
  keepLatestSnapshots(dataDir);
  const saved = (file: string) => path.join(dir, path.basename(file));
  for (const file of targets) if (fs.existsSync(file)) fs.copyFileSync(file, saved(file));
  try {
    for (const [file, text] of changes) writeAtomic(file, text);
  } catch (e) {
    for (const file of targets) {
      if (fs.existsSync(saved(file))) fs.copyFileSync(saved(file), file);
      else fs.rmSync(file, { force: true });
    }
    throw e;
  }
}
