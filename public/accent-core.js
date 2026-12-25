const HEX = /^#[0-9a-fA-F]{6}$/;
const MIN_CONTRAST = 4.5;
const HIGH_CONTRAST = 7;

export const isHexColor = (value) => typeof value === 'string' && HEX.test(value);

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const toHex = (rgb) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

const mixTo = (hex, target, t) => toHex(channels(hex).map((c) => c + (target - c) * t));

function luminance(hex) {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export const textOn = (hex) => (contrast(hex, '#000000') >= contrast(hex, '#ffffff') ? '#000000' : '#ffffff');

export function accentVars(hex, theme, panel, soft) {
  if (theme === 'contraste') {
    const accent = fitAccent(hex, soft, HIGH_CONTRAST);
    return { '--accent': accent, '--accent-strong': accent };
  }
  const accent = fitAccent(hex, panel);
  return {
    '--accent': accent,
    '--accent-soft': `color-mix(in srgb, ${accent} 16%, transparent)`,
    '--accent-strong': accent,
  };
}

export function fitAccent(hex, background, min = MIN_CONTRAST) {
  if (contrast(hex, background) >= min) return hex;
  let best = null;
  for (const target of [0, 255]) {
    for (let step = 1; step <= 255; step++) {
      const candidate = mixTo(hex, target, step / 255);
      if (contrast(candidate, background) < min) continue;
      if (!best || step < best.step) best = { step, candidate };
      break;
    }
  }
  return best.candidate;
}
