import { t } from './i18n.js';
import { powerConfirm } from './power-core.js';

const NO_ASK_KINDS = ['folder', 'fs-folder', 'widget'];

export function runConfirm(preset, variant) {
  const power = powerConfirm(preset, variant);
  if (power) return { ...power, danger: true };
  if (!preset.confirm || NO_ASK_KINDS.includes(preset.kind)) return null;
  return { message: t('Executar "{nome}"?', { nome: preset.name }), okLabel: t('Executar') };
}
