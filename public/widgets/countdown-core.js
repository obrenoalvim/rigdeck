import { t } from '../i18n.js';

const DAY_MS = 86_400_000;

export function daysUntil(date, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const target = new Date(y, mo, d);
  if (target.getFullYear() !== y || target.getMonth() !== mo || target.getDate() !== d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / DAY_MS);
}

export function countdownText(days) {
  if (days === null) return { value: '--', sub: t('escolha a data') };
  if (days === 0) return { value: t('Hoje'), sub: '' };
  const n = Math.abs(days);
  const unit = n === 1 ? t('dia') : t('dias');
  return days > 0 ? { value: String(n), sub: unit } : { value: String(n), sub: t('{unidade} atrás', { unidade: unit }) };
}
