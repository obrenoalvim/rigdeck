import { t } from '../i18n.js';

export function controllable(monitors) {
  return monitors.filter((monitor) => monitor.level !== null);
}

export function brightnessFace(monitors) {
  const accepting = controllable(monitors);
  if (!accepting.length) return { value: t('Sem controle'), sub: t('Brilho') };
  const [first] = accepting;
  return { value: `${first.level}%`, sub: accepting.length === 1 ? t('Brilho') : first.name };
}
