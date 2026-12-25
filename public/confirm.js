import { t } from './i18n.js';

export function confirmDialog(message, { okLabel = t('Confirmar'), danger = false } = {}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'confirm-dialog';
  const text = Object.assign(document.createElement('p'), { textContent: message });
  const actions = Object.assign(document.createElement('div'), { className: 'confirm-actions' });
  const button = (label, className, value) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: label, className });
    b.onclick = () => dialog.close(value);
    return b;
  };
  const cancel = button(t('Cancelar'), 'btn-ghost', '');
  actions.append(cancel, button(okLabel, danger ? 'btn-solid danger' : 'btn-solid', 'ok'));
  dialog.append(text, actions);
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close('');
  });
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  document.body.append(dialog);
  dialog.showModal();
  cancel.focus();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue === 'ok');
    });
  });
}
