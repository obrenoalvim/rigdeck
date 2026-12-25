import { logError } from './log.js';
import { runPsScript } from './ps-worker.js';

export function launch(target: string, hideTarget = false, run = runPsScript): void {
  run('fast', 'shell-open.ps1', { Target: target }, 15000).catch((err: Error) =>
    hideTarget ? logError('launch failed (endereco oculto)') : logError(`launch failed for "${target}":`, err.message)
  );
}
