import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'night-light.ps1');

let filter: ChildProcess | null = null;

export function getNightLight(): boolean {
  return filter !== null;
}

export async function setNightLight(on: boolean): Promise<boolean> {
  if (on === getNightLight()) return on;
  if (!on) {
    filter!.kill();
    filter = null;
    return false;
  }
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-ParentPid', String(process.pid)],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
  );
  filter = child;
  child.once('exit', () => {
    if (filter === child) filter = null;
  });
  await new Promise<void>((resolve, reject) => {
    child.stdout.once('data', (chunk) => (String(chunk).trim() === 'ok' ? resolve() : reject(new Error('o Windows recusou o filtro de cor'))));
    child.once('error', reject);
    child.once('exit', () => reject(new Error('o filtro de cor fechou antes de ligar')));
  });
  return getNightLight();
}
