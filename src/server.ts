import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createStore, reorderSiblings } from './lib/presets-store.js';
import { parseMonitorsOutput } from './lib/monitors.js';
import { parseProgramsOutput } from './lib/programs.js';
import { runPreset, killPreset, killByPath, killByPid, playSound, sendKey } from './lib/executor.js';
import { getOpenApps, canKill } from './lib/apps.js';
import { runPsScript } from './lib/ps-worker.js';
import { launch } from './lib/launch.js';
import { extractIcon } from './lib/icons.js';
import { lookupIcon } from './lib/icon-fetch.js';
import { getStats } from './lib/stats.js';
import { captureScreen, MonitorNotFoundError } from './lib/screens.js';
import { scanDir, listRoots } from './lib/fs-scan.js';
import { log, logError, shouldLogResponse } from './lib/log.js';
import { emit, subscribe, subscriberCount } from './lib/events.js';
import { translateKeybind } from './lib/keybind.js';
import {
  getAudioState,
  setAudioVolume,
  subscribeMeters,
  getEqState,
  setEq,
  normalizeEqPreset,
  getVoiceState,
  setVoiceEffect,
  toEqBands,
} from './lib/audio.js';
import { listDevices, setDefaultDevice } from './lib/audio-devices.js';
import { sendObsRequest } from './lib/obs.js';
import { decideEqAction, normalizeProcessName, type EqAutoState, type EqRule } from './lib/eq-auto.js';
import { runningPresetIds } from './lib/running.js';
import { groupGames } from './lib/games.js';
import { parseWlan, rates, type NetSample } from './lib/network.js';
import { getWeather, searchCities } from './lib/weather.js';
import { getLinkTitle } from './lib/link-meta.js';
import { createProfiles } from './lib/profiles.js';
import os from 'node:os';
import QRCode from 'qrcode';
import { applyGsi, cfgText, EMPTY_CS2, libraryPathsOf, type Cs2State, type Cs2Payload } from './lib/cs2.js';
import { STATE_SOURCES, TILE_SIZES, WIDGET_TYPES, type Monitor, type Preset, type Program, type Sound } from './types.js';
import { readStates, sameStates, usedSources } from './lib/states.js';
import { startDeckHotkey } from './lib/deck-window.js';

process.on('uncaughtException', (err) => logError('uncaughtException', err.stack ?? err));
process.on('unhandledRejection', (err) => logError('unhandledRejection', err));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4321;
const SERVER_VERSION = String(Date.now());
const PROJECT_ROOT = path.join(__dirname, '..');
const profiles = createProfiles(process.env.PRESETS_FILE ?? path.join(PROJECT_ROOT, 'presets.json'));
const store = profiles.store;
const soundsStore = createStore<Sound>(process.env.SOUNDS_FILE ?? path.join(PROJECT_ROOT, 'sounds.json'));
interface EqPreset {
  id: string;
  name: string;
  bands: number[];
}
const eqPresetsStore = createStore<EqPreset>(process.env.EQ_PRESETS_FILE ?? path.join(PROJECT_ROOT, 'eq-presets.json'));
const eqRulesStore = createStore<EqRule>(process.env.EQ_RULES_FILE ?? path.join(PROJECT_ROOT, 'eq-rules.json'));
const GET_PROGRAMS_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'get-programs.ps1');
const CS2_TOKEN_FILE = path.join(PROJECT_ROOT, 'cs2-token.txt');
const CS2_CFG_NAME = 'gamestate_integration_rigdeck.cfg';
const CS2_CFG_SUBDIR = path.join('steamapps', 'common', 'Counter-Strike Global Offensive', 'game', 'csgo', 'cfg');
const CS2_ONLINE_MS = 35000;
const CS2_DIR_TTL_MS = 60000;

function loadCs2Token(): string {
  if (fs.existsSync(CS2_TOKEN_FILE)) return fs.readFileSync(CS2_TOKEN_FILE, 'utf8').trim();
  const token = randomUUID();
  fs.writeFileSync(CS2_TOKEN_FILE, token);
  return token;
}
const cs2Token = loadCs2Token();
let cs2State: Cs2State = EMPTY_CS2;

let cs2DirCache: { value: string | null; at: number } | null = null;
async function findCs2CfgDir(): Promise<string | null> {
  if (cs2DirCache && Date.now() - cs2DirCache.at < CS2_DIR_TTL_MS) return cs2DirCache.value;
  let value: string | null = null;
  const steam = (await runPsScript('fast', 'get-steam-path.ps1')).trim();
  if (steam) {
    const vdf = path.join(steam, 'steamapps', 'libraryfolders.vdf');
    const libs = [steam, ...(fs.existsSync(vdf) ? libraryPathsOf(fs.readFileSync(vdf, 'utf8')) : [])];
    const lib = libs.find((l) => fs.existsSync(path.join(l, 'steamapps', 'appmanifest_730.acf')));
    if (lib) value = path.join(lib, CS2_CFG_SUBDIR);
  }
  cs2DirCache = { value, at: Date.now() };
  return value;
}

