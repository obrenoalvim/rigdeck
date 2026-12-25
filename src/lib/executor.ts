import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import os from 'node:os';
import { runPsScript, type Lane } from './ps-worker.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './launch.js';
import { KeyedError, bodyOf, errorBody, fill, type MessageVars } from './messages.js';
import { logError } from './log.js';
import { canKill, getOpenApps, PROTECTED_PROCESSES, type OpenApp } from './apps.js';
import { sendObsRequest } from './obs.js';
import { setAudioVolume } from './audio.js';
import { setDefaultDevice } from './audio-devices.js';
import { runWebhook, webhookDomain } from './webhook.js';
import type { Monitor, Preset, PresetStep, StepResult, WindowAction } from '../types.js';
import { planWindow, type WindowOp, type WindowState } from './window-place.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS_DIR = path.join(__dirname, '..', '..', 'scripts');
const PLACE_SCRIPT = 'place-window.ps1';
const OPEN_APP_SCRIPT = 'open-app-window.ps1';
const CLOSE_WINDOW_SCRIPT = 'close-window.ps1';
const WINDOW_SCRIPT = 'window-action.ps1';
const SEND_KEY_SCRIPT = 'send-key.ps1';
const SEND_TEXT_SCRIPT = 'send-text.ps1';
const SET_CLIPBOARD_SCRIPT = 'set-clipboard.ps1';
const POWER_SCRIPT = 'power.ps1';
const FIND_BY_PATH_SCRIPT = 'find-processes-by-path.ps1';
const IDENTITY_SCRIPT = 'get-process-identity.ps1';
const PLAY_SOUND_SCRIPT = path.join(SCRIPTS_DIR, 'play-sound.ps1');

