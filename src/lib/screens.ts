import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'capture-screen.ps1');
const MONITOR_NOT_FOUND_EXIT_CODE = 2;

export class MonitorNotFoundError extends Error {}

export function captureScreen(index: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Index', String(index)],
      { maxBuffer: 1024 * 1024 * 20, timeout: 15000 },
      (err, stdout) => {
        if (err) {
          const exitCode = (err as { code?: unknown }).code;
          if (exitCode === MONITOR_NOT_FOUND_EXIT_CODE) return reject(new MonitorNotFoundError('monitor nao encontrado'));
          return reject(err);
        }
        const base64 = stdout.trim();
        if (!base64) return reject(new Error('captura vazia'));
        resolve(Buffer.from(base64, 'base64'));
      }
    );
  });
}
