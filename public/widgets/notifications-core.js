export const ROTATE_MS = 3000;

export function currentApp(apps, now) {
  return apps[Math.floor(now / ROTATE_MS) % apps.length] ?? null;
}

export function hasNews(before, after) {
  const counts = new Map(before.map((app) => [app.id, app.count ?? 0]));
  return after.some((app) => !counts.has(app.id) || (app.count ?? 0) > counts.get(app.id));
}

export function countText(count) {
  if (count === null) return '';
  return count > 99 ? '99+' : String(count);
}
