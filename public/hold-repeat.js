export function createHoldRepeat({ send, onError, delay = 400, interval = 120 }) {
  let timer = null;
  let cycle = 0;
  let pending = 0;
  let repeated = false;

  const stop = () => {
    cycle++;
    clearTimeout(timer);
  };

  const step = async () => {
    pending++;
    try {
      await send();
    } catch (error) {
      stop();
      onError(error);
    } finally {
      pending--;
    }
  };

  const schedule = (ms, current) => {
    timer = setTimeout(() => repeat(current), ms);
  };

  const repeat = async (current) => {
    repeated = true;
    if (!pending) await step();
    if (current === cycle) schedule(interval, current);
  };

  return {
    press() {
      stop();
      repeated = false;
      schedule(delay, cycle);
    },
    release: stop,
    keydown(e) {
      if (e.repeat) e.preventDefault();
    },
    click({ detail }) {
      if (detail === 0 || !repeated) return step();
    },
  };
}
