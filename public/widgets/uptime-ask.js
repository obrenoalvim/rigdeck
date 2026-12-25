import { openModal } from '../picker.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { isWebAddress, typedAddress } from './uptime-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

const siteTexts = () => ({
  title: t('Site no ar'),
  hint: t('Digite o endereço que quer acompanhar.'),
  placeholder: t('https://exemplo.com'),
  address: t('Endereço do site'),
  name: t('Nome curto do site'),
});

export function askSite(current = {}, texts = siteTexts()) {
  const modal = openModal(texts.title, texts.hint);
  const address = el('input', 'picker-search');
  address.type = 'url';
  address.value = current.address ?? '';
  address.placeholder = texts.placeholder;
  address.setAttribute('aria-label', texts.address);
  const name = el('input', 'picker-search');
  name.maxLength = 30;
  name.value = current.name ?? '';
  name.placeholder = t('Nome curto (opcional)');
  name.setAttribute('aria-label', texts.name);
  const save = el('button', 'btn-solid', t('SALVAR'));
  save.type = 'button';
  save.onclick = () => {
    const text = typedAddress(address.value);
    if (!isWebAddress(text)) return showToast(t('Use um endereço que comece com http:// ou https://, sem usuário e senha.'), false);
    const shortName = name.value.trim();
    modal.finish({ address: text, ...(shortName ? { name: shortName } : {}) });
  };
  for (const input of [address, name]) {
    input.onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      save.click();
    };
  }
  const cancel = el('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  modal.body.append(address, name);
  modal.footer.append(cancel, save);
  address.focus();
  return modal.result;
}
