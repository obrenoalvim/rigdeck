import { STATUS_CODES } from 'node:http';
import Fastify, { type FastifyReply } from 'fastify';
import fastifyStatic from '@fastify/static';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createStore, reorderSiblings } from './lib/presets-store.js';
import { BUNDLE_MAX_ITEMS, planBundle } from './lib/bundle.js';
import { parseMonitorsOutput } from './lib/monitors.js';
import { parseProgramsOutput } from './lib/programs.js';
import { runPreset, killPreset, killByPath, killByPid, normalizeMac, playSound, powerAction, processNameFor, sendKey, sendText, setClipboard } from './lib/executor.js';
import { getOpenApps, canKill, focusWindow, pickFocusWindow } from './lib/apps.js';
import { createSleepTimer, sleepRequestError, type SleepAction } from './lib/sleep-timer.js';
import { runPsScript } from './lib/ps-worker.js';
import { clipboardHandler, readClipboardOnce } from './lib/clipboard.js';
import { receiveFile } from './lib/receive.js';
import { attachmentOf, OUTBOX_LIST_MAX, openOutbox, outboxBusy, OutboxGoneError, rangeOf, scanOutbox, takeOutboxSlot, type OpenedOutbox } from './lib/outbox.js';
import { launch } from './lib/launch.js';
import { extractIcon } from './lib/icons.js';
import { lookupIcon } from './lib/icon-fetch.js';
import { KeyedError, bodyOf, errorBody, toBody, type MessageBody } from './lib/messages.js';
import { getStats } from './lib/stats.js';
import { captureScreen, MonitorNotFoundError } from './lib/screens.js';
import { scanDir, listRoots } from './lib/fs-scan.js';
import { log, logError, shouldLogResponse } from './lib/log.js';
import { isLocalHost, isSameOrigin, parseAllowedHosts } from './lib/origin.js';
import { emit, subscribe, subscriberCount } from './lib/events.js';
import { translateKeybind } from './lib/keybind.js';
import { isPresentationKey, presentationSendKey } from './lib/presentation.js';
import { decideShortcut, shortcutView } from './lib/shortcuts.js';
import {
  getAudioState,
  setAudioVolume,
  subscribeMeters,
  getEqState,
  setEq,
  normalizeEqPreset,
  getVoiceState,
  setVoiceEffect,
  stopMeterStream,
  toEqBands,
} from './lib/audio.js';
import { listDevices, setDefaultDevice } from './lib/audio-devices.js';
import { sendObsRequest } from './lib/obs.js';
import { decideEqAction, normalizeProcessName, type EqAutoState, type EqRule } from './lib/eq-auto.js';
import { runningPresetIds } from './lib/running.js';
import { groupGames } from './lib/games.js';
import { parseWlan, rates, type NetSample } from './lib/network.js';
import { getWeather, searchCities } from './lib/weather.js';
import { CURRENCIES, getQuote } from './lib/currency.js';
import { createUptime, uptimeError } from './lib/uptime.js';
import { createFeed, feedError } from './lib/feed.js';
import { webhookError } from './lib/webhook.js';
import { createLyrics } from './lib/lyrics.js';
import { dismissNotification, listNotifications, notificationIcon, openNotification } from './lib/notifications.js';
import { getNightLight, setNightLight } from './lib/night-light.js';
import { brightness, BrightnessError } from './lib/brightness.js';
import { readDisks } from './lib/disks.js';
import { readBatteries } from './lib/battery.js';
import { checkKill, parseKill, serverRows, serversDeps } from './lib/servers.js';
import { getLinkTitle } from './lib/link-meta.js';
import { createProfiles, isAccentColor } from './lib/profiles.js';
import { backupFileOf, isBackupDate, keepBeforeRestore, readBackups } from './lib/backups.js';
import { ALL_VERSION, countSchedules, pausedAfterImport, planImportAll, replaceFiles, type EqPreset } from './lib/transfer-all.js';
import os from 'node:os';
import QRCode from 'qrcode';
import { applyGsi, cfgText, EMPTY_CS2, libraryPathsOf, liveBomb, type Cs2State, type Cs2Payload } from './lib/cs2.js';
import { POWER_ACTIONS, STATE_SOURCES, TILE_SIZES, WIDGET_TYPES, WINDOW_ACTIONS, type Monitor, type PowerAction, type Preset, type PresetStep, type Program, type Sound, type WindowAction } from './types.js';
import { readStates, sameStates, usedSources } from './lib/states.js';
import { startDeckHotkey } from './lib/deck-window.js';
import { publicVersion, versionHtml } from './lib/static-version.js';
import { dueNow, hasPowerStep, isValidSchedule, scheduleRunOf, withoutBadSchedule, type ScheduleRun } from './lib/schedule.js';
import { AltSides, stepsChanged } from './lib/alt-side.js';
import { parseTouchActions, touchpad, type TouchAction } from './lib/touchpad.js';
import { APPROVAL_COOKIE, APPROVAL_INVITE_URL, APPROVAL_PAGE, APPROVAL_STATUS_URL, cookieLine, cookieOf, createApprovals, isThisPc } from './lib/approval.js';

process.on('uncaughtException', (err) => logError('uncaughtException', err.stack ?? err));
process.on('unhandledRejection', (err) => logError('unhandledRejection', err));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4321;
const SERVER_VERSION = String(Date.now());
const PROJECT_ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const PRESETS_FILE = process.env.PRESETS_FILE ?? path.join(PROJECT_ROOT, 'presets.json');
const SOUNDS_FILE = process.env.SOUNDS_FILE ?? path.join(PROJECT_ROOT, 'sounds.json');
const EQ_PRESETS_FILE = process.env.EQ_PRESETS_FILE ?? path.join(PROJECT_ROOT, 'eq-presets.json');
const EQ_RULES_FILE = process.env.EQ_RULES_FILE ?? path.join(PROJECT_ROOT, 'eq-rules.json');
const profiles = createProfiles(PRESETS_FILE);
const store = profiles.store;
const soundsStore = createStore<Sound>(SOUNDS_FILE);
const eqPresetsStore = createStore<EqPreset>(EQ_PRESETS_FILE);
const eqRulesStore = createStore<EqRule>(EQ_RULES_FILE);
const scheduleRuns = new Map<string, ScheduleRun>();
const altSides = new AltSides();
const approvals = createApprovals(process.env.APPROVALS_FILE ?? path.join(PROJECT_ROOT, 'aparelhos.json'));
const sleepTimer = createSleepTimer({ run: (action: SleepAction) => powerAction(action), emit });
const uptime = createUptime();
const feed = createFeed();
const lyrics = createLyrics();
const LYRICS_URL = '/api/media/lyrics';

function recordScheduleRun(preset: Preset, run: ScheduleRun): void {
  scheduleRuns.set(preset.id, run);
  emit({ type: 'schedule-ran', id: preset.id, name: preset.name, ...run });
}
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
const CS2_GSI_URL = '/api/cs2/gsi';
let cs2State: Cs2State = EMPTY_CS2;

function installCs2Cfg(dir: string): void {
  const file = path.join(dir, CS2_CFG_NAME);
  const text = cfgText(cs2Token, PORT);
  try {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, text);
    log(`cs2: integracao gravada em ${file}`);
  } catch (e) {
    logError('cs2: falha gravando a integracao:', (e as Error).message);
  }
}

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
  if (value) installCs2Cfg(value);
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

app.addContentTypeParser('application/octet-stream', (_req, payload, done) => done(null, payload));

app.setErrorHandler((error, _request, reply) => {
  if (!(error instanceof KeyedError)) return reply.send(error);
  return reply.code(500).send({ statusCode: 500, error: STATUS_CODES[500], message: error.message, errorKey: error.key, errorVars: error.vars });
});

app.addHook('onRequest', (request, _reply, done) => {
  (request as { startTime?: number }).startTime = Date.now();
  done();
});

const allowedHosts = parseAllowedHosts(process.env.ALLOWED_HOSTS);
app.addHook('onRequest', async (request, reply) => {
  const { host, origin } = request.headers;
  if (!isLocalHost(host, allowedHosts)) return reply.code(403).send({ error: 'endereco nao liberado, veja ALLOWED_HOSTS no README' });
  if (!isSameOrigin(origin, host, allowedHosts)) return reply.code(403).send({ error: 'pedido de outro site bloqueado' });
});