const APP_BROWSER_CANDIDATES = [
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

export function pickAppBrowser(): string | null {
  return APP_BROWSER_CANDIDATES.find((p) => fs.existsSync(p)) ?? null;
}

function isUrl(target?: string): boolean {
  return /^https?:\/\//i.test(target ?? '');
}

export interface ProcessIdentity {
  name: string;
  started: string;
}

type Handle = { kind: 'hwnd'; value: number } | { kind: 'pid'; value: number; identity: ProcessIdentity };

const lastHandles = new Map<string, Handle>();

export function pidKeyFor(presetId: string, step: PresetStep): string {
  return `${presetId}:${step.target}`;
}

export function processNameFor(step: PresetStep): string | null {
  const name = step.processName?.trim();
  if (name) return name.replace(/\.exe$/i, '');
  const target = step.target?.trim() ?? '';
  if (!/\.exe$/i.test(target)) return null;
  return path.basename(target).replace(/\.[^.]+$/, '');
}

async function runPs(
  lane: Lane,
  script: string,
  args: Record<string, string | number | boolean>,
  timeoutMs: number,
  label: string
): Promise<StepResult> {
  let stdout: string;
  try {
    stdout = await runPsScript(lane, script, args, timeoutMs);
  } catch (e) {
    const err = e as Error;
    logError(`${label} exec failed:`, err.message);
    return { ok: false, ...errorBody(err) };
  }
  try {
    return JSON.parse(stdout.trim());
  } catch {
    logError(`${label} gave unparseable output:`, `stdout: ${JSON.stringify(stdout)}`);
    return { ok: false, ...bodyOf('bad script output: {saida}', { saida: stdout.slice(0, 200) }) };
  }
}

function placeWindow(step: PresetStep, monitor: Monitor): Promise<StepResult> {
  const processName = processNameFor(step);
  if (!processName) {
    return Promise.resolve({
      ok: true,
      note: 'launched, window placement skipped (no .exe target and no processo set — preencha "processo" pra posicionar essa janela)',
    });
  }
  const args: Record<string, string | number | boolean> = {
    ProcessName: processName,
    X: monitor.x, Y: monitor.y, Width: monitor.width, Height: monitor.height,
  };
  if (step.fullscreen) args.Fullscreen = true;
  return runPs('launch', PLACE_SCRIPT, args, 65000, `place-window.ps1 ("${step.target}", process "${processName}")`);
}

function openAppWindow(step: PresetStep, monitor: Monitor): Promise<StepResult> {
  const browser = pickAppBrowser();
  if (!browser) {
    return Promise.resolve({
      ok: false,
      error: 'nenhum navegador Chromium encontrado pra abrir em modo app (Brave/Chrome/Edge)',
    });
  }
  const args: Record<string, string | number | boolean> = {
    BrowserExe: browser,
    Url: step.target!,
    X: monitor.x, Y: monitor.y, Width: monitor.width, Height: monitor.height,
  };
  if (step.fullscreen) args.Fullscreen = true;
  return runPs('launch', OPEN_APP_SCRIPT, args, 35000, `open-app-window.ps1 ("${step.target}")`);
}

function closeByHwnd(hwnd: number): Promise<StepResult> {
  return runPs('fast', CLOSE_WINDOW_SCRIPT, { Hwnd: hwnd }, 15000, 'close-window.ps1');
}

function runCommand(command?: string): Promise<StepResult> {
  return new Promise((resolve) => {
    execFile('cmd.exe', ['/c', command ?? ''], { timeout: 30000, windowsHide: true }, (err, stdout, stderr) => {
      if (err && (err as NodeJS.ErrnoException & { killed?: boolean }).killed) {
        return resolve({ ok: false, error: 'comando demorou demais (timeout de 30s)' });
      }
      if (err) {
        logError(`comando cmd falhou: "${command}":`, err.message, stderr ? `stderr: ${stderr}` : '');
        return resolve({ ok: false, error: (stderr || err.message).trim().slice(0, 500) });
      }
      resolve({ ok: true, output: String(stdout).trim().slice(0, 500) });
    });
  });
}

export function sendKey(key?: string, processName?: string, run: PsRunner = runPs): Promise<StepResult> {
  const args: Record<string, string> = { Key: key ?? '' };
  if (processName) args.ProcessName = processName.replace(/\.exe$/i, '');
  return run('fast', SEND_KEY_SCRIPT, args, 20000, `send-key.ps1 (key "${key}")`);
}

export type PsRunner = typeof runPs;

export function sendText(text: string, enter: boolean, run: PsRunner = runPs): Promise<StepResult> {
  return run('fast', SEND_TEXT_SCRIPT, { Text: text, Enter: enter }, 30000, 'send-text.ps1');
}

export function setClipboard(text: string): Promise<StepResult> {
  return runPs('fast', SET_CLIPBOARD_SCRIPT, { Text: text }, 15000, 'set-clipboard.ps1');
}

export function powerAction(action: string, run: PsRunner = runPs): Promise<StepResult> {
  return run('fast', POWER_SCRIPT, { Action: action }, 15000, POWER_SCRIPT);
}

function windowArgs(op: WindowOp, hwnd: number): Record<string, string | number | boolean> {
  if (op.op === 'place') {
    const { left, top, right, bottom } = op.rect;
    return { Op: 'place', Hwnd: hwnd, X: left, Y: top, Width: right - left, Height: bottom - top };
  }
  if (op.op === 'topmost') return { Op: 'topmost', Hwnd: hwnd, On: op.on };
  return { Op: op.op, Hwnd: hwnd };
}

export async function windowStep(step: PresetStep, monitors: Monitor[]): Promise<StepResult> {
  const action = step.action as WindowAction;
  const processName = processNameFor(step) ?? '';
  try {
    if (action === 'desktop') {
      await runPsScript('fast', WINDOW_SCRIPT, { Op: 'desktop' }, 15000);
      return { ok: true };
    }
    const restore = action === 'left' || action === 'right' || (action === 'next-monitor' && monitors.length > 1);
    const state = JSON.parse(await runPsScript('fast', WINDOW_SCRIPT, { Op: 'state', ProcessName: processName, Restore: restore }, 15000)) as WindowState;
    if (!state.found) {
      const message = processName
        ? bodyOf('o programa "{nome}" não está aberto', { nome: processName })
        : bodyOf('nenhuma janela pra arrumar na frente (a área de trabalho, a barra e o deck não contam)');
      return { ok: false, ...message };
    }
    const plan = planWindow(action, state, monitors);
    if (!plan.ok) return { ok: false, error: plan.error };
    const done = JSON.parse(await runPsScript('fast', WINDOW_SCRIPT, windowArgs(plan.op, state.hwnd), 15000)) as { ok: boolean };
    return done.ok ? { ok: true } : { ok: false, ...bodyOf('essa janela não deixou mexer nela (pode ser um programa aberto como administrador)') };
  } catch (e) {
    logError('passo janela falhou:', (e as Error).message);
    return { ok: false, ...errorBody(e) };
  }
}

export type CloseRunner = (hwnd: number) => Promise<StepResult>;

export async function closeProgram(
  step: PresetStep,
  apps: OpenApp[],
  selfPid: number,
  close: CloseRunner = closeByHwnd
): Promise<StepResult> {
  const name = processNameFor(step)?.replace(/\.exe$/i, '').toLowerCase();
  if (!name) return { ok: false, error: 'programa do passo fechar não definido' };
  const targets = apps.filter((a) => a.processName.toLowerCase() === name);
  if (targets.some((a) => !canKill(a, selfPid))) return { ok: false, error: 'processo protegido do Windows' };
  const results: StepResult[] = [];
  for (const app of targets) {
    for (const hwnd of app.hwnds) results.push(await close(hwnd));
  }
  const failed = results.find((r) => !r.ok);
  const closed = results.filter((r) => r.ok).length;
  return failed ? { ...failed, closed } : { ok: true, closed };
}

const WAKE_PORT = 9;

export function normalizeMac(text: string): string | null {
  const trimmed = text.trim();
  if (!/^[0-9a-f]{2}([:-]?)(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}$/i.test(trimmed)) return null;
  const hex = trimmed.replace(/[:-]/g, '').toUpperCase();
  if (/^0+$/.test(hex) || /^F+$/.test(hex)) return null;
  return hex.match(/../g)!.join(':');
}

export function magicPacket(mac: string): Buffer {
  const bytes = Buffer.from(mac.replace(/:/g, ''), 'hex');
  const packet = Buffer.alloc(102);
  packet.fill(0xff, 0, 6);
  for (let i = 0; i < 16; i++) bytes.copy(packet, 6 + i * 6);
  return packet;
}

export function broadcastAddresses(nets: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): string[] {
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      const ip = net.address.split('.').map(Number);
      const mask = net.netmask.split('.').map(Number);
      out.add(ip.map((octet, i) => octet | (~mask[i] & 255)).join('.'));
    }
  }
  return [...out];
}

