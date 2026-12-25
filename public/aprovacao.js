import { t } from './i18n.js';

const code = document.getElementById('code');
const msg = document.getElementById('msg');
const waiting = msg.textContent;
const invite = new URLSearchParams(location.hash.slice(1)).get('convite');
history.replaceState(null, '', location.pathname);
if (invite) {
  await fetch('/api/approval/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ convite: invite }),
    cache: 'no-store',
  }).catch(() => {});
}

async function check() {
  try {
    const res = await fetch('/api/approval/status', { cache: 'no-store' });
    if (res.status === 429) {
      code.textContent = '';
      msg.textContent = t('Muitos pedidos agora. Tentando de novo.');
      return void setTimeout(check, 5000);
    }
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (data.state === 'ok') return location.replace('/');
    if (data.state === 'refused') {
      code.textContent = '';
      msg.textContent = t('O pedido deste aparelho foi recusado.');
      return;
    }
    code.textContent = data.code;
    msg.textContent = waiting;
  } catch {
    msg.textContent = t('Sem resposta do PC, tentando de novo.');
  }
  setTimeout(check, 2000);
}

check();