app.addHook('onRequest', async (request, reply) => {
  const url = request.url.split('?')[0];
  const gate = approvals.gate(isThisPc(request.socket), cookieOf(request.headers.cookie, APPROVAL_COOKIE), url);
  if (gate.pass) {
    (request as { deviceId?: string }).deviceId = gate.device;
    return;
  }
  if (url.startsWith('/api/')) return reply.code(401).send({ error: 'aparelho aguardando aprovação no PC' });
  return reply.redirect(APPROVAL_PAGE);
});

app.addHook('preHandler', (request, _reply, done) => {
  if (['POST', 'PUT', 'DELETE'].includes(request.method) && request.url !== CS2_GSI_URL && request.url !== TOUCHPAD_URL && request.url !== APPROVAL_INVITE_URL && request.url !== RECEIVE_URL) {
    log(`${request.method} ${request.url} body:`, JSON.stringify(logSafe(request.body ?? {})).slice(0, 300));
  }
  done();
});

app.addHook('onResponse', (request, reply, done) => {
  const start = (request as { startTime?: number }).startTime ?? Date.now();
  const ms = Date.now() - start;
  if (request.url !== TOUCHPAD_URL && !request.url.startsWith(LYRICS_URL) && (request.url !== CS2_GSI_URL || reply.statusCode >= 400) && shouldLogResponse(request.method, reply.statusCode, ms, request.url)) {
    const line = `${request.method} ${request.url} ${reply.statusCode} ${ms}ms`;
    if (reply.statusCode >= 400) logError(line);
    else log(line);
  }
  done();
});

await app.register(fastifyStatic, { root: PUBLIC_DIR });

const PAGES: Record<string, string> = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/config/': 'config/index.html',
  '/config/index.html': 'config/index.html',
};
for (const [url, file] of Object.entries(PAGES)) {
  app.get(url, async (_request, reply) => {
    const html = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
    return reply
      .header('Cache-Control', 'no-cache')
      .type('text/html; charset=utf-8')
      .send(versionHtml(html, publicVersion(PUBLIC_DIR)));
  });
}

app.get<{ Params: { version: string; '*': string } }>('/v/:version/*', async (request, reply) => {
  const file = request.params['*'];
  const target = path.join(PUBLIC_DIR, file);
  if (!target.startsWith(PUBLIC_DIR + path.sep) || /\.html$/i.test(file) || !fs.statSync(target, { throwIfNoEntry: false })?.isFile()) {
    return reply.code(404).send();
  }
  const current = request.params.version === publicVersion(PUBLIC_DIR);
  reply.header('Cache-Control', current ? 'public, max-age=31536000, immutable' : 'no-cache');
  return reply.sendFile(file, { cacheControl: false });
});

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
    return reply.code(500).send(errorBody(err));
  }
});

function fsFolderPathError(body: Partial<Preset>): string | null {
  if (body.kind === 'widget' && !WIDGET_TYPES.includes(body.widget?.type ?? '')) return 'widget desconhecido';
  if (body.stateSource && !(STATE_SOURCES as readonly string[]).includes(body.stateSource)) return 'estado desconhecido';
  if (body.iconImage && (!body.iconImage.startsWith('data:image/') || body.iconImage.length > 200000)) return 'imagem inválida';
  if (body.size !== undefined && !(TILE_SIZES as readonly string[]).includes(body.size)) return 'tamanho inválido';
  if (body.confirm !== undefined && body.confirm !== null && typeof body.confirm !== 'boolean') return 'confirmação inválida';
  if (body.kind !== 'fs-folder') return null;
  const p = body.path;
  if (!p || !fs.existsSync(p) || !fs.statSync(p).isDirectory()) {
    return 'caminho invalido ou nao e uma pasta';
  }
  return null;
}

const TEXT_MAX = 2000;
const TEXT_HIDDEN = '[texto oculto]';

function allSteps(body: Partial<Preset>): PresetStep[] {
  return [...(body.steps ?? []), ...(body.doubleSteps ?? []), ...(body.altSteps ?? [])];
}

function altError(body: Partial<Preset>): string | null {
  if (body.altSteps === undefined && body.altName === undefined) return null;
  if (body.altSteps !== undefined && body.altSteps !== null && !Array.isArray(body.altSteps)) return 'passos da ação alternada inválidos';
  if (body.altName !== undefined && body.altName !== null && (typeof body.altName !== 'string' || body.altName.length > 30)) return 'nome da ação alternada inválido';
  if (body.kind && body.kind !== 'launcher' && (Array.isArray(body.altSteps) || typeof body.altName === 'string')) return 'ação alternada só vale para botão de ação';
  return null;
}

function textStepError(body: Partial<Preset>): string | MessageBody | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'text') continue;
    if (typeof step.text !== 'string' || step.text === '') return 'texto vazio';
    if (step.text.length > TEXT_MAX) return bodyOf('texto passa de {total} caracteres', { total: TEXT_MAX });
  }
  return null;
}

function powerStepError(body: Partial<Preset>): string | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'power') continue;
    if (!POWER_ACTIONS.includes(step.action as PowerAction)) return 'ação de energia desconhecida';
  }
  return null;
}

function wakeStepError(body: Partial<Preset>): string | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'wake') continue;
    const mac = typeof step.mac === 'string' ? normalizeMac(step.mac) : null;
    if (!mac) return 'endereço MAC inválido';
    step.mac = mac;
  }
  return null;
}

function profileStepError(body: Partial<Preset>): string | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'profile') continue;
    if (typeof step.profileId !== 'string' || !/^(default|[0-9a-f]{8})$/.test(step.profileId)) return 'perfil não escolhido';
  }
  return null;
}

function webhookStepError(body: Partial<Preset>): string | MessageBody | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'http') continue;
    const error = webhookError(step);
    if (error) return error;
  }
  return null;
}

function closeStepError(body: Partial<Preset>): string | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'close') continue;
    const name = processNameFor(step);
    if (!name) return 'programa a fechar não definido';
    if (/[\\/:"*?]/.test(name)) return 'nome de processo inválido';
  }
  return null;
}

function windowStepError(body: Partial<Preset>): string | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'window') continue;
    if (!WINDOW_ACTIONS.includes(step.action as WindowAction)) return 'ação de janela desconhecida';
    const name = processNameFor(step);
    if (name && /[\\/:"*?]/.test(name)) return 'nome de processo inválido';
  }
  return null;
}

function audioStepError(body: Partial<Preset>): string | null {
  for (const step of allSteps(body)) {
    if (step.type !== 'audio') continue;
    if (step.target !== 'master' && step.target !== 'mic') return 'alvo de som desconhecido';
    if (step.volume !== undefined && (!Number.isInteger(step.volume) || step.volume < 0 || step.volume > 100)) return 'volume precisa ser de 0 a 100';
    if (step.muted !== undefined && typeof step.muted !== 'boolean') return 'mudo precisa ser true ou false';
    if (step.deviceId !== undefined && (typeof step.deviceId !== 'string' || step.deviceId.length > 300)) return 'dispositivo de som inválido';
    if (step.volume === undefined && step.muted === undefined && step.deviceId === undefined) return 'ação de som sem nada para fazer';
  }
  return null;
}

const POWER_SCHEDULE_ERROR = 'Botões com Energia não podem ter horário automático.';

function scheduleError(body: Partial<Preset>): string | null {
  if (body.schedule === undefined || body.schedule === null) return null;
  if (!isValidSchedule(body.schedule)) return 'horário automático inválido';
  if (hasPowerStep(body)) return POWER_SCHEDULE_ERROR;
  return null;
}

function hideText(steps: PresetStep[] | null | undefined): PresetStep[] | null | undefined {
  if (!Array.isArray(steps)) return steps;
  return steps.map((step) => {
    if (step.type === 'text') return { ...step, text: TEXT_HIDDEN };
    if (step.type === 'http') return { ...step, url: TEXT_HIDDEN, body: step.body ? TEXT_HIDDEN : step.body, headerValue: step.headerValue ? TEXT_HIDDEN : step.headerValue };
    return step;
  });
}

function hideWidgetText(widget: Preset['widget']): Preset['widget'] {
  if (widget?.type === 'note' && widget.options) return { ...widget, options: { ...widget.options, text: TEXT_HIDDEN } };
  if ((widget?.type === 'uptime' || widget?.type === 'feed') && widget.options) return { ...widget, options: { ...widget.options, address: TEXT_HIDDEN } };
  return widget;
}

