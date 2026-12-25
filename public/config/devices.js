import { api } from '../api.js';
import { dateLocale, t } from '../i18n.js';
import { showToast } from '../toast.js';

const toggle = document.getElementById('pe-approval');
const pendingBox = document.getElementById('pe-approval-pending');
const devicesBox = document.getElementById('pe-approval-devices');

function entry(title, detail, buttons) {
  const row = document.createElement('div');
  row.className = 'pe-device';
  const info = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = title;
  const meta = document.createElement('small');
  meta.textContent = detail;
  info.append(name, meta);
  row.append(info, ...buttons);
  return row;
}

function button(label, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn-ghost small';
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

function note(text) {
  const p = document.createElement('p');
  p.className = 'pe-hint';
  p.textContent = text;
  return p;
}

const nameOf = (name) => name.replace(/Celular|Computador|navegador/g, (word) => t(word));
const when = (ms) => new Date(ms).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' });

export async function paintDevices() {
  const data = await api('/approval');
  toggle.checked = data.enabled;
  pendingBox.replaceChildren(
    ...(data.pending.length
      ? data.pending.map((p) =>
          entry(nameOf(p.name), `${t('Código')} ${p.code}`, [
            button(t('Aprovar'), () => change(`/approval/pending/${p.id}/approve`, { method: 'POST' })),
            button(t('Recusar'), () => change(`/approval/pending/${p.id}/refuse`, { method: 'POST' })),
          ])
        )
      : [note(t('Nenhum pedido no momento.'))])
  );
  devicesBox.replaceChildren(
    ...(data.devices.length
      ? data.devices.map((d) =>
          entry(nameOf(d.name), `${t('Último uso')}: ${when(d.lastUsed)}`, [button(t('Remover'), () => change(`/approval/devices/${d.id}`, { method: 'DELETE' }))])
        )
      : [note(t('Nenhum aparelho aprovado.'))])
  );
}

async function change(path, init) {
  try {
    await api(path, init);
    await paintDevices();
  } catch (e) {
    showToast(t('Erro nos aparelhos: {erro}', { erro: e.message }), false);
  }
}

toggle.addEventListener('change', async () => {
  await change('/approval', { method: 'PUT', body: JSON.stringify({ enabled: toggle.checked }) });
  toggle.dispatchEvent(new Event('approval-saved'));
});
