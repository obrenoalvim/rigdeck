export type StepType = 'launch' | 'cmd' | 'key' | 'sound' | 'obs';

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
  path?: string;
  action?: ObsAction;
  sceneName?: string;
  inputName?: string;
  delayMs?: number;
}

export interface Sound {
  id: string;
  name: string;
  path: string | null;
  keybind: string | null;
}

export const WIDGET_TYPES = ['stopwatch', 'timer', 'pomodoro', 'games', 'mic', 'weather', 'network', 'music', 'cs2', 'output', 'clock'];

export const STATE_SOURCES = ['obs-mic', 'obs-record', 'obs-stream', 'mic-muted', 'master-muted'] as const;

export const TILE_SIZES = ['1x1', '2x1', '2x2'] as const;
export type TileSize = (typeof TILE_SIZES)[number];
export type StateSource = (typeof STATE_SOURCES)[number];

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
}

export interface Monitor {
  x: number;
  y: number;
  width: number;
  height: number;
  primary: boolean;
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
  [key: string]: unknown;
}
