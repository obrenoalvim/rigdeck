import { dateLocale } from './i18n.js';

export const REST_KEY = 'rigdeck-rest-minutes';

export const REST_DELAYS = [0, 1, 5, 15, 30];

const BLOCKING_WIDGETS = ['timer', 'pomodoro', 'interval', 'touchpad'];

const SHIFTS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

export const REST_STEP_PX = 48;

export function restMinutesOf(storage) {
  try {
    const minutes = Number(storage.getItem(REST_KEY));
    return REST_DELAYS.includes(minutes) ? minutes : 0;
  } catch {
    return 0;
  }
}

export function writeRestMinutes(storage, minutes) {
  if (minutes) storage.setItem(REST_KEY, String(minutes));
  else storage.removeItem(REST_KEY);
}

export function restRearmsOn(key, open) {
  return key === REST_KEY && !open;
}

export function restBlockedBy({ overlayOpen, dragging, widgetTypes }) {
  return overlayOpen || dragging || [...widgetTypes].some((type) => BLOCKING_WIDGETS.includes(type));
}

export function restOffset(minute, room) {
  const [dx, dy] = SHIFTS[minute % SHIFTS.length];
  const reach = (space, step) => Math.max(0, Math.min(space, REST_STEP_PX)) * step;
  return { x: reach(room.x, dx), y: reach(room.y, dy) };
}

export function restTrackText(music) {
  return music?.playing && music.title ? [music.title, music.artist].filter(Boolean).join(' · ') : '';
}

export function restWeatherCity(presets) {
  return presets.find((p) => p.widget?.type === 'weather' && p.widget.options?.city)?.widget.options.city ?? '';
}

export function restDateText(date) {
  return new Intl.DateTimeFormat(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
}

export function restTimeText(date) {
  return date.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
}
