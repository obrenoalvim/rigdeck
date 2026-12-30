import type { MessageVars } from './lib/messages.js';
export type StepType = 'launch' | 'cmd' | 'key' | 'sound' | 'obs' | 'text' | 'power' | 'close' | 'audio' | 'wake' | 'profile' | 'window' | 'http';

export const POWER_ACTIONS = ['lock', 'display-off', 'sleep', 'restart', 'shutdown'] as const;
export type PowerAction = (typeof POWER_ACTIONS)[number];

export const WINDOW_ACTIONS = ['minimize', 'maximize', 'left', 'right', 'next-monitor', 'topmost', 'desktop'] as const;
export type WindowAction = (typeof WINDOW_ACTIONS)[number];

export type ObsAction =
  | 'scene'
  | 'mic-mute'
  | 'mic-unmute'
  | 'mic-toggle'
  | 'start-record'
  | 'stop-record'
  | 'start-stream'
  | 'stop-stream';

export interface PresetStep {
  type: StepType;
  target?: string;
  processName?: string;
  monitor?: number;
  fullscreen?: boolean;
  command?: string;
  key?: string;
  text?: string;
  enter?: boolean;
  path?: string;
  action?: ObsAction | PowerAction | WindowAction;
  sceneName?: string;
  inputName?: string;
  delayMs?: number;
  volume?: number;
  muted?: boolean;
  deviceId?: string;
  deviceName?: string;
  mac?: string;
  profileId?: string;
  url?: string;
  method?: 'GET' | 'POST';
  body?: string;
  headerName?: string;
  headerValue?: string;
}

export interface Sound {
  id: string;
  name: string;
  path: string | null;
  keybind: string | null;
}

export const WIDGET_TYPES = ['stopwatch', 'timer', 'pomodoro', 'games', 'mic', 'weather', 'network', 'music', 'cs2', 'output', 'clock', 'notifications', 'countdown', 'todo', 'night-light', 'water', 'currency', 'disk', 'send', 'counter', 'draw', 'note', 'brightness', 'habits', 'perf', 'calendar', 'reminders', 'worldclock', 'interval', 'uptime', 'touchpad', 'feed', 'score', 'battery', 'servers', 'open-program', 'presentation', 'volume', 'sleep-timer', 'shortcuts'];

export const STATE_SOURCES = ['obs-mic', 'obs-record', 'obs-stream', 'mic-muted', 'master-muted'] as const;

export const TILE_SIZES = ['1x1', '2x1', '2x2'] as const;
export type TileSize = (typeof TILE_SIZES)[number];
export type StateSource = (typeof STATE_SOURCES)[number];

export interface Schedule {
  time: string;
  days: number[];
}

export interface Preset {
  id: string;
  name: string;
  kind?: 'folder' | 'launcher' | 'fs-folder' | 'widget';
  path?: string;
  icon?: string;
  parentId?: string | null;
  pinned?: boolean;
  steps?: PresetStep[];
  doubleSteps?: PresetStep[];
  altSteps?: PresetStep[] | null;
  altName?: string | null;
  triggerProcess?: string | null;
  widget?: { type: string; options?: Record<string, unknown> };
  stateSource?: StateSource | null;
  iconOn?: string | null;
  colorOn?: string | null;
  iconImage?: string | null;
  bgColor?: string | null;
  titlePos?: 'bottom' | 'top' | 'hidden';
  liveSource?: 'cpu' | 'ram' | 'disk' | 'clock' | null;
  size?: TileSize;
  schedule?: Schedule | null;
  confirm?: boolean | null;
}

export interface Monitor {
  x: number;
  y: number;
  width: number;
  height: number;
  primary: boolean;
  work: { x: number; y: number; width: number; height: number };
}

export interface Program {
  name: string;
  target: string;
  processName?: string;
  source: 'App' | 'Steam' | 'Epic' | 'GOG' | 'Ubisoft' | 'EA' | 'Battle.net';
  category?: 'game' | 'app';
}

export interface StepResult {
  step?: string;
  ok: boolean;
  error?: string;
  errorKey?: string;
  errorVars?: MessageVars;
  stepKey?: string;
  stepVars?: MessageVars;
  [key: string]: unknown;
}
