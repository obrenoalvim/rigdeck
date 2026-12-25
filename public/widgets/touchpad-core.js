export const SPEEDS = { lenta: 0.5, normal: 1, rapida: 2 };
export const SPEED_DEFAULT = 'normal';
export const MOVE_MAX = 500;
export const SCROLL_MAX = 1200;
const MAX_ACTIONS = 50;
const MAX_RETRIES = 3;
const ACCEL_PX = 25;
const SCROLL_GAIN = 1.2;
const TAP_MS = 250;
const TAP_SLOP = 10;
const DOUBLE_MS = 300;
const STALE_MS = 2000;
export const LINE_MAX = 100;
export const TEXT_MAX = 200;
export const MODIFIERS = ['ctrl', 'alt', 'shift', 'win'];

const clamp = (value, max) => Math.max(-max, Math.min(max, value));

const graphemes = (text) =>
  [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text.normalize('NFC'))].map((part) => part.segment);

export function typedDiff(prev, next) {
  const before = graphemes(prev);
  const after = graphemes(next);
  let same = 0;
  while (same < before.length && same < after.length && before[same] === after[same]) same++;
  return { erase: before.length - same, text: after.slice(same).join('') };
}

export function textChunks(text) {
  const chunks = [];
  const points = Array.from(text);
  for (let i = 0; i < points.length; i += TEXT_MAX) chunks.push(points.slice(i, i + TEXT_MAX).join(''));
  return chunks;
}

export function keyAction(key, mods = []) {
  return { op: 'key', key, mods: [...mods] };
}

export function toggleMod(mods, mod) {
  return mods.includes(mod) ? mods.filter((m) => m !== mod) : [...mods, mod];
}

export function typedPlan(prev, value, mods = [], composing = false) {
  const next = value.replaceAll('\t', ' ');
  const { erase, text } = typedDiff(prev, next);
  if (!erase && mods.length && /^[A-Za-z0-9]$/.test(text)) {
    return { actions: [keyAction(text.toUpperCase(), mods)], line: prev };
  }
  const actions = [];
  for (let i = 0; i < erase; i++) actions.push(keyAction('BACKSPACE'));
  for (const chunk of textChunks(text)) actions.push({ op: 'text', text: chunk });
  return { actions, line: !composing && graphemes(next).length > LINE_MAX ? '' : next };
}

export function createTypedLine(input) {
  let last = '';
  let generation = 0;
  return {
    flush(route, mods, composing) {
      const plan = typedPlan(last, input.value, mods, composing);
      last = plan.line;
      if (input.value !== plan.line) input.value = plan.line;
      const run = generation;
      for (const action of plan.actions) {
        if (run !== generation) break;
        route(action);
      }
      return plan.actions.length > 0;
    },
    clear() {
      generation++;
      last = '';
      input.value = '';
    },
  };
}

export function scaleMove(dx, dy, speed) {
  const boost = 1 + 0.5 * Math.min(Math.hypot(dx, dy) / ACCEL_PX, 1);
  const gain = (SPEEDS[speed] ?? SPEEDS[SPEED_DEFAULT]) * boost;
  return { dx: dx * gain, dy: dy * gain };
}

export function createTouchGestures({ emit, now = Date.now }) {
  const pointers = new Map();
  let episode = null;
  let lastTapEnd = -Infinity;
  let dragging = false;

  return {
    down(id, x, y) {
      pointers.set(id, { x, y });
      if (pointers.size === 1) {
        episode = { start: now(), most: 1, moved: 0 };
        if (now() - lastTapEnd < DOUBLE_MS) {
          dragging = true;
          emit({ op: 'down', button: 'left' });
        }
      } else {
        episode.most = Math.max(episode.most, pointers.size);
      }
    },
    move(id, x, y) {
      const p = pointers.get(id);
      if (!p) return;
      const dx = x - p.x;
      const dy = y - p.y;
      p.x = x;
      p.y = y;
      episode.moved += Math.abs(dx) + Math.abs(dy);
      emit(pointers.size === 1 ? { op: 'move', dx, dy } : { op: 'scroll', dy });
    },
    up(id) {
      if (!pointers.delete(id) || pointers.size > 0) return;
      if (dragging) {
        dragging = false;
        emit({ op: 'up', button: 'left' });
      } else if (episode.moved < TAP_SLOP && now() - episode.start < TAP_MS) {
        if (episode.most === 1) {
          emit({ op: 'click', button: 'left' });
          lastTapEnd = now();
        } else if (episode.most === 2) {
          emit({ op: 'click', button: 'right' });
        }
      }
      episode = null;
    },
    cancel() {
      pointers.clear();
      episode = null;
      if (dragging) {
        dragging = false;
        emit({ op: 'up', button: 'left' });
      }
    },
  };
}

