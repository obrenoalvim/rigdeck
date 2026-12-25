export const SEND_MAX = 2000;
export const FILE_MAX = 2 * 1024 ** 3;

export function isLink(text) {
  const clean = String(text).trim();
  if (!clean || /\s/.test(clean)) return false;
  try {
    return ['http:', 'https:'].includes(new URL(clean).protocol);
  } catch {
    return false;
  }
}
