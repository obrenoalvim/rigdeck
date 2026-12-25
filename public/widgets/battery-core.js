import { t } from '../i18n.js';

export const LOW_PERCENT = 20;
export const REARM_PERCENT = 30;

export const noneText = () => t('Nenhum aparelho conectado informou a bateria ao Windows');

export function isLow(device) {
  return device.percent <= LOW_PERCENT && !device.charging;
}

export function batteryFace(devices) {
  const lowest = devices[0];
  if (!lowest) return { value: t('Baterias'), sub: noneText(), low: false };
  return { value: `${lowest.percent}%`, sub: lowest.name, low: isLow(lowest) };
}

export function tileRows(devices, size) {
  const max = size.endsWith('x2') ? 6 : 3;
  if (devices.length <= max) return { shown: devices, more: 0 };
  return { shown: devices.slice(0, max - 1), more: devices.length - max + 1 };
}

export function lowAlerts(devices, alerted) {
  const next = new Set(alerted);
  const fire = [];
  for (const device of devices) {
    if (device.percent > REARM_PERCENT) next.delete(device.key);
    else if (isLow(device) && !next.has(device.key)) {
      next.add(device.key);
      fire.push(device);
    }
  }
  return { fire, alerted: [...next] };
}