function logSafe(body: unknown): unknown {
  if (Array.isArray(body)) return body.map(logSafe);
  if (!body || typeof body !== 'object') return body;
  const preset = body as Partial<Preset> & { text?: unknown; presets?: unknown; profiles?: unknown };
  return {
    ...preset,
    steps: hideText(preset.steps),
    doubleSteps: hideText(preset.doubleSteps),
    altSteps: hideText(preset.altSteps),
    widget: hideWidgetText(preset.widget),
    ...(preset.text === undefined ? {} : { text: TEXT_HIDDEN }),
    ...(preset.presets === undefined ? {} : { presets: logSafe(preset.presets) }),
    ...(preset.profiles === undefined ? {} : { profiles: logSafe(preset.profiles) }),
  };
}

function emitAltSides(): void {
  emit({ type: 'alt', ids: altSides.ids(profiles.read().active) });
}

function switchProfile(id: string): boolean {
  const before = profiles.read().active;
  if (!profiles.activate(id)) return false;
  if (before !== id) {
    emitAltSides();
    emit({ type: 'profile-changed' });
  }
  return true;
}

app.post<{ Body: Partial<Preset> }>('/api/presets', async (request, reply) => {
  const error = altError(request.body) ?? fsFolderPathError(request.body) ?? textStepError(request.body) ?? powerStepError(request.body) ?? wakeStepError(request.body) ?? profileStepError(request.body) ?? closeStepError(request.body) ?? audioStepError(request.body) ?? windowStepError(request.body) ?? webhookStepError(request.body) ?? uptimeError(request.body.widget) ?? feedError(request.body.widget) ?? scheduleError(request.body);
  if (error) return reply.code(400).send(toBody(error));
  const preset = { ...request.body, id: request.body.id ?? randomUUID() } as Preset;
  const created = store.create(preset);
  emit({ type: 'presets-changed' });
  return created;
});

app.put<{ Params: { id: string }; Body: Partial<Preset> }>('/api/presets/:id', async (request, reply) => {
  const stored = store.get(request.params.id);
  const merged = { ...stored, ...request.body };
  const error = altError(merged) ?? fsFolderPathError(request.body) ?? textStepError(request.body) ?? powerStepError(request.body) ?? wakeStepError(request.body) ?? profileStepError(request.body) ?? closeStepError(request.body) ?? audioStepError(request.body) ?? windowStepError(request.body) ?? webhookStepError(request.body) ?? uptimeError(request.body.widget) ?? feedError(request.body.widget) ?? scheduleError(merged);
  if (error) return reply.code(400).send(toBody(error));
  const reset = stepsChanged(stored, merged);
  const updated = store.update(request.params.id, request.body);
  if (!updated) return reply.code(404).send({ error: 'botão não encontrado, talvez tenha sido apagado em outro aparelho' });
  if (reset && altSides.forget(profiles.read().active, request.params.id)) emitAltSides();
  emit({ type: 'presets-changed' });
  return updated;
});

app.delete<{ Params: { id: string } }>('/api/presets/:id', async (request) => {
  store.remove(request.params.id);
  scheduleRuns.delete(request.params.id);
  if (altSides.forget(profiles.read().active, request.params.id)) emitAltSides();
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
    return reply.code(400).send(errorBody(e));
  }
  store.replaceAll(result);
  emit({ type: 'presets-changed' });
  return result;
});

app.post<{ Body: { parentId?: unknown; presets?: unknown } }>('/api/presets/import', { bodyLimit: 50 * 1024 * 1024 }, async (request, reply) => {
  const { parentId = null, presets } = request.body;
  if (!Array.isArray(presets)) return reply.code(400).send({ error: 'esperado uma lista de botões' });
  if (presets.length > BUNDLE_MAX_ITEMS) return reply.code(400).send(bodyOf('no máximo {total} botões por importação', { total: BUNDLE_MAX_ITEMS }));
  if (parentId !== null && (typeof parentId !== 'string' || store.get(parentId)?.kind !== 'folder')) {
    return reply.code(400).send({ error: 'pasta de destino não existe' });
  }
  const items: Preset[] = [];
  for (const raw of presets) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return reply.code(400).send({ error: 'item inválido na lista de botões' });
    const body = { ...raw } as Partial<Preset>;
    delete body.schedule;
    const label = String(body.name);
    if (typeof body.id !== 'string') return reply.code(400).send(bodyOf('"{nome}": id ausente', { nome: label }));
    const error = altError(body) ?? fsFolderPathError(body) ?? textStepError(body) ?? powerStepError(body) ?? wakeStepError(body) ?? profileStepError(body) ?? closeStepError(body) ?? audioStepError(body) ?? windowStepError(body) ?? webhookStepError(body) ?? uptimeError(body.widget) ?? feedError(body.widget);
    if (error) return reply.code(400).send(bodyOf('"{nome}": {erro}', { nome: label, erro: error }));
    items.push(body as Preset);
  }
  const plan = planBundle(items, parentId as string | null, randomUUID);
  if ('error' in plan) return reply.code(400).send(plan);
  store.replaceAll([...store.list(), ...plan.presets]);
  emit({ type: 'presets-changed' });
  log(`presets/import: ${plan.presets.length} item(ns)`);
  return { ok: true, count: plan.presets.length, ids: plan.presets.map((p) => p.id) };
});

