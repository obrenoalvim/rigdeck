import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { KeyedError } from './messages.js';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { callPsWorker, runPsScript } from './ps-worker.js';
import { describeExes, pickDisplayName, prettifyProcessName } from './friendly-names.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS_DIR = path.join(__dirname, '..', '..', 'scripts');

const EQ_CONFIG_PATH = 'C:\\Program Files\\EqualizerAPO\\config\\config.txt';
export const EQ_BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const LEGACY_EQ_BANDS = [100, 200, 400, 800, 1600, 3200, 6400, 12800];

const METERS_STREAM_SCRIPT = path.join(SCRIPTS_DIR, 'audio-meters-stream.ps1');
const VOICE_EFFECT_SCRIPT = path.join(SCRIPTS_DIR, 'send-voice-effect.ps1');

const VOICE_EFFECTS: Record<string, number> = {
  none: 0,
  alien: 1,
  atari: 2,
  clone: 3,
  mutation: 4,
  fastMutation: 5,
  slowMutation: 6,
  malePitch: 7,
  femalePitch: 8,
  heliumPitch: 9,
  babyPitch: 10,
  radio: 11,
  robot: 12,
  customPitch: 13,
  silence: 14,
};

export interface AudioSession {
  pid: number;
  processName: string;
  displayName: string;
  exePath: string | null;
  volume: number;
  muted: boolean;
}

export interface AudioState {
  master: { volume: number; muted: boolean };
  mic: { available: boolean; volume: number; muted: boolean };
  sessions: AudioSession[];
}

export function parseAudioStateOutput(json: string): AudioState {
  const data = JSON.parse(json);
  if (!data.ok) throw new Error(data.error || 'falha lendo estado de audio');
  const mic = data.mic || {};
  return {
    master: { volume: data.master.volume, muted: !!data.master.muted },
    mic: { available: !!mic.available, volume: mic.volume || 0, muted: !!mic.muted },
    sessions: (data.sessions || []).map((s: any) => ({
      pid: s.pid,
      processName: s.processName,
      displayName: prettifyProcessName(s.processName),
      exePath: s.exePath || null,
      volume: s.volume,
      muted: !!s.muted,
    })),
  };
}

export async function getAudioState(): Promise<AudioState> {
  return describeAudioState(await callPsWorker('fast', { op: 'state' }));
}

async function describeAudioState(json: string): Promise<AudioState> {
  const state = parseAudioStateOutput(json);
  const paths = state.sessions.map((s) => s.exePath).filter((p): p is string => p !== null);
  const descriptions = await describeExes(paths);
  for (const s of state.sessions) {
    s.displayName = pickDisplayName(s.exePath ? descriptions.get(s.exePath) : null, s.processName);
  }
  return state;
}

export interface SetVolumeParams {
  target: string;
  pid?: number | string | null;
  volume?: number | null;
  muted?: boolean | null;
}

export async function setAudioVolume({ target, pid, volume, muted }: SetVolumeParams): Promise<Record<string, unknown>> {
  const result = JSON.parse(await callPsWorker('fast', { op: 'set', target, pid: pid ?? 0, volume: volume ?? null, muted: muted ?? null }));
  if (!result.ok) throw new Error(result.error || 'falha desconhecida');
  return result;
}

type MeterCallback = (data: Record<string, unknown>) => void;

