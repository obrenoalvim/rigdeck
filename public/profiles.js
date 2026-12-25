import { api } from './api.js';
import { t } from './i18n.js';
import { state } from './state.js';
import { showToast } from './toast.js';
import { openModal } from './picker.js';
import { confirmDialog } from './confirm.js';
import { icon } from './icon.js';
import { useProfileTheme } from './theme.js';
import { blockedByLock, readEditLock } from './edit-lock-core.js';

const button = document.getElementById('profile-btn');
const label = document.getElementById('profile-name');
let data = { active: 'default', profiles: [] };

const make = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const buttonsText = (n) => (n === 1 ? t('1 botão') : t('{total} botões', { total: n }));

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
  showToast(t('Erro no perfil: {erro}', { erro: e.message }), false);
}

function profileDialog({ title, hint, okLabel, name = '', copy = false }) {
  const modal = openModal(title, hint);
  const input = make('input', 'picker-search');
  input.placeholder = t('Nome do perfil');
  input.maxLength = 40;
  input.value = name;
  input.setAttribute('aria-label', t('Nome do perfil'));
  const box = copy ? Object.assign(document.createElement('input'), { type: 'checkbox' }) : null;
  const cancel = make('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  const ok = make('button', 'btn-solid', okLabel);
  ok.type = 'button';
  const submit = () => input.value.trim() && modal.finish({ name: input.value.trim(), copyCurrent: box?.checked === true });
  ok.onclick = submit;
  input.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    submit();
  };
  if (box) {
    const copyLabel = make('label', 'profile-copy');
    copyLabel.append(box, ' ' + t('Começar com uma cópia dos botões atuais'));
    modal.body.append(input, copyLabel);
  } else {
    modal.body.append(input);
  }
  modal.footer.append(cancel, ok);
  input.focus();
  input.select();
  return modal.result;
}

async function askNewProfile() {
  const result = await profileDialog({ title: t('Novo perfil'), hint: t('Um conjunto separado de botões, por exemplo Trabalho, Jogos ou Stream.'), okLabel: t('CRIAR'), copy: true });
  if (!result) return;
  try {
    await api('/profiles', { method: 'POST', body: JSON.stringify(result) });
    showToast(t('Perfil "{nome}" criado e ativado.', { nome: result.name }));
  } catch (e) {
    fail(e);
  }
}

async function renameProfile(profile) {
  const result = await profileDialog({ title: t('Renomear perfil'), hint: t('Novo nome para "{nome}".', { nome: profile.name }), okLabel: t('SALVAR'), name: profile.name });
  if (!result) return;
  try {
    await api(`/profiles/${profile.id}`, { method: 'PUT', body: JSON.stringify({ name: result.name }) });
    showToast(t('Perfil renomeado para "{nome}".', { nome: result.name }));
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
  const modal = openModal(t('Perfis'), t('Toque num perfil para trocar em todos os aparelhos.'));
  const writeLocked = blockedByLock(readEditLock(localStorage), 'profile-write');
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
    const rename = make('button', 'btn-ghost icon-only');
    rename.type = 'button';
    rename.setAttribute('aria-label', t('Renomear o perfil {nome}', { nome: profile.name }));
    rename.append(icon('pencil'));
    rename.onclick = () => {
      modal.finish(null);
      renameProfile(profile);
    };
    if (!writeLocked) row.append(rename);
    if (profile.id !== 'default' && !writeLocked) {
      const del = make('button', 'btn-ghost icon-only');
      del.type = 'button';
      del.setAttribute('aria-label', t('Apagar o perfil {nome}', { nome: profile.name }));
      del.append(icon('trash-2'));
      del.onclick = async () => {
        if (!(await confirmDialog(t('Apagar o perfil "{nome}"? Os botões dele ficam guardados num arquivo de backup.', { nome: profile.name }), { okLabel: t('Apagar'), danger: true }))) return;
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
  const add = make('button', 'btn-solid', t('+ NOVO PERFIL'));
  add.type = 'button';
  add.onclick = () => {
    modal.finish(null);
    askNewProfile();
  };
  const close = make('button', 'btn-ghost', t('FECHAR'));
  close.type = 'button';
  close.onclick = () => modal.finish(null);
  modal.body.append(list);
  modal.footer.append(close, ...(writeLocked ? [] : [add]));
}

export async function copyToProfile(preset) {
  const targets = otherProfiles();
  const modal = openModal(t('Copiar para outro perfil'), t('"{nome}" vai para a primeira página do perfil escolhido.', { nome: preset.name }));
  const list = make('div', 'profile-list');
  for (const profile of targets) {
    const pick = make('button', 'profile-pick');
    pick.type = 'button';
    pick.append(make('strong', '', profile.name));
    pick.onclick = () => modal.finish(profile);
    list.append(pick);
  }
  const cancel = make('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  modal.body.append(list);
  modal.footer.append(cancel);
  const target = await modal.result;
  if (!target) return;
  try {
    await api(`/presets/${preset.id}/copy`, { method: 'POST', body: JSON.stringify({ profileId: target.id }) });
    showToast(t('"{nome}" copiado para {perfil}.', { nome: preset.name, perfil: target.name }));
  } catch (e) {
    fail(e);
  }
}

export async function onProfileChanged() {
  const before = data.active;
  const loaded = await loadProfiles();
  if (loaded.active !== before) {
    state.currentFolderId = null;
    state.currentFsPath = null;
  }
  return loaded;
}

button.onclick = openProfiles;
loadProfiles().catch(() => {});
