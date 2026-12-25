import { registerWidget } from './registry.js';
import { api } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { makeIcon } from '../picker.js';
import { blockedByLock, readEditLock } from '../edit-lock-core.js';
import { renderGrid } from '../grid.js';
import { state } from '../state.js';
import { parseRecent, pushRecent, recentPrograms, searchPrograms } from './open-program-core.js';

const RECENT_KEY = 'rigdeck-open-program-recent';
const LAUNCH_FEEDBACK_MS = 1500;
const SLOW_MS = 8000;
const pending = new Set();
const creating = new Set();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function readRecent() {
  return parseRecent(localStorage.getItem(RECENT_KEY) ?? '[]');
}

function writeRecent(targets) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(targets));
  } catch {}
}

function paintOpenProgram(face) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value', '🚀'), el('span', 'widget-sub', t('Abrir programa')));
}

async function openProgram(program) {
  if (pending.has(program.target)) return;
  pending.add(program.target);
  setTimeout(() => pending.delete(program.target), LAUNCH_FEEDBACK_MS);
  try {
    await api('/widgets/open-program/launch', { method: 'POST', body: JSON.stringify({ target: program.target }) });
    writeRecent(pushRecent(readRecent(), program.target));
    showToast(t('Abrindo {nome}...', { nome: program.name }));
  } catch (e) {
    showToast(t('Erro abrindo {nome}: {erro}', { nome: program.name, erro: e.message }), false);
  }
}

async function addDeckButton(program) {
  if (creating.has(program.target)) return;
  creating.add(program.target);
  try {
    const preset = await api('/presets', {
      method: 'POST',
      body: JSON.stringify({
        name: program.name,
        kind: 'launcher',
        steps: [{ type: 'launch', target: program.target, processName: program.processName || '', monitor: 0, fullscreen: false }],
        parentId: state.currentFolderId,
      }),
    });
    if (!state.presets.some((p) => p.id === preset.id)) state.presets.push(preset);
    renderGrid();
    showToast(t('Botão "{nome}" criado.', { nome: program.name }));
  } catch (e) {
    showToast(t('Erro criando botão: {erro}', { erro: e.message }), false);
  } finally {
    setTimeout(() => creating.delete(program.target), LAUNCH_FEEDBACK_MS);
  }
}

function openOpenProgramPanel(host) {
  const search = el('input', 'picker-search');
  search.type = 'search';
  search.autocomplete = 'off';
  search.placeholder = t('Buscar programa');
  search.setAttribute('aria-label', t('Buscar programa'));
  const status = el('div', 'picker-empty');
  const list = el('div', 'picker-list openprog-list');
  const refreshBtn = el('button', 'btn-ghost small', t('ATUALIZAR'));
  refreshBtn.type = 'button';
  host.append(search, status, list, refreshBtn);

  const canAdd = !blockedByLock(readEditLock(localStorage), 'add-button');
  let programs = [];

  const showStatus = (text, retry = false) => {
    status.replaceChildren();
    status.hidden = !text;
    if (!text) return;
    status.append(el('span', null, text));
    if (retry) {
      const again = el('button', 'btn-ghost small', t('TENTAR DE NOVO'));
      again.type = 'button';
      again.onclick = () => load(false);
      status.append(again);
    }
  };

  const iconOf = (program) => makeIcon(program.name, program.target);

  const rowFor = (program) => {
    const row = el('div', 'picker-row');
    row.tabIndex = 0;
    row.dataset.target = program.target;
    row.setAttribute('role', 'button');
    const tag = program.source === 'App' ? t(program.category === 'game' ? 'JOGO' : 'APP') : program.source.toUpperCase();
    row.append(iconOf(program), el('span', 'picker-name', program.name), el('span', 'picker-tag', tag));
    if (canAdd) {
      const add = el('button', 'btn-ghost small openprog-add', '+');
      add.type = 'button';
      add.title = t('Criar botão no deck');
      add.setAttribute('aria-label', t('Criar botão no deck'));
      add.onclick = (e) => {
        e.stopPropagation();
        addDeckButton(program);
      };
      row.append(add);
    }
    row.onclick = () => openProgram(program).then(paint);
    row.onkeydown = (e) => {
      if (e.target !== row) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        row.click();
      }
    };
    return row;
  };

  const paint = () => {
    const q = search.value.trim();
    const shown = searchPrograms(programs, q);
    const recents = q ? [] : recentPrograms(programs, readRecent());
    const top = list.scrollTop;
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.target : null;
    list.replaceChildren();
    if (recents.length) list.append(el('h4', null, t('Recentes')), ...recents.map(rowFor), el('h4', null, t('Todos')));
    if (!shown.length && programs.length) list.append(el('div', 'picker-empty', t('Nada encontrado.')));
    else list.append(...shown.map(rowFor));
    list.scrollTop = top;
    if (focused) [...list.querySelectorAll('.picker-row')].reverse().find((row) => row.dataset.target === focused)?.focus({ preventScroll: true });
  };

  async function load(refresh) {
    showStatus(t('Carregando programas...'));
    const slow = setTimeout(() => showStatus(t('A lista está demorando.'), true), SLOW_MS);
    refreshBtn.disabled = true;
    try {
      programs = refresh ? await api('/programs/refresh', { method: 'POST' }) : await api('/programs');
      showStatus(programs.length ? '' : t('Nenhum programa encontrado.'));
      paint();
    } catch (e) {
      showStatus(t('Não consegui carregar a lista: {erro}', { erro: e.message }), true);
    } finally {
      clearTimeout(slow);
      refreshBtn.disabled = false;
    }
  }

  search.oninput = () => {
    list.scrollTop = 0;
    paint();
  };
  refreshBtn.onclick = () => load(true);
  load(false);
}

registerWidget({
  type: 'open-program',
  label: 'Abrir programa',
  icon: '🚀',
  category: 'Sistema',
  description: 'Abre qualquer programa ou jogo instalado, sem criar botão',
  renderTile: paintOpenProgram,
  openPanel: openOpenProgramPanel,
});
