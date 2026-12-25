export function createLatestSender(send, onError) {
  const slots = new Map();
  let revision = 0;

  const settle = (key) => {
    const slot = slots.get(key);
    if (slot.next) {
      const { value } = slot.next;
      slot.next = null;
      start(key, value);
    } else {
      slots.delete(key);
    }
  };

  const start = (key, value) => {
    send(key, value)
      .then(() => {}, (error) => onError(error))
      .then(() => settle(key));
  };

  return {
    set(key, value) {
      revision++;
      const slot = slots.get(key);
      if (slot) {
        slot.next = { value };
        return;
      }
      slots.set(key, { next: null });
      start(key, value);
    },
    busy() {
      return slots.size > 0;
    },
    revision() {
      return revision;
    },
  };
}
