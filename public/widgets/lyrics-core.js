export function parseLrc(text) {
  const lines = [];
  let offset = 0;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const shift = raw.match(/^\[offset:\s*([+-]?\d+)\s*\]/i);
    if (shift) {
      offset = Number(shift[1]) / 1000;
      continue;
    }
    const tags = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!tags.length) continue;
    const last = tags[tags.length - 1];
    const words = raw.slice(last.index + last[0].length).trim();
    for (const [, minutes, seconds] of tags) {
      const time = Math.max(0, Number(minutes) * 60 + Number(seconds.replace(':', '.')) - offset);
      lines.push({ time, text: words || '♪' });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function activeIndex(lines, seconds) {
  let index = -1;
  lines.forEach((line, i) => {
    if (line.time <= seconds) index = i;
  });
  return index;
}