function runPowershell<T>(scriptPath: string, parse: (stdout: string) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { maxBuffer: 1024 * 1024 * 10 },
      (err, stdout) => {
        if (err) return reject(err);
        resolve(parse(stdout));
      }
    );
  });
}

async function getMonitors(): Promise<Monitor[]> {
  return parseMonitorsOutput(await runPsScript('fast', 'get-monitors.ps1'));
}

let programsCache: Promise<Program[]> | null = null;
function getPrograms(): Promise<Program[]> {
  if (programsCache) return programsCache;
  programsCache = runPowershell(GET_PROGRAMS_SCRIPT, parseProgramsOutput).catch((e) => {
    programsCache = null;
    throw e;
  });
  return programsCache;
}

const app = Fastify({ logger: false });

app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
  const text = body as string;
  if (!text) return done(null, {});
  try {
    done(null, JSON.parse(text));
  } catch (err) {
    done(err as Error, undefined);
  }
});

app.addHook('onRequest', (request, _reply, done) => {
  (request as { startTime?: number }).startTime = Date.now();
  done();
});

app.addHook('preHandler', (request, _reply, done) => {
  if (['POST', 'PUT', 'DELETE'].includes(request.method)) {
    log(`${request.method} ${request.url} body:`, JSON.stringify(request.body ?? {}));
  }
  done();
});

app.addHook('onResponse', (request, reply, done) => {
  const start = (request as { startTime?: number }).startTime ?? Date.now();
  const ms = Date.now() - start;
  if (shouldLogResponse(request.method, reply.statusCode, ms)) {
    const line = `${request.method} ${request.url} ${reply.statusCode} ${ms}ms`;
    if (reply.statusCode >= 400) logError(line);
    else log(line);
  }
  done();
});

await app.register(fastifyStatic, { root: path.join(PROJECT_ROOT, 'public') });

app.get('/api/version', async () => ({ version: SERVER_VERSION }));

app.get('/api/presets', async () => store.list());

