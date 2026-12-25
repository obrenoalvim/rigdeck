import { t } from '../i18n.js';

export const STEP = 2;
export const DRAG_MIN_PX = 5;
export const TAP_MAX_MS = 450;

const clampLevel = (n) => Math.min(100, Math.max(0, Math.round(n)));

export function normalizeVolumeOptions(options) {
  if (options?.target === 'session' && typeof options.name === 'string' && options.name.trim()) {
    return { target: 'session', name: options.name.trim() };
  }
  return { target: options?.target === 'mic' ? 'mic' : 'master' };
}

export const sessionName = (session) => session.displayName || session.processName;

export function pathsOf(audio, options) {
  if (options.target === 'mic') return ['/audio/mic'];
  if (options.target !== 'session') return ['/audio/master'];
  return (audio?.sessions ?? []).filter((s) => sessionName(s) === options.name).map((s) => `/audio/session/${s.pid}`);
}

export const choiceOf = (options) => (options.target === 'session' ? `s:${options.name}` : options.target);

export const optionsOfChoice = (choice) =>
  normalizeVolumeOptions(String(choice).startsWith('s:') ? { target: 'session', name: String(choice).slice(2) } : { target: choice });

export function nameOf(options) {
  if (options.target === 'mic') return t('Microfone');
  if (options.target === 'session') return options.name;
  return t('Som do PC');
}

export function targetOf(audio, options) {
  if (options.target === 'mic') return audio.mic.available ? audio.mic : null;
  if (options.target === 'session') return audio.sessions.find((s) => sessionName(s) === options.name) ?? null;
  return audio.master;
}

export function withTarget(audio, options, changes) {
  if (options.target === 'session') {
    return { ...audio, sessions: audio.sessions.map((s) => (sessionName(s) === options.name ? { ...s, ...changes } : s)) };
  }
  const key = options.target === 'mic' ? 'mic' : 'master';
  return { ...audio, [key]: { ...audio[key], ...changes } };
}

export function volumeView(audio, options) {
  const name = nameOf(options);
  if (!audio) return { name, state: 'idle', value: '--', level: 0, muted: false };
  const target = targetOf(audio, options);
  if (target) return { name, state: 'ok', value: `${clampLevel(target.volume)}%`, level: clampLevel(target.volume), muted: target.muted };
  if (options.target === 'mic') return { name, state: 'unavailable', value: t('Sem microfone'), level: 0, muted: false };
  return { name, state: 'closed', value: t('Fechado'), level: 0, muted: false };
}

export function stepLevel(level, direction) {
  return clampLevel(level + direction * STEP);
}

export function startDrag(level, x, y) {
  return { level, x, y, anchored: false, anchorY: y, anchorLevel: level };
}

export function dragMove(drag, x, y, heightPx) {
  if (!drag.anchored) {
    const dy = Math.abs(y - drag.y);
    if (dy < DRAG_MIN_PX || dy <= Math.abs(x - drag.x)) return drag;
    return { ...drag, anchored: true, anchorY: y, anchorLevel: drag.level };
  }
  return { ...drag, level: clampLevel(drag.anchorLevel - ((y - drag.anchorY) * 100) / heightPx) };
}

export function keepRead(sender, revision, dragging) {
  return !dragging && !sender.busy() && sender.revision() === revision;
}

export function shownLevel(view, drag) {
  return view.state === 'ok' && drag ? drag.level : view.level;
}