export function createMeterStream(spawnProc: () => ChildProcess, readState: (json: string) => Promise<AudioState> = describeAudioState) {
  const subscribers = new Set<MeterCallback>();
  let proc: ChildProcess | null = null;
  let lastState: Record<string, unknown> | null = null;
  let stateSeq = 0;

  function emit(data: Record<string, unknown>): void {
    for (const cb of subscribers) cb(data);
  }

  function forgetState(): void {
    lastState = null;
    stateSeq++;
  }

  async function emitState(json: string): Promise<void> {
    const seq = ++stateSeq;
    try {
      const state = await readState(json);
      if (seq !== stateSeq) return;
      lastState = { type: 'state', state };
      emit(lastState);
    } catch (e) {
      emit({ error: (e as Error).message });
    }
  }

  function start(): void {
    if (proc) return;
    const child = spawnProc();
    proc = child;
    readline.createInterface({ input: child.stdout! }).on('line', (line) => {
      if (!line.trim()) return;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(line);
      } catch {
        return;
      }
      if (data.type === 'state') void emitState(line);
      else emit(data);
    });
    child.on('exit', () => {
      if (proc !== child) return;
      proc = null;
      forgetState();
      if (subscribers.size > 0) start();
    });
    child.on('error', () => {
      if (proc === child) proc = null;
    });
  }

  function stop(): void {
    const current = proc;
    proc = null;
    forgetState();
    current?.kill();
  }

  return {
    stop,
    subscribe(callback: MeterCallback): () => void {
      if (subscribers.size === 0) start();
      subscribers.add(callback);
      if (lastState) callback(lastState);
      return () => {
        subscribers.delete(callback);
        if (subscribers.size === 0) stop();
      };
    },
  };
}

const meters = createMeterStream(() =>
  spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', METERS_STREAM_SCRIPT])
);

export function subscribeMeters(callback: MeterCallback): () => void {
  return meters.subscribe(callback);
}

export function stopMeterStream(): void {
  meters.stop();
}

export function clampDb(v: unknown, fallback: number, min = -12, max = 12): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeEqPreset(body: unknown): { name: string; bands: number[] } {
  const { name, bands } = (body ?? {}) as { name?: unknown; bands?: unknown };
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (trimmed.length < 1 || trimmed.length > 40) throw new Error('nome do preset obrigatorio (ate 40 caracteres)');
  if (!Array.isArray(bands) || bands.length !== EQ_BANDS.length) throw new Error('bands precisa ter 10 valores');
  return { name: trimmed, bands: bands.map((v) => Math.round(clampDb(v, 0))) };
}

const EQ_BLOCK_START = '# rigdeck-eq (gerenciado pelo rigdeck, nao edite a mao)';
const EQ_BLOCK_END = '# /rigdeck-eq';
const EQ_BLOCK_RE = /# rigdeck-eq \(gerenciado pelo rigdeck, nao edite a mao\)[\s\S]*?# \/rigdeck-eq\n?/;

export function eqBlock(gains: number[]): string {
  const preamp = -Math.max(0, ...gains);
  return `${EQ_BLOCK_START}\nPreamp: ${preamp} dB\nGraphicEQ: ${EQ_BANDS.map((f, i) => `${f} ${gains[i]}`).join('; ')}\n${EQ_BLOCK_END}\n`;
}

export function resampleEq(points: Array<[number, number]>): number[] {
  if (points.length === 0) return EQ_BANDS.map(() => 0);
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  const gainAt = (f: number): number => {
    if (f <= sorted[0][0]) return sorted[0][1];
    const last = sorted[sorted.length - 1];
    if (f >= last[0]) return last[1];
    const i = sorted.findIndex(([pf]) => pf >= f);
    const [f0, g0] = sorted[i - 1];
    const [f1, g1] = sorted[i];
    return g0 + ((g1 - g0) * (Math.log(f) - Math.log(f0))) / (Math.log(f1) - Math.log(f0));
  };
  return EQ_BANDS.map((f) => Math.round(gainAt(f)) || 0);
}

export function toEqBands(bands: number[]): number[] {
  if (bands.length !== LEGACY_EQ_BANDS.length) return bands;
  return resampleEq(LEGACY_EQ_BANDS.map((f, i): [number, number] => [f, bands[i]]));
}

export function parseEqBlock(content: string): number[] {
  const block = content.match(EQ_BLOCK_RE);
  const line = block ? block[0].match(/^GraphicEQ: (.*)$/m) : null;
  const points: Array<[number, number]> = line
    ? line[1].split(';').map((pair): [number, number] => {
        const [freq, gain] = pair.trim().split(' ');
        return [Number(freq), Number(gain)];
      })
    : [];
  return resampleEq(points);
}