app.get('/api/presets/running', async (_request, reply) => {
  try {
    const names: string[] = JSON.parse(await runPsScript('fast', 'get-process-names.ps1'));
    const running = new Set(names.map((n) => n.toLowerCase()));
    return { ids: runningPresetIds(store.list(), running) };
  } catch (e) {
    const err = e as Error;
    logError('GET /api/presets/running failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

function fsFolderPathError(body: Partial<Preset>): string | null {
  if (body.kind === 'widget' && !WIDGET_TYPES.includes(body.widget?.type ?? '')) return 'widget desconhecido';
  if (body.stateSource && !(STATE_SOURCES as readonly string[]).includes(body.stateSource)) return 'estado desconhecido';
  if (body.iconImage && (!body.iconImage.startsWith('data:image/') || body.iconImage.length > 200000)) return 'imagem inválida';
  if (body.size !== undefined && !(TILE_SIZES as readonly string[]).includes(body.size)) return 'tamanho inválido';
  if (body.kind !== 'fs-folder') return null;
  const p = body.path;
  if (!p || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) {
    return 'caminho invalido ou nao e uma pasta';
  }
  return null;
}

app.post<{ Body: Partial<Preset> }>('/api/presets', async (request, reply) => {
  const error = fsFolderPathError(request.body);
  if (error) return reply.code(400).send({ error });
  const preset = { ...request.body, id: request.body.id ?? randomUUID() } as Preset;
  const created = store.create(preset);
  emit({ type: 'presets-changed' });
  return created;
});

app.put<{ Params: { id: string }; Body: Partial<Preset> }>('/api/presets/:id', async (request, reply) => {
  const error = fsFolderPathError(request.body);
  if (error) return reply.code(400).send({ error });
  const updated = store.update(request.params.id, request.body);
  if (!updated) return reply.code(404).send({ error: 'not found' });
  emit({ type: 'presets-changed' });
  return updated;
});

app.delete<{ Params: { id: string } }>('/api/presets/:id', async (request) => {
  store.remove(request.params.id);
  emit({ type: 'presets-changed' });
  return { ok: true };
});

app.post<{ Params: { id: string }; Body: { direction?: string } }>('/api/presets/:id/move', async (request, reply) => {
  const direction = request.body.direction === 'up' ? 'up' : 'down';
  const list = store.list();
  const idx = list.findIndex((p) => p.id === request.params.id);
  if (idx === -1) return reply.code(404).send({ error: 'not found' });

  const item = list[idx];
  const siblings = list
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => (p.parentId ?? null) === (item.parentId ?? null));
  const pos = siblings.findIndex(({ p }) => p.id === item.id);
  const swapPos = direction === 'up' ? pos - 1 : pos + 1;
  if (swapPos < 0 || swapPos >= siblings.length) return list;

  const otherIdx = siblings[swapPos].i;
  [list[idx], list[otherIdx]] = [list[otherIdx], list[idx]];
  store.replaceAll(list);
  emit({ type: 'presets-changed' });
  return list;
});

app.post<{ Body: { parentId?: string | null; ids?: unknown } }>('/api/presets/reorder', async (request, reply) => {
  const { parentId, ids } = request.body;
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
    return reply.code(400).send({ error: 'ids invalido' });
  }
  let result: Preset[];
  try {
    result = reorderSiblings(store.list(), parentId ?? null, ids);
  } catch (e) {
    return reply.code(400).send({ error: (e as Error).message });
  }
  store.replaceAll(result);
  emit({ type: 'presets-changed' });
  return result;
});

app.get('/api/monitors', async (_request, reply) => {
  try {
    return await getMonitors();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/monitors failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get('/api/programs', async (_request, reply) => {
  try {
    return await getPrograms();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/programs failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post('/api/programs/refresh', async (_request, reply) => {
  programsCache = null;
  try {
    return await getPrograms();
  } catch (e) {
    const err = e as Error;
    logError('POST /api/programs/refresh failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get('/api/widgets/games', async (_request, reply) => {
  try {
    return { stores: groupGames(await getPrograms()) };
  } catch (e) {
    const err = e as Error;
    logError('GET /api/widgets/games failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Body: { target?: string } }>('/api/widgets/games/launch', async (request, reply) => {
  const target = request.body.target;
  const programs = await getPrograms();
  if (!target || !programs.some((p) => p.category === 'game' && p.target === target)) {
    return reply.code(400).send({ error: 'jogo desconhecido' });
  }
  launch(target);
  return { ok: true };
});

app.get('/api/apps', async (_request, reply) => {
  try {
    return await getOpenApps();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/apps failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Params: { pid: string } }>('/api/apps/:pid/close', async (request, reply) => {
  const pid = Number(request.params.pid);
  try {
    const found = (await getOpenApps()).find((a) => a.pid === pid);
    if (!found) return reply.code(404).send({ error: 'app nao encontrado' });
    log(`apps/close: pid ${pid} (${found.processName}), ${found.hwnds.length} janela(s)`);
    for (const hwnd of found.hwnds) await runPsScript('fast', 'close-window.ps1', { Hwnd: hwnd });
    return { ok: true, closed: found.hwnds.length };
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/apps/${pid}/close failed:`, err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Params: { pid: string } }>('/api/apps/:pid/kill', async (request, reply) => {
  const pid = Number(request.params.pid);
  try {
    const found = (await getOpenApps()).find((a) => a.pid === pid);
    if (!found) return reply.code(404).send({ error: 'app nao encontrado' });
    if (!canKill(found, process.pid)) return reply.code(400).send({ error: 'processo protegido do Windows' });
    log(`apps/kill: pid ${pid} (${found.processName})`);
    return await killByPid(pid);
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/apps/${pid}/kill failed:`, err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get('/api/active-window', async (_request, reply) => {
  try {
    return JSON.parse(await runPsScript('fast', 'get-foreground-process.ps1', {}, 5000));
  } catch (e) {
    return reply.code(500).send({ ok: false, error: (e as Error).message });
  }
});

app.get('/api/media/now-playing', async (_request, reply) => {
  try {
    return JSON.parse(await runPsScript('fast', 'get-now-playing.ps1', {}, 8000));
  } catch (e) {
    return reply.code(500).send({ ok: false, error: (e as Error).message });
  }
});

let coverCache: { key: string; mime: string | null; bytes: Buffer | null } | null = null;
app.post<{ Body: { position?: number } }>('/api/media/seek', async (request, reply) => {
  const position = Number(request.body?.position);
  if (!Number.isFinite(position) || position < 0 || position > 86400) return reply.code(400).send({ error: 'posicao invalida' });
  try {
    const result = JSON.parse(await runPsScript('fast', 'seek-media.ps1', { Position: Math.round(position) }, 10000));
    if (!result.ok) return reply.code(409).send({ error: result.error });
    return result;
  } catch (e) {
    logError('POST /api/media/seek failed:', (e as Error).message);
    return reply.code(500).send({ error: (e as Error).message });
  }
});

app.get('/api/media/cover', async (_request, reply) => {
  try {
    const np = JSON.parse(await runPsScript('fast', 'get-now-playing.ps1', {}, 8000));
    if (!np.ok || !np.title) return reply.code(404).send({ error: 'nada tocando' });
    const key = `${np.title}|${np.artist ?? ''}`;
    if (!coverCache || coverCache.key !== key) {
      const cover = JSON.parse(await runPsScript('fast', 'get-media-cover.ps1', {}, 10000));
      if (cover.error) return reply.code(500).send({ error: cover.error });
      coverCache = {
        key,
        mime: cover.mime ?? null,
        bytes: cover.mime ? Buffer.from(cover.base64, 'base64') : null,
      };
    }
    if (!coverCache.bytes || !coverCache.mime) return reply.code(404).send({ error: 'sem capa' });
    reply.header('Content-Type', coverCache.mime);
    reply.header('Cache-Control', 'no-store');
    return reply.send(coverCache.bytes);
  } catch (e) {
    return reply.code(500).send({ error: (e as Error).message });
  }
});

let currentStates: Record<string, boolean> = {};
let statesBusy = false;
async function statesTick(): Promise<void> {
  if (statesBusy || subscriberCount() === 0) return;
  const fontes = usedSources(store.list());
  if (fontes.length === 0) return;
  statesBusy = true;
  try {
    const states = await readStates(fontes, { obs: sendObsRequest, audio: getAudioState });
    if (!sameStates(currentStates, states)) {
      currentStates = states;
      emit({ type: 'states', states: currentStates });
    }
  } catch (e) {
    logError('leitura de estados falhou:', (e as Error).message);
  } finally {
    statesBusy = false;
  }
}

let netPrev: NetSample | null = null;
app.get('/api/widgets/network', async (_request, reply) => {
  try {
    const raw = JSON.parse(await runPsScript('fast', 'get-net-stats.ps1'));
    const cur = { rx: Number(raw.rx), tx: Number(raw.tx), at: Date.now() };
    const { ssid, signal } = parseWlan(String(raw.wlan ?? ''));
    const speed = rates(netPrev, cur);
    netPrev = cur;
    return { ...speed, ssid, signal };
  } catch (e) {
    const err = e as Error;
    logError('GET /api/widgets/network failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get<{ Querystring: { q?: string } }>('/api/widgets/weather/cities', async (request, reply) => {
  const q = String(request.query.q ?? '').trim();
  if (q.length < 2 || q.length > 60) return reply.code(400).send({ error: 'busca de 2 a 60 caracteres' });
  try {
    return await searchCities(q);
  } catch (e) {
    logError('GET /api/widgets/weather/cities failed:', (e as Error).message);
    return reply.code(502).send({ error: 'busca de cidade indisponivel' });
  }
});

app.get<{ Querystring: { city?: string } }>('/api/widgets/weather', async (request, reply) => {
  const city = (request.query.city ?? '').trim();
  if (city.length < 1 || city.length > 60) return reply.code(400).send({ error: 'cidade obrigatoria (1 a 60 caracteres)' });
  try {
    return await getWeather(city);
  } catch (e) {
    const err = e as Error;
    if (err.message === 'cidade nao encontrada') return reply.code(404).send({ error: err.message });
    logError('GET /api/widgets/weather failed:', err.message);
    return reply.code(502).send({ error: err.message });
  }
});

app.post<{ Body: Cs2Payload }>('/api/cs2/gsi', async (request, reply) => {
  if (request.body?.auth?.token === cs2Token) cs2State = applyGsi(cs2State, request.body, Date.now());
  return reply.code(204).send();
});

app.get('/api/widgets/cs2', async () => {
  const dir = await findCs2CfgDir();
  return {
    ...cs2State,
    connected: cs2State.connected && Date.now() - cs2State.updatedAt < CS2_ONLINE_MS,
    now: Date.now(),
    installed: dir !== null && fs.existsSync(path.join(dir, CS2_CFG_NAME)),
  };
});

app.post('/api/cs2/install', async (_request, reply) => {
  const dir = await findCs2CfgDir();
  if (!dir) return reply.code(404).send({ error: 'CS2 nao encontrado' });
  const file = path.join(dir, CS2_CFG_NAME);
  fs.writeFileSync(file, cfgText(cs2Token, PORT));
  log(`cs2/install: ${file}`);
  return { ok: true, path: file };
});

app.get('/api/export', async (_request, reply) => {
  const date = new Date().toISOString().slice(0, 10);
  reply.header('Content-Disposition', `attachment; filename="rigdeck-backup-${date}.json"`);
  return store.list();
});

app.post<{ Body: Preset[] }>('/api/import', { bodyLimit: 50 * 1024 * 1024 }, async (request, reply) => {
  const data = request.body;
  if (!Array.isArray(data)) return reply.code(400).send({ error: 'esperado um array de presets' });
  store.replaceAll(data);
  emit({ type: 'presets-changed' });
  log(`import: substituiu store por ${data.length} itens`);
  return { ok: true, count: data.length };
});

app.get<{ Params: { index: string } }>('/api/screens/:index', async (request, reply) => {
  const index = Number(request.params.index);
  if (!Number.isInteger(index) || index < 0) return reply.code(400).send({ error: 'indice invalido' });
  try {
    const image = await captureScreen(index);
    reply.header('Content-Type', 'image/jpeg');
    reply.header('Cache-Control', 'no-store');
    return reply.send(image);
  } catch (e) {
    if (e instanceof MonitorNotFoundError) return reply.code(404).send({ error: e.message });
    logError(`GET /api/screens/${index} failed:`, (e as Error).message);
    return reply.code(500).send({ error: (e as Error).message });
  }
});

app.get<{ Querystring: { url?: string } }>('/api/link-meta', async (request, reply) => {
  const url = String(request.query.url ?? '');
  if (!/^https?:\/\//i.test(url) || url.length > 2000) return reply.code(400).send({ error: 'url invalida' });
  try {
    return { title: await getLinkTitle(url) };
  } catch (e) {
    return reply.code(400).send({ error: (e as Error).message });
  }
});

app.get('/api/connect', async () => {
  const virtual = (name: string) => Number(/vethernet|virtual|vmware|wsl|docker|vpn|radmin|hamachi|tailscale|zerotier/i.test(name));
  const found = Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => ({ name, url: `http://${i.address}:${PORT}/` })))
    .sort((a, b) => virtual(a.name) - virtual(b.name));
  return Promise.all(found.map(async (e) => ({ ...e, svg: await QRCode.toString(e.url, { type: 'svg', margin: 2 }) })));
});

app.get('/api/profiles', async () => profiles.summary());

app.post<{ Body: { name?: string; copyCurrent?: boolean } }>('/api/profiles', async (request, reply) => {
  const name = String(request.body?.name ?? '').trim();
  if (!name || name.length > 40) return reply.code(400).send({ error: 'nome de 1 a 40 caracteres' });
  const profile = profiles.create(name, request.body?.copyCurrent === true);
  emit({ type: 'profile-changed' });
  return profile;
});

app.post<{ Params: { id: string } }>('/api/profiles/:id/activate', async (request, reply) => {
  if (!profiles.activate(request.params.id)) return reply.code(404).send({ error: 'perfil nao encontrado' });
  emit({ type: 'profile-changed' });
  return { ok: true };
});

app.delete<{ Params: { id: string } }>('/api/profiles/:id', async (request, reply) => {
  if (!profiles.remove(request.params.id)) return reply.code(400).send({ error: 'esse perfil nao pode ser apagado' });
  emit({ type: 'profile-changed' });
  return { ok: true };
});

app.get('/api/profiles/prefs', async () => profiles.prefs());

app.put<{ Body: { visibleStats?: unknown; weatherCity?: unknown } }>('/api/profiles/prefs', async (request, reply) => {
  const { visibleStats, weatherCity } = request.body ?? {};
  const patch: { visibleStats?: string[]; weatherCity?: string } = {};
  if (visibleStats !== undefined) {
    if (!Array.isArray(visibleStats) || visibleStats.length > 20 || !visibleStats.every((k) => typeof k === 'string' && /^[a-zA-Z0-9]{1,20}$/.test(k))) {
      return reply.code(400).send({ error: 'lista de estatisticas invalida' });
    }
    patch.visibleStats = visibleStats;
  }
  if (weatherCity !== undefined) {
    if (typeof weatherCity !== 'string' || weatherCity.length > 100) return reply.code(400).send({ error: 'cidade invalida' });
    patch.weatherCity = weatherCity;
  }
  profiles.setPrefs(patch);
  emit({ type: 'prefs-changed' });
  return profiles.prefs();
});

app.post<{ Body: { theme?: string } }>('/api/profiles/theme', async (request, reply) => {
  const theme = String(request.body?.theme ?? '');
  if (!/^[a-z-]{1,30}$/.test(theme)) return reply.code(400).send({ error: 'tema invalido' });
  profiles.setTheme(theme);
  emit({ type: 'profile-changed' });
  return { ok: true };
});

app.post<{ Params: { id: string }; Body: { profileId?: string } }>('/api/presets/:id/copy', async (request, reply) => {
  if (!profiles.copyTo(request.params.id, String(request.body?.profileId ?? ''))) {
    return reply.code(400).send({ error: 'nao deu para copiar para esse perfil' });
  }
  return { ok: true };
});

app.get('/api/fps', async (_request, reply) => {
  try {
    return JSON.parse(await runPsScript('fast', 'get-fps.ps1'));
  } catch (e) {
    logError('GET /api/fps failed:', (e as Error).message);
    return reply.code(500).send({ error: 'fps indisponivel' });
  }
});

app.get('/api/stats', async (_request, reply) => {
  try {
    return await getStats();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/stats failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get<{ Querystring: { path?: string } }>('/api/icon', async (request, reply) => {
  const target = request.query.path;
  if (!target || !/^[a-zA-Z]:\\/.test(target) || !fs.statSync(target, { throwIfNoEntry: false })?.isFile()) {
    return reply.code(404).send();
  }
  const buf = await extractIcon(target);
  if (!buf) return reply.code(404).send();
  reply.header('Content-Type', 'image/png');
  reply.header('Cache-Control', 'public, max-age=86400');
  return reply.send(buf);
});

app.get<{ Querystring: { name?: string; target?: string } }>('/api/icon/lookup', async (request, reply) => {
  const { name, target } = request.query;
  if (!name) return reply.code(400).send({ error: 'name obrigatorio' });
  try {
    const filePath = await lookupIcon(name, target);
    if (!filePath) return reply.code(404).send();
    reply.header('Content-Type', 'image/jpeg');
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(fs.createReadStream(filePath));
  } catch (e) {
    const err = e as Error;
    logError('GET /api/icon/lookup failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get('/api/audio', async (_request, reply) => {
  try {
    return await getAudioState();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/audio failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Body: { volume?: number; muted?: boolean } }>('/api/audio/master', async (request, reply) => {
  try {
    await setAudioVolume({ target: 'master', volume: request.body.volume, muted: request.body.muted });
    return { ok: true };
  } catch (e) {
    const err = e as Error;
    logError('POST /api/audio/master failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Body: { volume?: number; muted?: boolean } }>('/api/audio/mic', async (request, reply) => {
  try {
    await setAudioVolume({ target: 'mic', volume: request.body.volume, muted: request.body.muted });
    return { ok: true };
  } catch (e) {
    const err = e as Error;
    logError('POST /api/audio/mic failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Params: { pid: string }; Body: { volume?: number; muted?: boolean } }>(
  '/api/audio/session/:pid',
  async (request, reply) => {
    try {
      await setAudioVolume({ target: 'session', pid: request.params.pid, volume: request.body.volume, muted: request.body.muted });
      return { ok: true };
    } catch (e) {
      const err = e as Error;
      logError(`POST /api/audio/session/${request.params.pid} failed:`, err.message);
      return reply.code(500).send({ error: err.message });
    }
  }
);

app.get<{ Params: { pid: string } }>('/api/audio/session/:pid/output', async (request, reply) => {
  try {
    const result = JSON.parse(
      await runPsScript('fast', 'app-output.ps1', { Action: 'get', ProcessId: Number(request.params.pid) })
    );
    if (!result.ok) throw new Error(result.error || 'falha ao ler a saida do app');
    return { deviceId: result.deviceId ?? null };
  } catch (e) {
    const err = e as Error;
    logError(`GET /api/audio/session/${request.params.pid}/output failed:`, err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Params: { pid: string }; Body: { deviceId?: unknown } }>(
  '/api/audio/session/:pid/output',
  async (request, reply) => {
    const { deviceId } = request.body;
    if (deviceId !== null && typeof deviceId !== 'string') return reply.code(400).send({ error: 'deviceId invalido' });
    if (typeof deviceId === 'string') {
      const devices = await listDevices();
      if (!devices.render.some((d) => d.id === deviceId)) return reply.code(400).send({ error: 'dispositivo desconhecido' });
    }
    try {
      const result = JSON.parse(
        await runPsScript('fast', 'app-output.ps1', {
          Action: 'set',
          ProcessId: Number(request.params.pid),
          DeviceId: deviceId ?? '',
        })
      );
      if (!result.ok) throw new Error(result.error || 'falha ao trocar a saida do app');
      return { ok: true };
    } catch (e) {
      const err = e as Error;
      logError(`POST /api/audio/session/${request.params.pid}/output failed:`, err.message);
      return reply.code(500).send({ error: err.message });
    }
  }
);

app.get('/api/audio/meters', async (request, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const unsubscribe = subscribeMeters((data) => {
    reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
  });
  request.raw.on('close', unsubscribe);
  reply.raw.on('error', unsubscribe);
});

app.get('/api/events', async (request, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const ping = setInterval(() => reply.raw.write(': ping\n\n'), 25000);
  const unsubscribe = subscribe((e) => {
    reply.raw.write(`data: ${JSON.stringify(e)}\n\n`);
  });
  reply.raw.write(`data: ${JSON.stringify({ type: 'states', states: currentStates })}\n\n`);
  const close = () => {
    clearInterval(ping);
    unsubscribe();
  };
  request.raw.on('close', close);
  reply.raw.on('error', close);
});

app.get('/api/audio/eq', async (_request, reply) => {
  try {
    return getEqState();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/audio/eq failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Body: { bands?: unknown } }>('/api/audio/eq', async (request, reply) => {
  try {
    return { ok: true, bands: setEq(request.body.bands) };
  } catch (e) {
    const err = e as Error;
    if (err.message === 'bands precisa ter 10 valores') return reply.code(400).send({ error: err.message });
    logError('POST /api/audio/eq failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get('/api/audio/eq/presets', async () => eqPresetsStore.list().map((p) => ({ ...p, bands: toEqBands(p.bands) })));

app.post<{ Body: { name?: unknown; bands?: unknown } }>('/api/audio/eq/presets', async (request, reply) => {
  let input: { name: string; bands: number[] };
  try {
    input = normalizeEqPreset(request.body);
  } catch (e) {
    return reply.code(400).send({ error: (e as Error).message });
  }
  const existing = eqPresetsStore.list().find((p) => p.name.toLowerCase() === input.name.toLowerCase());
  if (existing) return eqPresetsStore.update(existing.id, { bands: input.bands });
  return eqPresetsStore.create({ id: randomUUID(), name: input.name, bands: input.bands });
});

app.delete<{ Params: { id: string } }>('/api/audio/eq/presets/:id', async (request) => {
  eqPresetsStore.remove(request.params.id);
  return { ok: true };
});

app.get('/api/audio/eq/rules', async () => eqRulesStore.list().map((r) => ({ ...r, bands: toEqBands(r.bands) })));

app.post<{ Body: { process?: unknown; presetName?: unknown; bands?: unknown } }>('/api/audio/eq/rules', async (request, reply) => {
  let procName: string;
  let preset: { name: string; bands: number[] };
  try {
    procName = normalizeProcessName(request.body.process);
    preset = normalizeEqPreset({ name: request.body.presetName, bands: request.body.bands });
  } catch (e) {
    return reply.code(400).send({ error: (e as Error).message });
  }
  const existing = eqRulesStore.list().find((r) => r.process === procName);
  if (existing) return eqRulesStore.update(existing.id, { presetName: preset.name, bands: preset.bands });
  return eqRulesStore.create({ id: randomUUID(), process: procName, presetName: preset.name, bands: preset.bands });
});

app.delete<{ Params: { id: string } }>('/api/audio/eq/rules/:id', async (request) => {
  eqRulesStore.remove(request.params.id);
  return { ok: true };
});

const APO_DEVICE_SELECTOR = 'C:\\Program Files\\EqualizerAPO\\DeviceSelector.exe';

app.get('/api/audio/devices', async (_request, reply) => {
  try {
    return await listDevices();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/audio/devices failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post<{ Body: { id?: unknown; flow?: unknown } }>('/api/audio/devices/default', async (request, reply) => {
  const { id, flow } = request.body;
  if (flow !== 'render' && flow !== 'capture') return reply.code(400).send({ error: 'flow invalido' });
  if (typeof id !== 'string') return reply.code(400).send({ error: 'dispositivo desconhecido' });
  try {
    await setDefaultDevice(id, flow);
    return { ok: true };
  } catch (e) {
    const err = e as Error;
    if (err.message === 'dispositivo desconhecido') return reply.code(400).send({ error: err.message });
    logError('POST /api/audio/devices/default failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.post('/api/audio/apo/open', async (_request, reply) => {
  if (!fs.existsSync(APO_DEVICE_SELECTOR)) return reply.code(404).send({ error: 'Equalizer APO nao instalado' });
  launch(APO_DEVICE_SELECTOR);
  return { ok: true };
});

app.get('/api/audio/voice', async () => getVoiceState());

app.post<{ Body: { voice?: string; pitch?: number; enabled?: boolean } }>('/api/audio/voice', async (request, reply) => {
  try {
    return await setVoiceEffect({ voice: request.body.voice, pitch: request.body.pitch, enabled: request.body.enabled });
  } catch (e) {
    const err = e as Error;
    logError('POST /api/audio/voice failed:', err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get('/api/obs/scenes', async () => {
  try {
    const { scenes } = (await sendObsRequest('GetSceneList')) as { scenes: Array<{ sceneName: string }> };
    return scenes.map((s) => s.sceneName);
  } catch {
    return [];
  }
});

app.get('/api/sounds', async () => soundsStore.list());

app.post<{ Body: { name?: string; path?: string; keybind?: string } }>('/api/sounds', async (request, reply) => {
  const { name, path: soundPath, keybind } = request.body;
  if (!name || (!soundPath && !keybind)) {
    return reply.code(400).send({ error: 'nome e (caminho ou atalho) obrigatorios' });
  }
  if (soundPath && !fs.existsSync(soundPath)) {
    return reply.code(400).send({ error: 'arquivo nao encontrado nesse caminho' });
  }
  if (keybind) {
    try {
      translateKeybind(keybind);
    } catch (e) {
      return reply.code(400).send({ error: `atalho invalido: ${(e as Error).message}` });
    }
  }
  return soundsStore.create({ id: randomUUID(), name, path: soundPath ?? null, keybind: keybind ?? null });
});

app.delete<{ Params: { id: string } }>('/api/sounds/:id', async (request) => {
  soundsStore.remove(request.params.id);
  return { ok: true };
});

app.post<{ Params: { id: string } }>('/api/sounds/:id/play', async (request, reply) => {
  const sound = soundsStore.get(request.params.id);
  if (!sound) return reply.code(404).send({ error: 'not found' });
  try {
    return sound.keybind ? await sendKey(translateKeybind(sound.keybind)) : await playSound(sound.path!);
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/sounds/${request.params.id}/play failed:`, err.message);
    return reply.code(500).send({ error: err.message });
  }
});

app.get('/api/states', async () => currentStates);

const LOCAL_IPS = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

app.get('/api/client', async (request) => ({ local: LOCAL_IPS.includes(request.ip) }));

app.get('/api/fs/roots', async () => ({ entries: listRoots() }));

app.post<{ Body: { start?: string } }>('/api/fs/pick-folder', async (request, reply) => {
  if (!LOCAL_IPS.includes(request.ip)) return reply.code(403).send({ error: 'so no proprio PC' });
  const start = request.body.start;
  try {
    return JSON.parse(await runPsScript('launch', 'pick-folder.ps1', start ? { Start: start } : {}, 300000));
  } catch (e) {
    return reply.code(500).send({ error: (e as Error).message });
  }
});

app.get<{ Querystring: { path?: string } }>('/api/fs/list', async (request, reply) => {
  const target = request.query.path;
  if (!target) return reply.code(400).send({ error: 'path obrigatorio' });
  try {
    if (!fs.statSync(target).isDirectory()) return reply.code(400).send({ error: 'nao e uma pasta' });
    return { entries: scanDir(target) };
  } catch {
    return reply.code(404).send({ error: 'pasta nao encontrada' });
  }
});

app.post<{ Body: { path?: string } }>('/api/fs/open', async (request, reply) => {
  const target = request.body.path;
  if (!target || !fs.existsSync(target)) return reply.code(404).send({ error: 'arquivo nao encontrado' });
  log(`fs/open: ${target}`);
  launch(target);
  return { ok: true };
});

app.post<{ Body: { path?: string } }>('/api/fs/kill', async (request, reply) => {
  const target = request.body.path;
  if (!target) return reply.code(400).send({ error: 'path obrigatorio' });
  log(`fs/kill: ${target}`);
  return killByPath(target);
});

app.post<{ Params: { id: string }; Querystring: { variant?: string } }>('/api/presets/:id/run', async (request, reply) => {
  const preset = store.get(request.params.id);
  if (!preset) return reply.code(404).send({ error: 'not found' });
  let run = preset;
  if (request.query.variant === 'double') {
    if (!preset.doubleSteps?.length) return reply.code(400).send({ error: 'sem passos de toque duplo' });
    run = { ...preset, steps: preset.doubleSteps };
  }
  log(`running preset "${preset.name}" (${preset.id}):`, JSON.stringify(run.steps));
  reply.hijack();
  reply.raw.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
  try {
    const monitors = await getMonitors();
    log('monitors detected:', JSON.stringify(monitors));
    const results = await runPreset(run, monitors, (entry, index, total) => {
      reply.raw.write(JSON.stringify({ type: 'step', index, total, ...entry }) + '\n');
    });
    log(`preset "${preset.name}" results:`, JSON.stringify(results));
    const failed = results.filter((r) => !r.ok);
    if (failed.length) logError(`preset "${preset.name}" step failures:`, JSON.stringify(failed));
    reply.raw.write(JSON.stringify({ type: 'done', results }) + '\n');
    statesTick();
    reply.raw.end();
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/presets/${request.params.id}/run failed:`, err.stack ?? err.message);
    reply.raw.write(JSON.stringify({ type: 'error', error: err.message }) + '\n');
    reply.raw.end();
  }
});

app.post<{ Params: { id: string } }>('/api/presets/:id/kill', async (request, reply) => {
  const preset = store.get(request.params.id);
  if (!preset) return reply.code(404).send({ error: 'not found' });
  log(`killing processes for preset "${preset.name}" (${preset.id})`);
  try {
    const results = await killPreset({ ...preset, steps: [...(preset.steps ?? []), ...(preset.doubleSteps ?? [])] });
    log(`kill results for "${preset.name}":`, JSON.stringify(results));
    return { results };
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/presets/${request.params.id}/kill failed:`, err.stack ?? err.message);
    return reply.code(500).send({ error: err.message });
  }
});

const MEDIA_ACTIONS = ['PLAY_PAUSE', 'NEXT', 'PREV', 'VOLUME_UP', 'VOLUME_DOWN', 'MUTE'];
app.post<{ Params: { action: string } }>('/api/media/:action', async (request, reply) => {
  const action = request.params.action.toUpperCase();
  if (!MEDIA_ACTIONS.includes(action)) return reply.code(400).send({ error: 'acao invalida' });
  try {
    const results = await runPreset({ id: 'media-bar', steps: [{ type: 'key', key: action }] } as Preset, []);
    return { results };
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/media/${action} failed:`, err.stack ?? err.message);
    return reply.code(500).send({ error: err.message });
  }
});

if (process.env.NODE_ENV !== 'test') {
  app.listen({ port: PORT, host: '0.0.0.0' }, (err, address) => {
    if (err) {
      logError('failed to start server:', err);
      process.exit(1);
    }
    log(`rigdeck server on ${address}`);
  });

  startDeckHotkey(PORT);

  let eqAutoState: EqAutoState = { activeRuleId: null, savedBands: null };
  let eqAutoBusy = false;
  async function eqAutoTick(): Promise<void> {
    const rules = eqRulesStore.list();
    if (rules.length === 0 && !eqAutoState.activeRuleId) return;
    const eq = getEqState();
    if (!eq.installed) return;
    const names: string[] = JSON.parse(await runPsScript('fast', 'get-process-names.ps1'));
    const running = new Set(names.map((n) => n.toLowerCase()));
    const converted = rules.map((r) => ({ ...r, bands: toEqBands(r.bands) }));
    const { apply, next } = decideEqAction(converted, running, eqAutoState, eq.bands);
    if (apply) setEq(apply);
    eqAutoState = next;
  }
  setInterval(statesTick, 2000);
  setInterval(async () => {
    if (eqAutoBusy) return;
    eqAutoBusy = true;
    try {
      await eqAutoTick();
    } catch (e) {
      logError('EQ automatico falhou:', (e as Error).message);
    } finally {
      eqAutoBusy = false;
    }
  }, 3000);
}

export { app };