export function sendMagicPacket(
  packet: Buffer,
  addresses: string[],
  makeSocket: () => dgram.Socket = () => dgram.createSocket('udp4')
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = makeSocket();
    let pending = addresses.length;
    let sent = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      socket.close();
      resolve(sent > 0);
    };
    socket.on('error', finish);
    socket.bind(() => {
      try {
        socket.setBroadcast(true);
        for (const address of addresses) {
          socket.send(packet, WAKE_PORT, address, (err) => {
            if (!err) sent++;
            if (--pending === 0) finish();
          });
        }
      } catch {
        finish();
      }
    });
  });
}

export async function wakeComputer(mac: string): Promise<StepResult> {
  const normalized = normalizeMac(mac);
  if (!normalized) return { ok: false, error: 'endereço MAC inválido' };
  const sent = await sendMagicPacket(magicPacket(normalized), broadcastAddresses());
  return sent
    ? { ok: true, note: 'pedido enviado: o PC pode levar alguns segundos pra ligar' }
    : { ok: false, error: 'não consegui enviar o pedido pela rede' };
}

export function playSound(filePath: string): Promise<StepResult> {
  return new Promise((resolve) => {
    const child = execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PLAY_SOUND_SCRIPT, '-Path', filePath],
      (err, _stdout, stderr) => {
        if (err) logError(`play-sound.ps1 falhou pra "${filePath}":`, err.message, stderr ? `stderr: ${stderr}` : '');
      }
    );
    child.once('spawn', () => resolve({ ok: true }));
    child.once('error', (err) => resolve({ ok: false, error: err.message }));
  });
}

