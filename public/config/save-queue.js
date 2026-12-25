import { keepDrafts, sameData } from './drafts.js';

export function createSaveQueue({ send, onState, delay = 400, retryDelay = 5000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const pending = new Map();
  const failed = new Set();
  let sending = null;
  let running = null;
  let timer = null;
  let version = 0;

  function disarm() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function arm(ms) {
    disarm();
    timer = setTimer(() => {
      timer = null;
      flush();
    }, ms);
  }

  async function run() {
    failed.clear();
    let error = null;
    for (;;) {
      const next = [...pending].find(([id]) => !failed.has(id));
      if (!next) break;
      const [id, patch] = next;
      pending.delete(id);
      const current = (sending = { id, patch, dropped: false });
      try {
        await send(id, patch);
      } catch (e) {
        if (!current.dropped) {
          pending.set(id, { ...patch, ...pending.get(id) });
          failed.add(id);
          error = e;
        }
      }
      sending = null;
      version++;
    }
    running = null;
    if (!pending.size) return onState('saved');
    onState('error', error);
    arm(retryDelay);
  }

  function flush() {
    disarm();
    if (!running && pending.size) running = run();
    return running ?? Promise.resolve();
  }

  function push(id, patch) {
    pending.set(id, { ...pending.get(id), ...patch });
    failed.delete(id);
    version++;
    onState('saving');
    arm(delay);
  }

  function drop(ids) {
    let removed = false;
    for (const id of ids) {
      removed = pending.delete(id) || removed;
      if (sending?.id === id) sending.dropped = true;
    }
    version++;
    if (!removed || running || pending.size) return;
    disarm();
    onState('saved');
  }

  function unsaved() {
    const out = new Map();
    if (sending && !sending.dropped) out.set(sending.id, sending.patch);
    for (const [id, patch] of pending) out.set(id, { ...out.get(id), ...patch });
    return out;
  }

  function clear() {
    disarm();
    drop([...unsaved().keys()]);
  }

  return { push, flush, drop, clear, unsaved, get version() { return version; } };
}

export function mergeReload(local, server, unsaved) {
  const overlaid = server.map((p) => (unsaved.has(p.id) ? { ...p, ...unsaved.get(p.id) } : p));
  return keepDrafts(overlaid, local).map((next) => {
    const old = local.find((p) => p.id === next.id);
    return old && sameData(old, next) ? old : next;
  });
}
