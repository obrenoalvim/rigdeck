import { t } from '../i18n.js';

export const MAX_TEXT = 2000;
const FACE_LINES = 9;

export function noteText(options) {
  return typeof options?.text === 'string' ? options.text.slice(0, MAX_TEXT) : '';
}

export function noteFace(text) {
  const lines = text.split('\n').filter((line) => line.trim()).slice(0, FACE_LINES);
  return lines.length ? lines.join('\n') : t('Toque para escrever');
}
