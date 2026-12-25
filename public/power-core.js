import { t } from './i18n.js';

export function powerConfirm(preset, variant) {
  const steps = variant === 'double' ? preset.doubleSteps : [...(preset.steps || []), ...(preset.altSteps || [])];
  const actions = (steps || [])
    .filter((step) => step.type === 'power')
    .map((step) => step.action);
  if (actions.includes('shutdown')) return { message: t('Desligar o PC agora?'), okLabel: t('Desligar') };
  if (actions.includes('restart')) return { message: t('Reiniciar o PC agora?'), okLabel: t('Reiniciar') };
  return null;
}
