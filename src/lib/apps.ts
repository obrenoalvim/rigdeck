import { runPsScript } from './ps-worker.js';
import { describeExes, pickDisplayName, prettifyProcessName } from './friendly-names.js';

export interface WindowRow {
  hwnd: number;
  pid: number;
  title: string;
  processName: string;
  exePath: string | null;
}

export interface OpenApp {
  pid: number;
  processName: string;
  displayName: string;
  exePath: string | null;
  titles: string[];
  hwnds: number[];
}

export const HIDDEN_PROCESSES = ['applicationframehost', 'textinputhost', 'shellexperiencehost', 'searchhost', 'startmenuexperiencehost', 'lockapp'];
export const PROTECTED_PROCESSES = ['explorer', 'csrss', 'winlogon', 'dwm', 'lsass', 'services', 'svchost', 'system', 'smss', 'wininit'];

export function groupApps(rows: WindowRow[], selfPid: number): OpenApp[] {
  const byPid = new Map<number, OpenApp>();
  for (const row of rows) {
    if (row.pid === selfPid) continue;
    if (HIDDEN_PROCESSES.includes(row.processName.toLowerCase())) continue;
    let app = byPid.get(row.pid);
    if (!app) {
      app = {
        pid: row.pid,
        processName: row.processName,
        displayName: prettifyProcessName(row.processName),
        exePath: row.exePath,
        titles: [],
        hwnds: [],
      };
      byPid.set(row.pid, app);
    }
    app.titles.push(row.title);
    app.hwnds.push(row.hwnd);
  }
  return [...byPid.values()].sort((a, b) =>
    a.processName.localeCompare(b.processName, undefined, { sensitivity: 'base' })
  );
}

export function canKill(app: OpenApp, selfPid: number): boolean {
  return app.pid !== selfPid && !PROTECTED_PROCESSES.includes(app.processName.toLowerCase());
}

export function pickFocusWindow(app: OpenApp, hwnd?: number): number | null {
  if (hwnd === undefined) return app.hwnds[0] ?? null;
  return app.hwnds.includes(hwnd) ? hwnd : null;
}

export type FocusRunner = (script: string, args: Record<string, number>) => Promise<string>;

export async function focusWindow(
  hwnd: number,
  run: FocusRunner = (script, args) => runPsScript('fast', script, args)
): Promise<boolean> {
  const result = JSON.parse(await run('focus-window.ps1', { Hwnd: hwnd }));
  return result.ok === true;
}

export async function getOpenApps(): Promise<OpenApp[]> {
  const apps = groupApps(JSON.parse(await runPsScript('fast', 'list-windows.ps1')), process.pid);
  const paths = apps.map((a) => a.exePath).filter((p): p is string => p !== null);
  const descriptions = await describeExes(paths);
  for (const a of apps) {
    a.displayName = pickDisplayName(a.exePath ? descriptions.get(a.exePath) : null, a.processName);
  }
  return apps;
}