async function runObsAction(step: PresetStep): Promise<StepResult> {
  try {
    switch (step.action) {
      case 'scene':
        await sendObsRequest('SetCurrentProgramScene', { sceneName: step.sceneName });
        break;
      case 'mic-mute':
        await sendObsRequest('SetInputMute', { inputName: step.inputName || 'Mic/Aux', inputMuted: true });
        break;
      case 'mic-unmute':
        await sendObsRequest('SetInputMute', { inputName: step.inputName || 'Mic/Aux', inputMuted: false });
        break;
      case 'mic-toggle':
        await sendObsRequest('ToggleInputMute', { inputName: step.inputName || 'Mic/Aux' });
        break;
      case 'start-record':
        await sendObsRequest('StartRecord');
        break;
      case 'stop-record':
        await sendObsRequest('StopRecord');
        break;
      case 'start-stream':
        await sendObsRequest('StartStream');
        break;
      case 'stop-stream':
        await sendObsRequest('StopStream');
        break;
      default:
        throw new KeyedError('acao OBS desconhecida: {acao}', { acao: String(step.action) });
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, ...errorBody(e) };
  }
}

async function runAudioStep(
  step: PresetStep,
  audio: { setVolume: typeof setAudioVolume; setDevice: typeof setDefaultDevice }
): Promise<StepResult> {
  try {
    if (step.deviceId !== undefined) await audio.setDevice(step.deviceId, step.target === 'mic' ? 'capture' : 'render');
    if (step.volume !== undefined || step.muted !== undefined) {
      await audio.setVolume({ target: step.target!, volume: step.volume, muted: step.muted });
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, ...errorBody(e) };
  }
}

export function protectedKillError(processName: string, ownExe: string = process.execPath): string | null {
  const name = processName.replace(/\.exe$/i, '').toLowerCase();
  if (PROTECTED_PROCESSES.includes(name)) return 'processo protegido do Windows';
  if (name === path.basename(ownExe).replace(/\.exe$/i, '').toLowerCase()) return 'esse é o programa que roda o RigDeck';
  return name.includes('*') ? 'nome de processo inválido' : null;
}

function killProcess(processName: string): Promise<StepResult> {
  const refused = protectedKillError(processName);
  if (refused) return Promise.resolve({ ok: false, error: refused });
  return new Promise((resolve) => {
    execFile('taskkill', ['/F', '/IM', `${processName}.exe`], (err, _stdout, stderr) => {
      resolve(err ? { ok: false, error: (stderr || err.message).trim() } : { ok: true });
    });
  });
}

export function killByPid(pid: number): Promise<StepResult> {
  return new Promise((resolve) => {
    execFile('taskkill', ['/F', '/PID', String(pid), '/T'], (err, _stdout, stderr) => {
      resolve(err ? { ok: false, error: (stderr || err.message).trim() } : { ok: true, note: 'encerrado pelo PID exato' });
    });
  });
}

export interface FoundProcess {
  pid: number;
  name: string;
  exe: string | null;
  cmd: string | null;
}

function mentionsPath(text: string | null, target: string): boolean {
  if (!text) return false;
  const haystack = text.toLowerCase();
  const needle = target.toLowerCase();
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    const before = haystack[at - 1];
    const after = haystack[at + needle.length];
    if ((before === undefined || before === '"' || /\s/.test(before)) && (after === undefined || after === '"' || /\s/.test(after))) {
      return true;
    }
  }
  return false;
}

export function processesRunning(found: FoundProcess[], targets: string[], selfPid: number): FoundProcess[] {
  return found.filter((proc) => {
    if (proc.pid === selfPid) return false;
    if (PROTECTED_PROCESSES.includes(proc.name.replace(/\.exe$/i, '').toLowerCase())) return false;
    return targets.some((t) => proc.exe?.toLowerCase() === t.toLowerCase() || mentionsPath(proc.cmd, t));
  });
}

