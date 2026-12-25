import type { Monitor, WindowAction } from '../types.js';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface WindowState extends Rect {
  found: boolean;
  hwnd: number;
  zoomed: boolean;
  minimized: boolean;
  topmost: boolean;
}

export type WindowOp =
  | { op: 'minimize' | 'maximize' | 'restore' }
  | { op: 'topmost'; on: boolean }
  | { op: 'place'; rect: Rect };

export type WindowPlan = { ok: true; op: WindowOp } | { ok: false; error: string };

function toRect(area: Monitor['work']): Rect {
  return { left: area.x, top: area.y, right: area.x + area.width, bottom: area.y + area.height };
}

function overlap(a: Rect, b: Rect): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

function monitorIndexOf(monitors: Monitor[], rect: Rect): number {
  let best = 0;
  let bestArea = -1;
  monitors.forEach((monitor, index) => {
    const area = overlap(rect, toRect(monitor.work));
    if (area > bestArea) {
      best = index;
      bestArea = area;
    }
  });
  return best;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function halfOf(area: Rect, side: 'left' | 'right'): Rect {
  const leftWidth = Math.floor((area.right - area.left) / 2);
  return side === 'left'
    ? { left: area.left, top: area.top, right: area.left + leftWidth, bottom: area.bottom }
    : { left: area.left + leftWidth, top: area.top, right: area.right, bottom: area.bottom };
}

function nextMonitorRect(monitors: Monitor[], rect: Rect): Rect {
  const index = monitorIndexOf(monitors, rect);
  const from = toRect(monitors[index].work);
  const to = toRect(monitors[(index + 1) % monitors.length].work);
  const fromWidth = from.right - from.left;
  const fromHeight = from.bottom - from.top;
  const toWidth = to.right - to.left;
  const toHeight = to.bottom - to.top;
  const width = Math.min(Math.round(((rect.right - rect.left) / fromWidth) * toWidth), toWidth);
  const height = Math.min(Math.round(((rect.bottom - rect.top) / fromHeight) * toHeight), toHeight);
  const left = clamp(Math.round(to.left + ((rect.left - from.left) / fromWidth) * toWidth), to.left, to.right - width);
  const top = clamp(Math.round(to.top + ((rect.top - from.top) / fromHeight) * toHeight), to.top, to.bottom - height);
  return { left, top, right: left + width, bottom: top + height };
}

export function planWindow(action: Exclude<WindowAction, 'desktop'>, state: WindowState, monitors: Monitor[]): WindowPlan {
  if (action === 'minimize') return { ok: true, op: { op: 'minimize' } };
  if (action === 'maximize') return { ok: true, op: { op: state.zoomed && !state.minimized ? 'restore' : 'maximize' } };
  if (action === 'topmost') return { ok: true, op: { op: 'topmost', on: !state.topmost } };
  if (action === 'left' || action === 'right') {
    const area = toRect(monitors[monitorIndexOf(monitors, state)].work);
    return { ok: true, op: { op: 'place', rect: halfOf(area, action) } };
  }
  if (monitors.length < 2) return { ok: false, error: 'só existe um monitor, a janela ficou onde estava' };
  return { ok: true, op: { op: 'place', rect: nextMonitorRect(monitors, state) } };
}