const isTyping = (action) => action.op === 'text' || action.op === 'key';

export function createTouchSender({ send, onError, onLost = () => {}, now = Date.now }) {
  const queue = [];
  const queuedAt = new WeakMap();
  const held = new Set();
  const motion = { x: 0, y: 0 };
  let scroll = 0;
  let speed = SPEED_DEFAULT;
  let inFlight = false;
  let warned = false;
  let retries = 0;

  function pushMove(dx, dy) {
    const last = queue.at(-1);
    if (last?.op === 'move' && Math.abs(last.dx + dx) <= MOVE_MAX && Math.abs(last.dy + dy) <= MOVE_MAX) {
      last.dx += dx;
      last.dy += dy;
    } else {
      queue.push({ op: 'move', dx, dy });
    }
  }

  function pushScroll(dy) {
    const last = queue.at(-1);
    if (last?.op === 'scroll' && Math.abs(last.dy + dy) <= SCROLL_MAX) last.dy += dy;
    else queue.push({ op: 'scroll', dy });
  }

  function flush() {
    while (Math.abs(motion.x) >= 1 || Math.abs(motion.y) >= 1) {
      const dx = clamp(Math.trunc(motion.x), MOVE_MAX);
      const dy = clamp(Math.trunc(motion.y), MOVE_MAX);
      motion.x -= dx;
      motion.y -= dy;
      pushMove(dx, dy);
    }
    while (Math.abs(scroll) >= 1) {
      const dy = clamp(Math.trunc(scroll), SCROLL_MAX);
      scroll -= dy;
      pushScroll(dy);
    }
  }

  function dispatch(batch) {
    inFlight = true;
    send(batch).then(
      () => {
        inFlight = false;
        warned = false;
        retries = 0;
        kick();
      },
      (error) => {
        inFlight = false;
        const lost = batch.some(isTyping) || queue.some(isTyping);
        const releases = new Set([...batch, ...queue].filter((a) => a.op === 'up').map((a) => a.button));
        queue.length = 0;
        if (releases.size && retries < MAX_RETRIES) {
          retries++;
          for (const button of releases) queue.push({ op: 'up', button });
        } else {
          retries = 0;
        }
        if (lost) onLost();
        if (lost || !warned) {
          warned = true;
          onError(error);
        }
        kick();
      }
    );
  }

  function expire() {
    const limit = now() - STALE_MS;
    let lost = false;
    for (let i = 0; i < queue.length; ) {
      const action = queue[i];
      if (isTyping(action) && (queuedAt.get(action) < limit || (lost && action.key === 'BACKSPACE'))) {
        queue.splice(i, 1);
        lost = true;
      } else {
        i++;
      }
    }
    if (lost) onLost();
  }

  function kick() {
    expire();
    if (!inFlight && queue.length) dispatch(queue.splice(0, MAX_ACTIONS));
  }

  function route(action) {
    if (action.op === 'move') {
      const moved = scaleMove(action.dx, action.dy, speed);
      motion.x += moved.dx;
      motion.y += moved.dy;
      flush();
    } else if (action.op === 'scroll') {
      scroll += action.dy * SCROLL_GAIN * SPEEDS[speed];
      flush();
    } else {
      queuedAt.set(action, now());
      queue.push(action);
      if (action.op === 'down') held.add(action.button);
      if (action.op === 'up') held.delete(action.button);
    }
    kick();
  }

  return {
    route,
    beat() {
      expire();
      if (!inFlight && !queue.length && held.size) dispatch([]);
    },
    releaseAll() {
      for (const button of [...held]) route({ op: 'up', button });
    },
    setSpeed(next) {
      speed = SPEEDS[next] ? next : SPEED_DEFAULT;
    },
  };
}