app.get('/api/monitors', async (_request, reply) => {
  try {
    return await getMonitors();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/monitors failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.get('/api/programs', async (_request, reply) => {
  try {
    return await getPrograms();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/programs failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.post('/api/programs/refresh', async (_request, reply) => {
  programsCache = null;
  try {
    return await getPrograms();
  } catch (e) {
    const err = e as Error;
    logError('POST /api/programs/refresh failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.get('/api/widgets/games', async (_request, reply) => {
  try {
    return { stores: groupGames(await getPrograms()) };
  } catch (e) {
    const err = e as Error;
    logError('GET /api/widgets/games failed:', err.message);
    return reply.code(500).send(errorBody(err));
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

app.post<{ Body: { target?: string } }>('/api/widgets/open-program/launch', async (request, reply) => {
  const target = request.body.target;
  const programs = await getPrograms();
  if (!target || !programs.some((p) => p.target === target)) {
    return reply.code(400).send({ error: 'programa desconhecido' });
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
    return reply.code(500).send(errorBody(err));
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
    return reply.code(500).send(errorBody(err));
  }
});

app.post<{ Params: { pid: string }; Body: { hwnd?: number } | undefined }>('/api/apps/:pid/focus', async (request, reply) => {
  const pid = Number(request.params.pid);
  try {
    const found = (await getOpenApps()).find((a) => a.pid === pid);
    if (!found) return reply.code(404).send({ error: 'app não encontrado' });
    const hwnd = pickFocusWindow(found, request.body?.hwnd);
    if (hwnd === null) return reply.code(400).send({ error: 'janela não pertence a este app' });
    log(`apps/focus: pid ${pid} (${found.processName}), hwnd ${hwnd}`);
    return { ok: await focusWindow(hwnd) };
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/apps/${pid}/focus failed:`, err.message);
    return reply.code(500).send(errorBody(err));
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
    return reply.code(500).send(errorBody(err));
  }
});

app.get('/api/active-window', async (_request, reply) => {
  try {
    return JSON.parse(await runPsScript('fast', 'get-foreground-process.ps1', {}, 5000));
  } catch (e) {
    return reply.code(500).send({ ok: false, ...errorBody(e) });
  }
});

app.get('/api/media/now-playing', async (_request, reply) => {
  try {
    return JSON.parse(await runPsScript('fast', 'get-now-playing.ps1', {}, 8000));
  } catch (e) {
    return reply.code(500).send({ ok: false, ...errorBody(e) });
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
    return reply.code(500).send(errorBody(e));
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
    return reply.code(500).send(errorBody(e));
  }
});

app.get<{ Querystring: { title?: string; artist?: string; duration?: string } }>(LYRICS_URL, async (request, reply) => {
  const title = String(request.query.title ?? '').trim();
  const artist = String(request.query.artist ?? '').trim();
  const duration = Number(request.query.duration ?? 0);
  if (!title || title.length > 200 || artist.length > 200 || !(duration >= 0 && duration <= 86400)) {
    return reply.code(400).send({ error: 'música inválida' });
  }
  try {
    const found = await lyrics.find(title, artist, duration);
    if (!found) return reply.code(404).send({ error: 'Não achei a letra desta música.' });
    return found;
  } catch {
    return reply.code(502).send({ error: 'Não consegui buscar a letra agora.' });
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
    return reply.code(500).send(errorBody(err));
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
    if (err.message === 'cidade nao encontrada') return reply.code(404).send(errorBody(err));
    logError('GET /api/widgets/weather failed:', err.message);
    return reply.code(502).send(errorBody(err));
  }
});

app.get<{ Querystring: { from?: string; to?: string } }>('/api/widgets/currency', async (request, reply) => {
  const from = String(request.query.from ?? '').toUpperCase();
  const to = String(request.query.to ?? '').toUpperCase();
  if (!CURRENCIES.includes(from) || !CURRENCIES.includes(to) || from === to) return reply.code(400).send({ error: 'moedas inválidas' });
  try {
    return await getQuote(from, to);
  } catch (e) {
    logError('GET /api/widgets/currency failed:', (e as Error).message);
    return reply.code(502).send({ error: 'cotação indisponível' });
  }
});

function widgetAddress(id: string, type: 'uptime' | 'feed'): string | null {
  const preset = store.get(id);
  if (preset?.widget?.type !== type) return null;
  const address = preset.widget.options?.address;
  return typeof address === 'string' ? address : null;
}

app.get<{ Params: { id: string } }>('/api/widgets/uptime/:id', async (request, reply) => {
  const address = widgetAddress(request.params.id, 'uptime');
  if (!address) return reply.code(404).send({ error: 'site não encontrado' });
  await uptime.check(address);
  return uptime.view(address);
});

app.post<{ Params: { id: string } }>('/api/widgets/uptime/:id/check', async (request, reply) => {
  const address = widgetAddress(request.params.id, 'uptime');
  if (!address) return reply.code(404).send({ error: 'site não encontrado' });
  await uptime.check(address, true);
  return uptime.view(address);
});

app.post<{ Params: { id: string } }>('/api/widgets/uptime/:id/open', async (request, reply) => {
  const address = widgetAddress(request.params.id, 'uptime');
  if (!address) return reply.code(404).send({ error: 'site não encontrado' });
  launch(address, true);
  return { ok: true };
});

app.get<{ Params: { id: string } }>('/api/widgets/feed/:id', async (request, reply) => {
  const address = widgetAddress(request.params.id, 'feed');
  if (!address) return reply.code(404).send({ error: 'feed não encontrado' });
  await feed.check(address);
  return feed.view(address);
});

app.post<{ Params: { id: string } }>('/api/widgets/feed/:id/check', async (request, reply) => {
  const address = widgetAddress(request.params.id, 'feed');
  if (!address) return reply.code(404).send({ error: 'feed não encontrado' });
  await feed.check(address, true);
  return feed.view(address);
});

app.post<{ Params: { id: string }; Body: { index?: unknown; key?: unknown } | undefined }>('/api/widgets/feed/:id/open', async (request, reply) => {
  const address = widgetAddress(request.params.id, 'feed');
  if (!address) return reply.code(404).send({ error: 'feed não encontrado' });
  const { index, key } = request.body ?? {};
  const link = typeof index === 'number' && typeof key === 'string' ? feed.linkOf(address, index, key) : null;
  if (!link) return reply.code(404).send({ error: 'notícia não encontrada, atualize a lista' });
  launch(link, true);
  return { ok: true };
});

app.post<{ Body: Cs2Payload }>(CS2_GSI_URL, async (request, reply) => {
  if (request.body?.auth?.token === cs2Token) cs2State = applyGsi(cs2State, request.body, Date.now());
  return reply.code(204).send();
});

app.get('/api/widgets/notifications', async (_request, reply) => {
  try {
    return { apps: (await listNotifications()).map(({ id, name, count, messages }) => ({ id, name, count, messages })) };
  } catch (e) {
    const err = e as Error;
    logError('GET /api/widgets/notifications failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.get<{ Querystring: { id?: string } }>('/api/widgets/notifications/icon', async (request, reply) => {
  const buf = await notificationIcon(request.query.id ?? '');
  if (!buf) return reply.code(404).send();
  reply.header('Content-Type', 'image/png');
  reply.header('Cache-Control', 'public, max-age=86400');
  return reply.send(buf);
});

app.post<{ Body: { id?: string } }>('/api/widgets/notifications/dismiss', async (request, reply) => {
  if (!dismissNotification(request.body.id ?? '')) return reply.code(404).send({ error: 'aviso não encontrado' });
  return { ok: true };
});

app.post<{ Body: { id?: string } }>('/api/widgets/notifications/open', async (request, reply) => {
  try {
    if (!(await openNotification(request.body.id ?? ''))) return reply.code(404).send({ error: 'esse aviso não tem janela para abrir' });
    return { ok: true };
  } catch (e) {
    const err = e as Error;
    logError('POST /api/widgets/notifications/open failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.get('/api/widgets/night-light', async () => ({ on: getNightLight() }));

app.post<{ Body: { on?: unknown } }>('/api/widgets/night-light', async (request, reply) => {
  const { on } = request.body;
  if (typeof on !== 'boolean') return reply.code(400).send({ error: 'on precisa ser true ou false' });
  try {
    return { on: await setNightLight(on) };
  } catch (e) {
    logError('POST /api/widgets/night-light failed:', (e as Error).message);
    return reply.code(500).send(errorBody(e));
  }
});

app.get('/api/widgets/brightness', async (_request, reply) => {
  try {
    return { monitors: await brightness.list() };
  } catch (e) {
    const err = e as Error;
    logError('GET /api/widgets/brightness failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.post<{ Body: { index?: unknown; level?: unknown } }>('/api/widgets/brightness', async (request, reply) => {
  const { index, level } = request.body;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return reply.code(400).send({ error: 'monitor inválido' });
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 100) {
    return reply.code(400).send({ error: 'brilho precisa ser de 0 a 100' });
  }
  try {
    await brightness.setLevel(index, level);
    return { ok: true };
  } catch (e) {
    if (e instanceof BrightnessError) return reply.code(e.status).send({ error: e.message });
    logError('POST /api/widgets/brightness failed:', (e as Error).message);
    return reply.code(500).send(errorBody(e));
  }
});

app.get('/api/widgets/disks', async () => ({ disks: await readDisks() }));

app.get('/api/widgets/battery', async (_request, reply) => {
  try {
    return await readBatteries();
  } catch (e) {
    logError('GET /api/widgets/battery failed:', (e as Error).message);
    return reply.code(502).send({ error: 'baterias indisponíveis' });
  }
});

app.get<{ Querystring: { all?: string } }>('/api/widgets/servers', async (request, reply) => {
  try {
    const reading = await serversDeps.reader.read();
    return { servers: serverRows(reading.scan, request.query.all === '1'), at: reading.at, failed: reading.failed };
  } catch (e) {
    logError('GET /api/widgets/servers failed:', (e as Error).message);
    return reply.code(502).send({ error: 'portas indisponíveis, tente de novo' });
  }
});

app.post('/api/widgets/servers/kill', async (request, reply) => {
  const req = parseKill(request.body);
  if (!req) return reply.code(400).send({ error: 'servidor inválido' });
  try {
    const reading = await serversDeps.reader.read(0);
    if (reading.failed) return reply.code(503).send({ error: 'não consegui reler as portas agora, nada foi encerrado' });
    const check = checkKill(reading.scan, req);
    if (!check.ok) return reply.code(check.status).send({ error: check.error });
    const result = await serversDeps.kill(req.pid);
    serversDeps.reader.forget();
    log(`servers/kill: ${check.name}, porta ${req.port}, pid ${req.pid}: ${result.ok ? 'encerrado' : `falhou (${result.error})`}`);
    return result.ok ? { ok: true } : { ok: false, error: 'não consegui encerrar o programa, veja o registro no PC' };
  } catch (e) {
    logError('POST /api/widgets/servers/kill failed:', (e as Error).message);
    return reply.code(500).send({ error: 'não consegui encerrar o programa, veja o registro no PC' });
  }
});

app.post<{ Body: { port?: unknown } }>('/api/widgets/servers/open-pc', async (request, reply) => {
  const port = request.body?.port;
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    return reply.code(400).send({ error: 'porta inválida' });
  }
  serversDeps.open(`http://localhost:${port}`);
  return { ok: true };
});

function isHttpLink(text: string): boolean {
  if (/\s/.test(text)) return false;
  try {
    return ['http:', 'https:'].includes(new URL(text).protocol);
  } catch {
    return false;
  }
}

app.post<{ Body: { text?: unknown; mode?: unknown } }>('/api/widgets/send', async (request, reply) => {
  const { text, mode } = request.body ?? {};
  if (typeof text !== 'string' || text.trim() === '') return reply.code(400).send({ error: 'texto vazio' });
  if (text.length > TEXT_MAX) return reply.code(400).send(bodyOf('texto passa de {total} caracteres', { total: TEXT_MAX }));
  if (mode !== 'type' && mode !== 'copy' && mode !== 'open') return reply.code(400).send({ error: 'modo desconhecido' });
  if (mode === 'open') {
    const link = text.trim();
    if (!isHttpLink(link)) return reply.code(400).send({ error: 'só dá para abrir endereço http ou https' });
    launch(link, true);
    return { ok: true };
  }
  const result = mode === 'type' ? await sendText(text, false) : await setClipboard(text);
  if (!result.ok) return reply.code(500).send({ error: result.error ?? 'falha ao enviar', errorKey: result.errorKey, errorVars: result.errorVars });
  return result;
});

app.post('/api/widgets/clipboard', clipboardHandler(readClipboardOnce, TEXT_MAX));

const RECEIVE_URL = '/api/widgets/receive';
const RECEIVE_DIR = process.env.RECEIVE_DIR ?? path.join(os.homedir(), 'Downloads', 'RigDeck');
app.post(RECEIVE_URL, async (request, reply) => {
  const size = Number(request.headers['content-length']);
  const header = request.headers['x-rigdeck-name'];
  let name = '';
  try {
    name = decodeURIComponent(typeof header === 'string' ? header : '');
  } catch {}
  try {
    const saved = await receiveFile(RECEIVE_DIR, name, size, request.body as Readable);
    log(`receive: ${saved.bytes} bytes`);
    return { ok: true, name: saved.name, bytes: saved.bytes };
  } catch (e) {
    logError('POST /api/widgets/receive failed:', (e as Error).message);
    return reply.code(e instanceof KeyedError ? 400 : 500).send(errorBody(e));
  }
});

app.post(`${RECEIVE_URL}/open`, async (_request, reply) => {
  try {
    fs.mkdirSync(RECEIVE_DIR, { recursive: true });
  } catch {
    return reply.code(500).send(errorBody(new KeyedError('Não foi possível criar a pasta RigDeck no PC')));
  }
  launch(RECEIVE_DIR);
  return { ok: true };
});

const OUTBOX_DIR = path.join(RECEIVE_DIR, 'Para o celular');
const OUTBOX_URL = '/api/widgets/outbox';
app.get(OUTBOX_URL, async (_request, reply) => {
  try {
    return { files: (await scanOutbox(OUTBOX_DIR)).slice(0, OUTBOX_LIST_MAX) };
  } catch (e) {
    logError('GET /api/widgets/outbox failed:', (e as NodeJS.ErrnoException).code ?? 'erro');
    return reply.code(500).send(errorBody(new KeyedError('Não foi possível ler a pasta Para o celular')));
  }
});

const outboxFull = (reply: FastifyReply) => reply.code(503).send(errorBody(new KeyedError('Muitos downloads ao mesmo tempo, espere um terminar')));
const outboxFailure = (reply: FastifyReply, e: unknown) => {
  if (e instanceof OutboxGoneError) return reply.code(404).send(errorBody(e));
  logError('GET /api/widgets/outbox file failed:', (e as NodeJS.ErrnoException).code ?? 'erro');
  return reply.code(500).send(errorBody(new KeyedError('Não foi possível abrir o arquivo no PC')));
};

app.get<{ Params: { code: string } }>(`${OUTBOX_URL}/check/:code`, async (request, reply) => {
  if (outboxBusy()) return outboxFull(reply);
  try {
    fs.closeSync((await openOutbox(OUTBOX_DIR, request.params.code)).fd);
    return { ok: true };
  } catch (e) {
    return outboxFailure(reply, e);
  }
});

app.get<{ Params: { code: string } }>(`${OUTBOX_URL}/file/:code`, async (request, reply) => {
  const release = takeOutboxSlot();
  if (!release) return outboxFull(reply);
  reply.raw.once('close', release);
  let file: OpenedOutbox;
  try {
    file = await openOutbox(OUTBOX_DIR, request.params.code);
  } catch (e) {
    return outboxFailure(reply, e);
  }
  if (reply.raw.destroyed) {
    fs.closeSync(file.fd);
    log(`outbox: ${file.size} bytes, cortado`);
    return reply.hijack();
  }
  const range = rangeOf(request.headers.range, file.size);
  if (range === 'invalid') {
    fs.closeSync(file.fd);
    return reply.code(416).header('Content-Range', `bytes */${file.size}`).send(errorBody(new KeyedError('Intervalo de bytes inválido')));
  }
  const length = range ? range.end - range.start + 1 : file.size;
  reply
    .header('Accept-Ranges', 'bytes')
    .header('ETag', `"${request.params.code}"`)
    .header('Content-Type', 'application/octet-stream')
    .header('Content-Disposition', attachmentOf(file.name))
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'no-store')
    .header('Content-Length', length);
  if (range) reply.code(206).header('Content-Range', `bytes ${range.start}-${range.end}/${file.size}`);
  const start = range ? range.start : 0;
  const stream = fs.createReadStream('', { fd: file.fd, start, end: Math.max(start, start + length - 1) });
  reply.raw.once('close', () => {
    const complete = reply.raw.writableFinished && stream.bytesRead === length;
    log(`outbox: ${length} bytes, ${complete ? 'completo' : 'cortado'}`);
  });
  return reply.send(stream);
});

app.post(`${OUTBOX_URL}/open`, async (_request, reply) => {
  try {
    fs.mkdirSync(OUTBOX_DIR, { recursive: true });
  } catch {
    return reply.code(500).send(errorBody(new KeyedError('Não foi possível criar a pasta Para o celular no PC')));
  }
  launch(OUTBOX_DIR);
  return { ok: true };
});

const TOUCHPAD_URL = '/api/widgets/touchpad';
app.post('/api/widgets/touchpad', async (request, reply) => {
  let actions: TouchAction[];
  try {
    actions = parseTouchActions(request.body);
  } catch (e) {
    return reply.code(400).send(errorBody(e));
  }
  try {
    await touchpad.send(actions);
    return { ok: true };
  } catch (e) {
    return reply.code(500).send(errorBody(e));
  }
});

app.get('/api/widgets/cs2', async () => {
  const dir = await findCs2CfgDir();
  const now = Date.now();
  return {
    ...cs2State,
    connected: cs2State.connected && now - cs2State.updatedAt < CS2_ONLINE_MS,
    bomb: liveBomb(cs2State.bomb, now),
    now,
    installed: dir !== null && fs.existsSync(path.join(dir, CS2_CFG_NAME)),
  };
});

app.get('/api/export', async (_request, reply) => {
  const date = new Date().toISOString().slice(0, 10);
  reply.header('Content-Disposition', `attachment; filename="rigdeck-backup-${date}.json"`);
  return store.list();
});

app.post<{ Body: Preset[] }>('/api/import', { bodyLimit: 50 * 1024 * 1024 }, async (request, reply) => {
  const data = request.body;
  if (!Array.isArray(data)) return reply.code(400).send({ error: 'esperado um array de presets' });
  if (new Set(data.map((p) => p?.id)).size !== data.length) return reply.code(400).send({ error: 'há botões com o mesmo id no arquivo' });
  store.replaceAll(data.map(withoutBadSchedule));
  altSides.clear(profiles.read().active);
  emitAltSides();
  emit({ type: 'presets-changed' });
  log(`import: substituiu store por ${data.length} itens`);
  return { ok: true, count: data.length };
});

app.get('/api/export/all', async (_request, reply) => {
  const date = new Date().toISOString().slice(0, 10);
  reply.header('Content-Disposition', `attachment; filename="rigdeck-tudo-${date}.json"`);
  const data = profiles.read();
  return {
    rigdeck: ALL_VERSION,
    profiles: data.profiles.map((p) => ({ id: p.id, name: p.name, theme: p.theme, prefs: p.prefs, presets: profiles.presetsOf(p.id) })),
    active: data.active,
    schedulePaused: profiles.schedulePaused(),
    sounds: soundsStore.list(),
    eqPresets: eqPresetsStore.list(),
    eqRules: eqRulesStore.list(),
  };
});

const presetError = (preset: Partial<Preset>) =>
  altError(preset) ?? fsFolderPathError(preset) ?? textStepError(preset) ?? powerStepError(preset) ?? wakeStepError(preset) ?? profileStepError(preset) ?? closeStepError(preset) ?? audioStepError(preset) ?? windowStepError(preset) ?? webhookStepError(preset) ?? uptimeError(preset.widget) ?? feedError(preset.widget);

app.post<{ Body: unknown }>('/api/import/all', { bodyLimit: 50 * 1024 * 1024 }, async (request, reply) => {
  const plan = planImportAll(request.body, presetError);
  if ('error' in plan) return reply.code(400).send(plan);
  const buttons = plan.profiles.reduce((n, p) => n + p.presets.filter((preset) => preset.kind !== 'folder').length, 0);
  const scheduled = countSchedules(plan);
  const missingSounds = plan.sounds.filter((sound) => sound.path && !fs.existsSync(sound.path)).length;
  const index = profiles.indexText({
    active: plan.active,
    profiles: plan.profiles.map((p) => ({ id: p.id, name: p.name, theme: p.theme, prefs: p.prefs })),
    schedulePaused: pausedAfterImport(plan, profiles.schedulePaused()),
  });
  const ids = [...new Set([...profiles.read().profiles.map((p) => p.id), ...plan.profiles.map((p) => p.id)])];
  const changes = new Map<string, string>(profiles.indexFiles().map((file) => [file, index]));
  for (const p of plan.profiles) changes.set(profiles.fileOf(p.id), JSON.stringify(p.presets, null, 2));
  changes.set(SOUNDS_FILE, JSON.stringify(plan.sounds, null, 2));
  changes.set(EQ_PRESETS_FILE, JSON.stringify(plan.eqPresets, null, 2));
  changes.set(EQ_RULES_FILE, JSON.stringify(plan.eqRules, null, 2));
  const targets = [...profiles.indexFiles(), ...ids.map((id) => profiles.fileOf(id)), SOUNDS_FILE, EQ_PRESETS_FILE, EQ_RULES_FILE];
  try {
    replaceFiles(path.dirname(PRESETS_FILE), targets, changes);
  } catch (e) {
    logError('import/all falhou, o estado anterior foi restaurado:', (e as Error).message);
    return reply.code(500).send({ error: 'não deu para gravar a importação. O que estava antes foi mantido.' });
  }
  altSides.clear();
  emitAltSides();
  emit({ type: 'profile-changed' });
  emit({ type: 'presets-changed' });
  emit({ type: 'schedule-pause-changed', paused: profiles.schedulePaused() });
  log(`import/all: ${plan.profiles.length} perfil(is), ${buttons} botão(ões), ${plan.sounds.length} som(ns)`);
  return { ok: true, profiles: plan.profiles.length, buttons, sounds: plan.sounds.length, missingSounds, scheduled };
});

app.get('/api/backups', async () => readBackups(profiles.activeFile()));

app.post<{ Body: { date?: unknown } }>('/api/backups/restore', async (request, reply) => {
  const { date } = request.body;
  if (!isBackupDate(date)) return reply.code(400).send({ error: 'data inválida' });
  const file = profiles.activeFile();
  const source = backupFileOf(file, date);
  if (!fs.existsSync(source)) return reply.code(404).send({ error: 'cópia não encontrada' });
  let items: unknown = null;
  try {
    items = JSON.parse(fs.readFileSync(source, 'utf8'));
  } catch {
    items = null;
  }
  if (!Array.isArray(items)) return reply.code(422).send({ error: 'cópia ilegível' });
  keepBeforeRestore(file);
  profiles.store.replaceAll(items as Preset[]);
  altSides.clear(profiles.read().active);
  emitAltSides();
  emit({ type: 'presets-changed' });
  log(`backups/restore: ${date}, ${items.length} item(ns)`);
  return { ok: true, count: items.length };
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
    return reply.code(500).send(errorBody(e));
  }
});

app.get<{ Querystring: { url?: string } }>('/api/link-meta', async (request, reply) => {
  const url = String(request.query.url ?? '');
  if (!/^https?:\/\//i.test(url) || url.length > 2000) return reply.code(400).send({ error: 'url invalida' });
  try {
    return { title: await getLinkTitle(url) };
  } catch (e) {
    return reply.code(400).send(errorBody(e));
  }
});

function deviceIdOf(request: object): string | undefined {
  return (request as { deviceId?: string }).deviceId;
}

function trackStream(request: { socket: { remoteAddress?: string; localAddress?: string } }, close: () => void): () => void {
  return isThisPc(request.socket) ? () => {} : approvals.track(deviceIdOf(request), close);
}

function canManage(request: { socket: { remoteAddress?: string; localAddress?: string } }): boolean {
  return isThisPc(request.socket) || deviceIdOf(request) !== undefined;
}

app.get(APPROVAL_STATUS_URL, async (request, reply) => {
  const status = approvals.status(isThisPc(request.socket), cookieOf(request.headers.cookie, APPROVAL_COOKIE), request.headers['user-agent'] ?? '');
  if (!status) return reply.code(429).send({ error: 'muitos pedidos de aparelho agora, tente em instantes' });
  if (status.secret) reply.header('Set-Cookie', cookieLine(status.secret));
  if (status.created) emit({ type: 'approval-request' });
  return { state: status.state, code: status.code };
});

app.get('/api/approval', async () => ({ enabled: approvals.enabled(), pending: approvals.pendingList(), devices: approvals.devicesList() }));

app.post<{ Body: { convite?: unknown } }>(APPROVAL_INVITE_URL, async (request, reply) => {
  const convite = request.body?.convite;
  const secret = typeof convite === 'string' ? approvals.redeemInvite(convite, request.headers['user-agent'] ?? '', cookieOf(request.headers.cookie, APPROVAL_COOKIE)) : undefined;
  if (!secret) return reply.code(401).send({ error: 'convite inválido ou já usado' });
  reply.header('Set-Cookie', cookieLine(secret));
  emit({ type: 'approvals-changed' });
  return { ok: true };
});

app.put<{ Body: { enabled?: unknown } }>('/api/approval', async (request, reply) => {
  const { enabled } = request.body;
  if (typeof enabled !== 'boolean') return reply.code(400).send({ error: 'valor da opção inválido' });
  if (!canManage(request)) {
    if (!enabled) return reply.code(403).send({ error: 'só o PC ou um aparelho aprovado pode mudar isso' });
    reply.header('Set-Cookie', cookieLine(approvals.trust(cookieOf(request.headers.cookie, APPROVAL_COOKIE), request.headers['user-agent'] ?? '')));
  }
  approvals.setEnabled(enabled);
  emit({ type: 'approvals-changed' });
  return { enabled };
});

app.post<{ Params: { id: string } }>('/api/approval/pending/:id/approve', async (request, reply) => {
  if (!canManage(request)) return reply.code(403).send({ error: 'só o PC ou um aparelho aprovado pode mudar isso' });
  if (!approvals.approve(request.params.id)) return reply.code(404).send({ error: 'pedido não encontrado, talvez já tenha sido respondido' });
  emit({ type: 'approvals-changed' });
  return { ok: true };
});

app.post<{ Params: { id: string } }>('/api/approval/pending/:id/refuse', async (request, reply) => {
  if (!canManage(request)) return reply.code(403).send({ error: 'só o PC ou um aparelho aprovado pode mudar isso' });
  if (!approvals.refuse(request.params.id)) return reply.code(404).send({ error: 'pedido não encontrado, talvez já tenha sido respondido' });
  emit({ type: 'approvals-changed' });
  return { ok: true };
});

app.delete<{ Params: { id: string } }>('/api/approval/devices/:id', async (request, reply) => {
  if (!canManage(request)) return reply.code(403).send({ error: 'só o PC ou um aparelho aprovado pode mudar isso' });
  if (!approvals.remove(request.params.id)) return reply.code(404).send({ error: 'aparelho não encontrado' });
  emit({ type: 'approvals-changed' });
  return { ok: true };
});

app.get('/api/connect', async (request) => {
  const virtual = (name: string) => Number(/vethernet|virtual|vmware|wsl|docker|vpn|radmin|hamachi|tailscale|zerotier/i.test(name));
  const found = Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => ({ name, url: `http://${i.address}:${PORT}/` })))
    .sort((a, b) => virtual(a.name) - virtual(b.name));
  const invite = approvals.enabled() && canManage(request);
  return Promise.all(
    found.map(async (e) => {
      const link = new URL(invite ? APPROVAL_PAGE : '/', e.url);
      if (invite) link.hash = `convite=${approvals.createInvite()}`;
      return { ...e, invite, svg: await QRCode.toString(link.href, { type: 'svg', margin: 2 }) };
    })
  );
});

app.get('/api/profiles', async () => profiles.summary());

const profileName = (value: unknown): string | null => {
  const name = String(value ?? '').trim();
  return name && name.length <= 40 ? name : null;
};

app.post<{ Body: { name?: string; copyCurrent?: boolean } }>('/api/profiles', async (request, reply) => {
  const name = profileName(request.body?.name);
  if (!name) return reply.code(400).send({ error: 'nome de 1 a 40 caracteres' });
  const profile = profiles.create(name, request.body?.copyCurrent === true);
  emitAltSides();
  emit({ type: 'profile-changed' });
  return profile;
});

app.put<{ Params: { id: string }; Body: { name?: string } }>('/api/profiles/:id', async (request, reply) => {
  const name = profileName(request.body?.name);
  if (!name) return reply.code(400).send({ error: 'nome de 1 a 40 caracteres' });
  if (!profiles.rename(request.params.id, name)) return reply.code(404).send({ error: 'perfil não encontrado' });
  emit({ type: 'profile-changed' });
  return { ok: true };
});

app.post<{ Params: { id: string } }>('/api/profiles/:id/activate', async (request, reply) => {
  if (!switchProfile(request.params.id)) return reply.code(404).send({ error: 'perfil nao encontrado' });
  return { ok: true };
});

app.delete<{ Params: { id: string } }>('/api/profiles/:id', async (request, reply) => {
  if (!profiles.remove(request.params.id)) return reply.code(400).send({ error: 'esse perfil nao pode ser apagado' });
  emitAltSides();
  emit({ type: 'profile-changed' });
  return { ok: true };
});

app.get('/api/profiles/prefs', async () => profiles.prefs());

app.put<{ Body: { visibleStats?: unknown; weatherCity?: unknown; accent?: unknown } }>('/api/profiles/prefs', async (request, reply) => {
  const { visibleStats, weatherCity, accent } = request.body ?? {};
  const patch: { visibleStats?: string[]; weatherCity?: string; accent?: string | null } = {};
  if (accent !== undefined) {
    if (accent !== null && !isAccentColor(accent)) return reply.code(400).send({ error: 'cor de destaque inválida' });
    patch.accent = accent;
  }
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

app.get('/api/schedule/pause', async () => ({ paused: profiles.schedulePaused() }));

app.get('/api/schedule/last', async () => Object.fromEntries(scheduleRuns));

app.put<{ Body: { paused?: unknown } }>('/api/schedule/pause', async (request, reply) => {
  const paused = request.body?.paused;
  if (typeof paused !== 'boolean') return reply.code(400).send({ error: 'valor da pausa inválido' });
  profiles.setSchedulePaused(paused);
  emit({ type: 'schedule-pause-changed', paused });
  return { paused };
});

app.get('/api/sleep-timer', async () => ({ timer: sleepTimer.view(), last: sleepTimer.last(), missed: sleepTimer.missed() }));

app.put<{ Body: { action?: unknown; minutes?: unknown } }>('/api/sleep-timer', async (request, reply) => {
  const action = request.body?.action;
  const minutes = request.body?.minutes;
  const error = sleepRequestError(action, minutes);
  if (error) return reply.code(400).send({ error });
  return sleepTimer.start(action as SleepAction, minutes as number);
});

app.post('/api/sleep-timer/add', async (_request, reply) => {
  const timer = sleepTimer.add();
  if (!timer) return reply.code(404).send({ error: 'nada marcado para somar' });
  return { timer };
});

app.delete('/api/sleep-timer', async () => ({ cancelled: sleepTimer.cancel() }));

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
    return reply.code(500).send(errorBody(err));
  }
});

app.get<{ Querystring: { path?: string } }>('/api/icon', async (request, reply) => {
  const target = request.query.path;
  if (!target || !/^[a-zA-Z]:\\/.test(target) || !fs.statSync(target, { throwIfNoEntry: false })?.isFile()) {
    reply.header('Cache-Control', 'private, max-age=3600');
    return reply.code(404).send();
  }
  const buf = await extractIcon(target);
  if (!buf) {
    reply.header('Cache-Control', 'private, max-age=3600');
    return reply.code(404).send();
  }
  reply.header('Content-Type', 'image/png');
  reply.header('Cache-Control', 'public, max-age=86400');
  return reply.send(buf);
});

app.get<{ Querystring: { name?: string; target?: string } }>('/api/icon/lookup', async (request, reply) => {
  const { name, target } = request.query;
  if (!name) return reply.code(400).send({ error: 'name obrigatorio' });
  try {
    const filePath = await lookupIcon(name, target);
    if (!filePath) {
      reply.header('Cache-Control', 'private, max-age=3600');
      return reply.code(404).send();
    }
    reply.header('Content-Type', 'image/jpeg');
    reply.header('Cache-Control', 'public, max-age=86400');
    return reply.send(fs.createReadStream(filePath));
  } catch (e) {
    const err = e as Error;
    logError('GET /api/icon/lookup failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.get('/api/audio', async (_request, reply) => {
  try {
    return await getAudioState();
  } catch (e) {
    const err = e as Error;
    logError('GET /api/audio failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.post<{ Body: { volume?: number; muted?: boolean } }>('/api/audio/master', async (request, reply) => {
  try {
    await setAudioVolume({ target: 'master', volume: request.body.volume, muted: request.body.muted });
    return { ok: true };
  } catch (e) {
    const err = e as Error;
    logError('POST /api/audio/master failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.post<{ Body: { volume?: number; muted?: boolean } }>('/api/audio/mic', async (request, reply) => {
  try {
    await setAudioVolume({ target: 'mic', volume: request.body.volume, muted: request.body.muted });
    return { ok: true };
  } catch (e) {
    const err = e as Error;
    logError('POST /api/audio/mic failed:', err.message);
    return reply.code(500).send(errorBody(err));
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
      return reply.code(500).send(errorBody(err));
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
    return reply.code(500).send(errorBody(err));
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
      return reply.code(500).send(errorBody(err));
    }
  }
);

app.get('/api/audio/meters', async (request, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const unsubscribe = subscribeMeters((data) => {
    reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
  });
  const untrack = trackStream(request, () => reply.raw.destroy());
  const release = () => {
    unsubscribe();
    untrack();
  };
  request.raw.on('close', release);
  reply.raw.on('error', release);
});

app.get('/api/events', async (request, reply) => {
  reply.hijack();
  reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const ping = setInterval(() => reply.raw.write(': ping\n\n'), 25000);
  const unsubscribe = subscribe((e) => {
    reply.raw.write(`data: ${JSON.stringify(e)}\n\n`);
  });
  reply.raw.write(`data: ${JSON.stringify({ type: 'states', states: currentStates })}\n\n`);
  reply.raw.write(`data: ${JSON.stringify({ type: 'alt', ids: altSides.ids(profiles.read().active) })}\n\n`);
  reply.raw.write(`data: ${JSON.stringify(sleepTimer.snapshot())}\n\n`);
  const untrack = trackStream(request, () => reply.raw.destroy());
  const close = () => {
    clearInterval(ping);
    unsubscribe();
    untrack();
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
    return reply.code(500).send(errorBody(err));
  }
});

app.post<{ Body: { bands?: unknown } }>('/api/audio/eq', async (request, reply) => {
  try {
    return { ok: true, bands: setEq(request.body.bands) };
  } catch (e) {
    const err = e as Error;
    if (err.message === 'bands precisa ter 10 valores') return reply.code(400).send(errorBody(err));
    logError('POST /api/audio/eq failed:', err.message);
    return reply.code(500).send(errorBody(err));
  }
});

app.get('/api/audio/eq/presets', async () => eqPresetsStore.list().map((p) => ({ ...p, bands: toEqBands(p.bands) })));

app.post<{ Body: { name?: unknown; bands?: unknown } }>('/api/audio/eq/presets', async (request, reply) => {
  let input: { name: string; bands: number[] };
  try {
    input = normalizeEqPreset(request.body);
  } catch (e) {
    return reply.code(400).send(errorBody(e));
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
    return reply.code(400).send(errorBody(e));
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
    return reply.code(500).send(errorBody(err));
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
    if (err.message === 'dispositivo desconhecido') return reply.code(400).send(errorBody(err));
    logError('POST /api/audio/devices/default failed:', err.message);
    return reply.code(500).send(errorBody(err));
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
    return reply.code(500).send(errorBody(err));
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
      return reply.code(400).send(bodyOf('atalho invalido: {erro}', { erro: errorBody(e) }));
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
    return reply.code(500).send(errorBody(err));
  }
});

app.post<{ Body: { key?: unknown } }>('/api/presentation/key', async (request, reply) => {
  const key = request.body?.key;
  if (!isPresentationKey(key)) return reply.code(400).send(bodyOf('tecla não permitida na apresentação: {tecla}', { tecla: String(key) }));
  return sendKey(presentationSendKey(key));
});

async function foregroundName(): Promise<string | null> {
  const found = JSON.parse(await runPsScript('fast', 'get-foreground-process.ps1', {}, 5000));
  if (!found.ok) throw new Error('não consegui ler o programa em foco');
  return found.processName ?? null;
}

app.get('/api/shortcuts', async (_request, reply) => {
  try {
    return shortcutView(await foregroundName());
  } catch (e) {
    logError('GET /api/shortcuts failed:', (e as Error).message);
    return reply.code(500).send(errorBody(e));
  }
});

app.post('/api/shortcuts/key', async (request, reply) => {
  let focused: string | null;
  try {
    focused = await foregroundName();
  } catch (e) {
    logError('POST /api/shortcuts/key failed:', (e as Error).message);
    return reply.code(500).send(errorBody(e));
  }
  const decision = decideShortcut(request.body, focused);
  if (!decision.ok) return reply.code(decision.status).send({ error: decision.error });
  const result = await sendKey(decision.keys);
  if (!result.ok) {
    logError('POST /api/shortcuts/key falhou:', result.error ?? '');
    return reply.code(500).send({ error: 'não consegui enviar o atalho' });
  }
  return { ok: true };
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
    return reply.code(500).send(errorBody(e));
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

function insideDeckFolder(target: string): boolean {
  let real: string;
  try {
    real = fs.realpathSync.native(target);
  } catch {
    return false;
  }
  return store.list().some((p) => {
    if (p.kind !== 'fs-folder' || !p.path) return false;
    try {
      const rel = path.relative(fs.realpathSync.native(p.path), real);
      return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
    } catch {
      return false;
    }
  });
}

const OUTSIDE_DECK_ERROR = 'só dá para abrir ou encerrar arquivos dentro de uma pasta do deck';

app.post<{ Body: { path?: string } }>('/api/fs/open', async (request, reply) => {
  const target = request.body.path;
  if (!target || !fs.existsSync(target)) return reply.code(404).send({ error: 'arquivo nao encontrado' });
  if (!insideDeckFolder(target)) return reply.code(403).send({ error: OUTSIDE_DECK_ERROR });
  log(`fs/open: ${target}`);
  launch(target);
  return { ok: true };
});

app.post<{ Body: { path?: string } }>('/api/fs/kill', async (request, reply) => {
  const target = request.body.path;
  if (!target) return reply.code(400).send({ error: 'path obrigatorio' });
  if (!insideDeckFolder(target)) return reply.code(403).send({ error: OUTSIDE_DECK_ERROR });
  log(`fs/kill: ${target}`);
  return killByPath(target);
});

app.post<{ Params: { id: string }; Querystring: { variant?: string } }>('/api/presets/:id/run', async (request, reply) => {
  const preset = store.get(request.params.id);
  if (!preset) return reply.code(404).send({ error: 'not found' });
  const double = request.query.variant === 'double';
  if (double && !preset.doubleSteps?.length) return reply.code(400).send({ error: 'sem passos de toque duplo' });
  const side = altSides.start(profiles.read().active, preset, double);
  const run = { ...preset, steps: side.steps };
  log(`running preset "${preset.name}" (${preset.id}):`, JSON.stringify(hideText(run.steps)));
  reply.hijack();
  reply.raw.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
  try {
    const monitors = await getMonitors();
    log('monitors detected:', JSON.stringify(monitors));
    const results = await runPreset(
      run,
      monitors,
      (entry, index, total) => {
        reply.raw.write(JSON.stringify({ type: 'step', index, total, ...entry }) + '\n');
      },
      undefined,
      undefined,
      switchProfile
    );
    log(`preset "${preset.name}" results:`, JSON.stringify(results));
    if (side.settle(results)) emitAltSides();
    const failed = results.filter((r) => !r.ok);
    if (failed.length) logError(`preset "${preset.name}" step failures:`, JSON.stringify(failed));
    reply.raw.write(JSON.stringify({ type: 'done', results }) + '\n');
    statesTick();
    reply.raw.end();
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/presets/${request.params.id}/run failed:`, err.stack ?? err.message);
    reply.raw.write(JSON.stringify({ type: 'error', ...errorBody(err) }) + '\n');
    reply.raw.end();
  }
});

app.post<{ Params: { id: string } }>('/api/presets/:id/kill', async (request, reply) => {
  const preset = store.get(request.params.id);
  if (!preset) return reply.code(404).send({ error: 'not found' });
  log(`killing processes for preset "${preset.name}" (${preset.id})`);
  try {
    const results = await killPreset({ ...preset, steps: allSteps(preset) });
    log(`kill results for "${preset.name}":`, JSON.stringify(results));
    return { results };
  } catch (e) {
    const err = e as Error;
    logError(`POST /api/presets/${request.params.id}/kill failed:`, err.stack ?? err.message);
    return reply.code(500).send(errorBody(err));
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
    return reply.code(500).send(errorBody(err));
  }
});

if (process.env.NODE_ENV !== 'test') {
  process.on('exit', stopMeterStream);
  process.on('exit', () => touchpad.close());
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) {
    process.on(signal, () => process.exit());
  }

  app.listen({ port: PORT, host: '0.0.0.0' }, (err, address) => {
    if (err) {
      logError('failed to start server:', err);
      process.exit(1);
    }
    log(`rigdeck server on ${address}`);
  });

  setTimeout(() => {
    getPrograms().catch((e) => logError('montagem da lista de programas falhou:', (e as Error).message));
  }, 60_000).unref();

  startDeckHotkey(PORT);

  let eqAutoState: EqAutoState = { activeRuleId: null, savedBands: null, activeBands: null };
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
  const scheduleLast = new Map<string, number>();
  async function scheduleTick(): Promise<void> {
    if (profiles.schedulePaused()) return;
    const due = dueNow(store.list(), new Date(), scheduleLast);
    for (const preset of due) {
      try {
        const results = await runPreset(preset, await getMonitors(), undefined, undefined, undefined, switchProfile);
        log(`horário automático: "${preset.name}" executado`);
        const failed = results.filter((r) => !r.ok);
        if (failed.length) logError(`horário automático: "${preset.name}" falhas:`, JSON.stringify(failed));
        recordScheduleRun(preset, scheduleRunOf(results, Date.now()));
      } catch (e) {
        logError(`horário automático: "${preset.name}" falhou:`, (e as Error).message);
        recordScheduleRun(preset, scheduleRunOf(e as Error, Date.now()));
      }
    }
  }
  setInterval(() => {
    scheduleTick().catch((e) => logError('horário automático falhou:', (e as Error).message));
  }, 15000).unref();
  setInterval(statesTick, 2000);
  setInterval(() => sleepTimer.tick(), 1000);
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