export function nameFallbackAllowed(targetPath: string, found: FoundProcess[], selfPid: number): boolean {
  if (!/\.exe$/i.test(targetPath)) return false;
  if (protectedKillError(path.basename(targetPath))) return false;
  return !found.some((proc) => proc.pid === selfPid || protectedKillError(proc.name));
}

export async function killByPath(targetPath: string): Promise<StepResult> {
  let found: { targets: string[]; processes: FoundProcess[] };
  try {
    found = JSON.parse(await runPsScript('fast', FIND_BY_PATH_SCRIPT, { Path: targetPath }, 15000));
  } catch (e) {
    logError(`find-processes-by-path.ps1 falhou pra "${targetPath}":`, (e as Error).message);
    return { ok: false, ...errorBody(e) };
  }
  const running = processesRunning(found.processes ?? [], found.targets ?? [targetPath], process.pid);
  if (!running.length) {
    return nameFallbackAllowed(targetPath, found.processes ?? [], process.pid)
      ? killProcess(path.basename(targetPath).replace(/\.[^.]+$/, ''))
      : { ok: false, error: 'nada rodando desse arquivo' };
  }
  const results = await Promise.all(running.map((proc) => killByPid(proc.pid)));
  const failed = results.find((r) => !r.ok);
  return failed && results.every((r) => !r.ok) ? failed : { ok: true, note: `encerrou ${running.map((p) => p.name).join(', ')}` };
}

export function sameProcess(saved: ProcessIdentity, current: Partial<ProcessIdentity> | null): boolean {
  return current?.started === saved.started && current.name?.toLowerCase() === saved.name.toLowerCase();
}

async function readIdentity(pid: number): Promise<ProcessIdentity | null> {
  try {
    return JSON.parse(await runPsScript('fast', IDENTITY_SCRIPT, { ProcessId: pid }, 15000));
  } catch (e) {
    logError(`get-process-identity.ps1 falhou pro pid ${pid}:`, (e as Error).message);
    return null;
  }
}

export async function killPreset(preset: Preset): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const leftOpen = new Set<string>();
  for (const step of preset.steps ?? []) {
    if (step.type === 'cmd' || step.type === 'key' || step.type === 'sound' || step.type === 'obs' || step.type === 'text' || step.type === 'power' || step.type === 'close' || step.type === 'audio' || step.type === 'wake' || step.type === 'profile' || step.type === 'window' || step.type === 'http') {
      continue; // comando/tecla/som/obs/texto ja disparou e acabou, nao ha nada pra "segurar-pra-fechar"
    }
    const pidKey = pidKeyFor(preset.id, step);
    if (leftOpen.has(pidKey)) continue;
    const tracked = lastHandles.get(pidKey);
    if (tracked?.kind === 'pid' && !sameProcess(tracked.identity, await readIdentity(tracked.value))) {
      lastHandles.delete(pidKey);
      leftOpen.add(pidKey);
      results.push({ step: step.target, ok: false, error: 'não deu para confirmar que é o mesmo programa, nada foi encerrado' });
      continue;
    }
    if (tracked) {
      const result = tracked.kind === 'hwnd' ? await closeByHwnd(tracked.value) : await killByPid(tracked.value);
      lastHandles.delete(pidKey);
      if (result.ok) {
        results.push({ step: step.target, ...result });
        continue;
      }
    }
    const processName = processNameFor(step);
    if (!processName && isUrl(step.target)) {
      results.push({ step: step.target, ok: false, error: 'sem processo conhecido pra encerrar' });
      continue;
    }
    const result = processName ? await killProcess(processName) : await killByPath(step.target!);
    results.push({ step: step.target, ...result });
  }
  return results;
}

function stepName(stepKey: string, stepVars: MessageVars = {}) {
  return { step: fill(stepKey, stepVars), stepKey, stepVars };
}

