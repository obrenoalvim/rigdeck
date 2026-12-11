export function weatherInfo(code, isDay = true) {
  if (code === 0) return { emoji: isDay ? '☀️' : '🌙', label: 'céu limpo' };
  if (code >= 1 && code <= 2) return { emoji: isDay ? '🌤️' : '☁️', label: 'poucas nuvens' };
  if (code === 3) return { emoji: '☁️', label: 'nublado' };
  if (code === 45 || code === 48) return { emoji: '🌫️', label: 'neblina' };
  if (code >= 51 && code <= 57) return { emoji: '🌦️', label: 'garoa' };
  if (code >= 61 && code <= 67) return { emoji: '🌧️', label: 'chuva' };
  if (code >= 71 && code <= 77) return { emoji: '🌨️', label: 'neve' };
  if (code >= 80 && code <= 82) return { emoji: '🌧️', label: 'pancadas' };
  if (code >= 95 && code <= 99) return { emoji: '⛈️', label: 'tempestade' };
  return { emoji: '☁️', label: 'tempo' };
}

const UNITS = ['B/s', 'KB/s', 'MB/s'];

export function formatBps(bps) {
  let value = bps;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) return `${Math.round(value)} B/s`;
  return `${value.toFixed(1).replace('.', ',')} ${UNITS[unit]}`;
}
