export const mmss = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function musicTime(np, now = Date.now()) {
  if (!np?.title || !(np.duration > 0)) return null;
  const elapsed = np.playing && np.at ? (now - np.at) / 1000 : 0;
  const position = Math.max(0, Math.min(np.duration, np.position + elapsed));
  return { ratio: position / np.duration, position: mmss(position), duration: mmss(np.duration) };
}
