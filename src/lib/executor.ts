import { execFile } from 'node:child_process';
import { runPsScript, type Lane } from './ps-worker.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './launch.js';
import { logError } from './log.js';
import { PROTECTED_PROCESSES } from './apps.js';
import { sendObsRequest } from './obs.js';
import type { Monitor, Preset, PresetStep, StepResult } from '../types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS_DIR = path.join(__dirname, '..', '..', 'scripts');
const PLACE_SCRIPT = 'place-window.ps1';
const OPEN_APP_SCRIPT = 'open-app-window.ps1';
const CLOSE_WINDOW_SCRIPT = 'close-window.ps1';
const SEND_KEY_SCRIPT = 'send-key.ps1';
const FIND_BY_PATH_SCRIPT = 'find-processes-by-path.ps1';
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

type Handle = { kind: 'hwnd' | 'pid'; value: number };

const lastHandles = new Map<string, Handle>();

export function pidKeyFor(presetId: string, step: PresetStep): string {
  return `${presetId}:${step.target}`;
}

export function processNameFor(step: PresetStep): string | null {
  if (step.processName) return step.processName;
  if (!/\.exe$/i.test(step.target ?? '')) return null;
  return path.basename(step.target!).replace(/\.[^.]+$/, '');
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
    return { ok: false, error: err.message };
  }
  try {
    return JSON.parse(stdout.trim());
  } catch {
    logError(`${label} gave unparseable output:`, `stdout: ${JSON.stringify(stdout)}`);
    return { ok: false, error: `bad script output: ${stdout.slice(0, 200)}` };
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

export function sendKey(key?: string, processName?: string): Promise<StepResult> {
  const args: Record<string, string> = { Key: key ?? '' };
  if (processName) args.ProcessName = processName;
  return runPs('fast', SEND_KEY_SCRIPT, args, 20000, `send-key.ps1 (key "${key}")`);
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
        throw new Error(`acao OBS desconhecida: ${step.action}`);
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

function killProcess(processName: string): Promise<StepResult> {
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

export async function killByPath(targetPath: string): Promise<StepResult> {
  let found: { targets: string[]; processes: FoundProcess[] };
  try {
    found = JSON.parse(await runPsScript('fast', FIND_BY_PATH_SCRIPT, { Path: targetPath }, 15000));
  } catch (e) {
    logError(`find-processes-by-path.ps1 falhou pra "${targetPath}":`, (e as Error).message);
    return { ok: false, error: (e as Error).message };
  }
  const running = processesRunning(found.processes ?? [], found.targets ?? [targetPath], process.pid);
  if (!running.length) {
    return /\.exe$/i.test(targetPath)
      ? killProcess(path.basename(targetPath).replace(/\.[^.]+$/, ''))
      : { ok: false, error: 'nada rodando desse arquivo' };
  }
  const results = await Promise.all(running.map((proc) => killByPid(proc.pid)));
  const failed = results.find((r) => !r.ok);
  return failed && results.every((r) => !r.ok) ? failed : { ok: true, note: `encerrou ${running.map((p) => p.name).join(', ')}` };
}

export async function killPreset(preset: Preset): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (const step of preset.steps ?? []) {
    if (step.type === 'cmd' || step.type === 'key' || step.type === 'sound' || step.type === 'obs') {
      continue; // comando/tecla/som/obs ja disparou e acabou, nao ha nada pra "segurar-pra-fechar"
    }
    const pidKey = pidKeyFor(preset.id, step);
    const tracked = lastHandles.get(pidKey);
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

export async function runPreset(
  preset: Preset,
  monitors: Monitor[],
  onStep?: (entry: StepResult, index: number, total: number) => void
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
      if (typeof result.pid === 'number') lastHandles.set(pidKey, { kind: 'pid', value: result.pid });
      record({ step: step.target, ...result });
    }
  }
  return results;
}
