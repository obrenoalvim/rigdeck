import { api } from './api.js';
import { t } from './i18n.js';
import { openModal } from './picker.js';
import { showToast } from './toast.js';
import { TABS } from './tabs-core.js';

const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

export async function askNewTab() {
  const modal = openModal(t('Nova aba'), t('Uma tela separada, só com os botões que você colocar nela.'));
  const input = make('input', 'picker-search');
  input.placeholder = t('Nome da aba');
  input.maxLength = 30;
  input.setAttribute('aria-label', t('Nome da aba'));
  const submit = () => input.value.trim() && modal.finish(input.value.trim());
  input.onkeydown = (e) => {
    if (e.key === 'Enter') submit();
  };
  const cancel = make('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  const ok = make('button', 'btn-solid', t('CRIAR'));
  ok.type = 'button';
  ok.onclick = submit;
  modal.body.append(input);
  modal.footer.append(cancel, ok);
  input.focus();
  const name = await modal.result;
  if (!name) return null;
  try {
    return await api('/presets', { method: 'POST', body: JSON.stringify({ name, kind: 'folder', steps: [], parentId: TABS }) });
  } catch (e) {
    showToast(t('Erro criando a aba: {erro}', { erro: e.message }), false);
    return null;
  }
}
