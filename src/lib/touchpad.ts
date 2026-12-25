import { KeyedError } from './messages.js';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOUCHPAD_SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'touchpad-stream.ps1');

export const TOUCH_MAX_ACTIONS = 50;
const MOVE_MAX = 500;
const SCROLL_MAX = 1200;
const BLOCKED_MSG = 'O Windows não aceitou o comando nesta janela';
const NO_REPLY_MSG = 'O PC não respondeu a tempo.';

export type TouchButton = 'left' | 'right';
export type TouchAction =
  | { op: 'move'; dx: number; dy: number }
  | { op: 'scroll'; dy: number }
  | { op: 'down' | 'up' | 'click'; button: TouchButton }
  | { op: 'text'; text: string }
  | { op: 'key'; key: string; mods: TouchModifier[] };

const BUTTONS: string[] = ['left', 'right'];
const TOUCH_TEXT_MAX = 200;
const TOUCH_KEYS = ['ESC', 'TAB', 'ENTER', 'BACKSPACE', 'LEFT', 'RIGHT', 'UP', 'DOWN'];
const KEY_NAMES = new Set<string>([...TOUCH_KEYS, ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789']);
export const TOUCH_MODIFIERS = ['ctrl', 'alt', 'shift', 'win'] as const;
export type TouchModifier = (typeof TOUCH_MODIFIERS)[number];

const inRange = (value: unknown, max: number): value is number => Number.isInteger(value) && Math.abs(value as number) <= max;
const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && Array.from(value).length <= TOUCH_TEXT_MAX && !/[\u0000-\u001f\u007f]/.test(value);
const isMods = (value: unknown): value is TouchModifier[] =>
  Array.isArray(value) &&
  value.length <= TOUCH_MODIFIERS.length &&
  new Set(value).size === value.length &&
  value.every((mod) => (TOUCH_MODIFIERS as readonly unknown[]).includes(mod));

function parseAction(raw: unknown): TouchAction {
  const a = (raw ?? {}) as Record<string, unknown>;
  if (a.op === 'move' && inRange(a.dx, MOVE_MAX) && inRange(a.dy, MOVE_MAX)) return { op: 'move', dx: a.dx, dy: a.dy };
  if (a.op === 'scroll' && inRange(a.dy, SCROLL_MAX)) return { op: 'scroll', dy: a.dy };
  if ((a.op === 'down' || a.op === 'up' || a.op === 'click') && BUTTONS.includes(a.button as string)) {
    return { op: a.op, button: a.button as TouchButton };
  }
  if (a.op === 'text' && isText(a.text)) return { op: 'text', text: a.text };
  if (
    a.op === 'key' &&
    typeof a.key === 'string' &&
    KEY_NAMES.has(a.key) &&
    isMods(a.mods) &&
    !(a.key === 'L' && a.mods.includes('win'))
  ) {
    return { op: 'key', key: a.key, mods: a.mods };
  }
  throw new Error('ação do touchpad inválida');
}

export function parseTouchActions(body: unknown): TouchAction[] {
  const list = (body as { actions?: unknown } | null | undefined)?.actions;
  if (!Array.isArray(list) || list.length > TOUCH_MAX_ACTIONS) {
    throw new KeyedError('esperado uma lista de até {total} ações', { total: TOUCH_MAX_ACTIONS });
  }
  return list.map(parseAction);
}

export interface TouchpadOptions {
  idleMs?: number;
  holdMs?: number;
  replyMs?: number;
}

interface Waiting {
  child: ChildProcess;
  resolve: () => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export function createTouchpad(spawnProc: () => ChildProcess, { idleMs = 60_000, holdMs = 3_000, replyMs = 5_000 }: TouchpadOptions = {}) {
  let proc: ChildProcess | null = null;
  let nextId = 1;
  let tail: Promise<void> = Promise.resolve();
  let idle: NodeJS.Timeout | undefined;
  let watchdog: NodeJS.Timeout | undefined;
  const waiting = new Map<number, Waiting>();
  const held = new Set<TouchButton>();

  function failWaiting(child: ChildProcess): void {
    for (const [id, w] of waiting) {
      if (w.child !== child) continue;
      clearTimeout(w.timer);
      waiting.delete(id);
      w.reject(new Error(NO_REPLY_MSG));
    }
  }

  function start(): ChildProcess {
    const child = spawnProc();
    proc = child;
    const gone = () => {
      if (proc === child) proc = null;
      failWaiting(child);
    };
    readline.createInterface({ input: child.stdout! }).on('line', (line) => {
      let reply: { id: number; ok: boolean };
      try {
        reply = JSON.parse(line);
      } catch {
        return;
      }
      const w = waiting.get(reply.id);
      if (!w) return;
      clearTimeout(w.timer);
      waiting.delete(reply.id);
      if (reply.ok) w.resolve();
      else w.reject(new Error(BLOCKED_MSG));
    });
    child.on('exit', gone);
    child.on('error', gone);
    child.stdin!.on('error', gone);
    return child;
  }

  function stop(): void {
    const current = proc;
    proc = null;
    current?.stdin?.end();
  }

  function exchange(actions: TouchAction[]): Promise<void> {
    clearTimeout(idle);
    const child = proc ?? start();
    const id = nextId++;
    for (const action of actions) {
      if (action.op === 'down') held.add(action.button);
    }
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        if (proc === child) proc = null;
        child.kill();
        reject(new Error(NO_REPLY_MSG));
      }, replyMs);
      waiting.set(id, { child, resolve, reject, timer });
      child.stdin!.write(`${JSON.stringify({ id, actions })}\n`);
    }).then(() => {
      for (const action of actions) {
        if (action.op === 'down') held.add(action.button);
        else if (action.op === 'up') held.delete(action.button);
      }
    });
  }

  function settle(): void {
    clearTimeout(watchdog);
    watchdog = undefined;
    if (held.size) {
      watchdog = setTimeout(() => {
        send([...held].map((button): TouchAction => ({ op: 'up', button }))).catch(() => {});
      }, holdMs);
      watchdog.unref();
    } else {
      idle = setTimeout(() => {
        if (!waiting.size) stop();
      }, idleMs);
      idle.unref();
    }
  }

  function send(actions: TouchAction[]): Promise<void> {
    const job = tail.then(() => exchange(actions)).finally(settle);
    tail = job.catch(() => {});
    return job;
  }

  return {
    send,
    close(): void {
      clearTimeout(idle);
      clearTimeout(watchdog);
      held.clear();
      stop();
    },
  };
}

export const touchpad = createTouchpad(() =>
  spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', TOUCHPAD_SCRIPT], { windowsHide: true })
);
