import { api } from './api.js';
import { state } from './state.js';
import { showToast } from './toast.js';
import { openModal } from './picker.js';
import { confirmDialog } from './confirm.js';
import { icon } from './icon.js';
import { useProfileTheme } from './theme.js';

const button = document.getElementById('profile-btn');
const label = document.getElementById('profile-name');
let data = { active: 'default', profiles: [] };

const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const buttonsText = (n) => `${n} ${n === 1 ? 'botão' : 'botões'}`;

export async function loadProfiles() {
  data = await api('/profiles');
  const active = data.profiles.find((p) => p.id === data.active);
  label.textContent = active?.name ?? '';
  label.hidden = data.profiles.length < 2;
  if (active?.theme) useProfileTheme(active.theme);
  return data;
}

export function otherProfiles() {
  return data.profiles.filter((p) => p.id !== data.active);
}

function fail(e) {
  showToast(`Erro no perfil: ${e.message}`, false);
}

async function askNewProfile() {
  const modal = openModal('Novo perfil', 'Um conjunto separado de botões, por exemplo Trabalho, Jogos ou Stream.');
  const input = make('input', 'picker-search');
  input.placeholder = 'Nome do perfil';
  input.maxLength = 40;
  input.setAttribute('aria-label', 'Nome do perfil');
  const copy = make('label', 'profile-copy');
  const box = Object.assign(document.createElement('input'), { type: 'checkbox' });
  copy.append(box, ' Começar com uma cópia dos botões atuais');
  const cancel = make('button', 'btn-ghost', 'CANCELAR');
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  const ok = make('button', 'btn-solid', 'CRIAR');
  ok.type = 'button';
  const submit = () => input.value.trim() && modal.finish({ name: input.value.trim(), copyCurrent: box.checked });
  ok.onclick = submit;
  input.onkeydown = (e) => e.key === 'Enter' && submit();
  modal.body.append(input, copy);
  modal.footer.append(cancel, ok);
  input.focus();
  const result = await modal.result;
  if (!result) return;
  try {
    await api('/profiles', { method: 'POST', body: JSON.stringify(result) });
    showToast(`Perfil "${result.name}" criado e ativado.`);
  } catch (e) {
    fail(e);
  }
}

export async function openProfiles() {
  try {
    await loadProfiles();
  } catch (e) {
    return fail(e);
  }
  const modal = openModal('Perfis', 'Toque num perfil para trocar em todos os aparelhos.');
  const list = make('div', 'profile-list');
  for (const profile of data.profiles) {
    const row = make('div', 'profile-row' + (profile.id === data.active ? ' active' : ''));
    const pick = make('button', 'profile-pick');
    pick.type = 'button';
    const name = make('strong', '', profile.name);
    if (profile.id === data.active) name.prepend(icon('check'), ' ');
    pick.append(name, make('span', '', buttonsText(profile.buttons)));
    pick.onclick = async () => {
      modal.finish(null);
      if (profile.id === data.active) return;
      try {
        await api(`/profiles/${profile.id}/activate`, { method: 'POST' });
      } catch (e) {
        fail(e);
      }
    };
    row.append(pick);
    if (profile.id !== 'default') {
      const del = make('button', 'btn-ghost icon-only');
      del.type = 'button';
      del.setAttribute('aria-label', `Apagar o perfil ${profile.name}`);
      del.append(icon('trash-2'));
      del.onclick = async () => {
        if (!(await confirmDialog(`Apagar o perfil "${profile.name}"? Os botões dele ficam guardados num arquivo de backup.`, { okLabel: 'Apagar', danger: true }))) return;
        modal.finish(null);
        try {
          await api(`/profiles/${profile.id}`, { method: 'DELETE' });
        } catch (e) {
          fail(e);
        }
      };
      row.append(del);
    }
    list.append(row);
  }
  const add = make('button', 'btn-solid', '+ NOVO PERFIL');
  add.type = 'button';
  add.onclick = () => {
    modal.finish(null);
    askNewProfile();
  };
  const close = make('button', 'btn-ghost', 'FECHAR');
  close.type = 'button';
  close.onclick = () => modal.finish(null);
  modal.body.append(list);
  modal.footer.append(close, add);
}

export async function copyToProfile(preset) {
  const targets = otherProfiles();
  const modal = openModal('Copiar para outro perfil', `"${preset.name}" vai para a primeira página do perfil escolhido.`);
  const list = make('div', 'profile-list');
  for (const profile of targets) {
    const pick = make('button', 'profile-pick');
    pick.type = 'button';
    pick.append(make('strong', '', profile.name));
    pick.onclick = () => modal.finish(profile);
    list.append(pick);
  }
  const cancel = make('button', 'btn-ghost', 'CANCELAR');
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  modal.body.append(list);
  modal.footer.append(cancel);
  const target = await modal.result;
  if (!target) return;
  try {
    await api(`/presets/${preset.id}/copy`, { method: 'POST', body: JSON.stringify({ profileId: target.id }) });
    showToast(`"${preset.name}" copiado para ${target.name}.`);
  } catch (e) {
    fail(e);
  }
}

export function onProfileChanged() {
  state.currentFolderId = null;
  state.currentFsPath = null;
  return loadProfiles();
}

button.onclick = openProfiles;
loadProfiles().catch(() => {});