export function getEqState(): { installed: boolean; bands: number[] } {
  if (!fs.existsSync(EQ_CONFIG_PATH)) return { installed: false, bands: EQ_BANDS.map(() => 0) };
  const content = fs.readFileSync(EQ_CONFIG_PATH, 'utf8');
  return { installed: true, bands: parseEqBlock(content) };
}

export function setEq(bands: unknown): number[] {
  if (!fs.existsSync(EQ_CONFIG_PATH)) throw new Error('Equalizer APO nao instalado');
  if (!Array.isArray(bands) || bands.length !== EQ_BANDS.length) throw new Error('bands precisa ter 10 valores');
  const gains = bands.map((v) => Math.round(clampDb(v, 0)));

  const existing = fs.readFileSync(EQ_CONFIG_PATH, 'utf8');
  const block = eqBlock(gains);
  const next = EQ_BLOCK_RE.test(existing)
    ? existing.replace(EQ_BLOCK_RE, block)
    : `${existing.replace(/\n?$/, '\n')}${block}`;
  fs.writeFileSync(EQ_CONFIG_PATH, next);
  return gains;
}

function runVoiceScript(args: string[]): Promise<any> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', VOICE_EFFECT_SCRIPT, ...args],
      { timeout: 5000 },
      (err, stdout) => {
        if (err) return reject(err);
        try {
          resolve(JSON.parse(String(stdout).trim()));
        } catch {
          reject(new KeyedError('bad script output: {saida}', { saida: String(stdout).slice(0, 200) }));
        }
      }
    );
  });
}

export function createVoiceStateCache(read: () => Promise<{ running: boolean }>, ttl = 3000, now = Date.now) {
  let entry: { promise: Promise<{ running: boolean }>; at: number | null } | null = null;
  return {
    get(): Promise<{ running: boolean }> {
      if (entry && (entry.at === null || now() - entry.at < ttl)) return entry.promise;
      const current: NonNullable<typeof entry> = { promise: read(), at: null };
      entry = current;
      current.promise.then(
        () => {
          current.at = now();
        },
        () => {
          if (entry === current) entry = null;
        }
      );
      return current.promise;
    },
    clear(): void {
      entry = null;
    },
  };
}

async function readVoiceRunning(): Promise<{ running: boolean }> {
  try {
    return { running: !!JSON.parse(await runPsScript('fast', 'send-voice-effect.ps1', { DetectOnly: true }, 5000)).ok };
  } catch {
    return { running: false };
  }
}

const voiceState = createVoiceStateCache(readVoiceRunning);

export function getVoiceState(): Promise<{ running: boolean }> {
  return voiceState.get();
}

export interface VoiceEffectParams {
  voice?: string;
  pitch?: number | null;
  enabled?: boolean | null;
}

export function buildVoiceArgs({ voice, pitch, enabled }: VoiceEffectParams): string[] {
  if (enabled != null) {
    return ['-Command', '2', '-Arg1', enabled ? '0' : '1']; // 0=liga, 1=desliga no protocolo do Clownfish
  }
  if (voice === 'customPitch') {
    const clamped = clampDb(pitch != null ? pitch : 0, 0, -15, 15);
    return ['-Command', '3', '-Arg1', String(VOICE_EFFECTS.customPitch), '-Arg2', String(clamped)];
  }
  const id = voice ? VOICE_EFFECTS[voice] : undefined;
  if (id == null) throw new KeyedError('efeito de voz desconhecido: {voz}', { voz: String(voice) });
  return ['-Command', '3', '-Arg1', String(id)];
}

export async function setVoiceEffect(params: VoiceEffectParams): Promise<any> {
  const result = await runVoiceScript(buildVoiceArgs(params)).finally(() => voiceState.clear());
  if (!result.ok) throw new Error(result.error || 'falha desconhecida');
  return result;
}