export async function runPreset(
  preset: Preset,
  monitors: Monitor[],
  onStep?: (entry: StepResult, index: number, total: number) => void,
  listApps: () => Promise<OpenApp[]> = getOpenApps,
  audio: { setVolume: typeof setAudioVolume; setDevice: typeof setDefaultDevice } = { setVolume: setAudioVolume, setDevice: setDefaultDevice },
  switchProfile: (id: string) => boolean = () => false
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  const record = (entry: StepResult) => {
    results.push(entry);
    if (onStep) onStep(entry, results.length - 1, preset.steps?.length ?? 0);
  };
  for (const step of preset.steps ?? []) {
    if (step.delayMs && step.delayMs > 0) {
      await new Promise((r) => setTimeout(r, Math.min(step.delayMs!, 60000)));
    }
    if (step.type === 'cmd') {
      const result = await runCommand(step.command);
      record({ step: step.command, ...result });
      continue;
    }

    if (step.type === 'key') {
      const result = await sendKey(step.key, step.processName);
      record({ step: step.key, ...result });
      continue;
    }

    if (step.type === 'text') {
      const text = step.text ?? '';
      const result = await sendText(text, step.enter === true);
      record({ ...stepName('texto ({total} caracteres)', { total: text.length }), ...result });
      continue;
    }

    if (step.type === 'power') {
      const result = await powerAction(step.action ?? '');
      record({ ...stepName('energia: {acao}', { acao: String(step.action) }), ...result });
      continue;
    }

    if (step.type === 'close') {
      let result: StepResult;
      try {
        result = await closeProgram(step, await listApps(), process.pid);
      } catch (e) {
        const err = e as Error;
        logError('passo fechar falhou:', err.message);
        result = { ok: false, ...errorBody(err) };
      }
      record({ ...stepName('fechar: {nome}', { nome: processNameFor(step) ?? '' }), ...result });
      continue;
    }

    if (step.type === 'audio') {
      const result = await runAudioStep(step, audio);
      record({ ...stepName('som: {alvo}', { alvo: String(step.target) }), ...result });
      continue;
    }

    if (step.type === 'wake') {
      const result = await wakeComputer(step.mac ?? '');
      record({ ...stepName('ligar: {mac}', { mac: step.mac ?? '' }), ...result });
      continue;
    }

    if (step.type === 'window') {
      const result = await windowStep(step, monitors);
      record({ ...stepName('janela: {acao}', { acao: String(step.action) }), ...result });
      continue;
    }

    if (step.type === 'profile') {
      const switched = switchProfile(step.profileId ?? '');
      const name = stepName('trocar de perfil');
      record(switched ? { ...name, ok: true } : { ...name, ok: false, error: 'perfil apagado, nada foi trocado' });
      continue;
    }

    if (step.type === 'sound') {
      const result = await playSound(step.path!);
      record({ step: step.path, ...result });
      continue;
    }

    if (step.type === 'obs') {
      const result = await runObsAction(step);
      record({ step: step.action === 'scene' ? `obs: ${step.sceneName}` : `obs: ${step.action}`, ...result });
      continue;
    }

    if (step.type === 'http') {
      const result = await runWebhook(step);
      record({ ...stepName('pedido: {dominio}', { dominio: webhookDomain(step.url) }), ...result });
      continue;
    }

    let monitor = monitors[step.monitor ?? 0];
    if (!monitor) monitor = monitors.find((m) => m.primary) ?? monitors[0];
    if (!monitor) {
      record({ step: step.target, ok: false, error: 'no monitor available' });
      continue;
    }
    const pidKey = pidKeyFor(preset.id, step);
    lastHandles.delete(pidKey); // nao deixa um handle de execucao anterior sobrar se essa falhar
    if (isUrl(step.target)) {
      const result = await openAppWindow(step, monitor);
      if (typeof result.hwnd === 'number') lastHandles.set(pidKey, { kind: 'hwnd', value: result.hwnd });
      record({ step: step.target, ...result });
    } else {
      launch(step.target!);
      const result = await placeWindow(step, monitor);
      const { pid, name, started } = result;
      if (typeof pid === 'number' && typeof name === 'string' && typeof started === 'string') {
        lastHandles.set(pidKey, { kind: 'pid', value: pid, identity: { name, started } });
      }
      record({ step: step.target, ...result });
    }
  }
  return results;
}
