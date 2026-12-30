export const POLL_MS = 1500;

export function sameView(a, b) {
  return !!a && !!b && a.processName === b.processName && a.items.length === b.items.length
    && a.items.every((item, i) => item.id === b.items[i].id && item.label === b.items[i].label);
}

export function createLatestGate() {
  let issued = 0;
  let shown = 0;
  return {
    issue: () => ++issued,
    accept(stamp) {
      if (stamp < shown) return false;
      shown = stamp;
      return true;
    },
  };
}
