import { icon } from './icon.js';
import { t } from './i18n.js';
import { openModal } from './picker.js';
import { openTab, revealTile } from './grid.js';
import { state } from './state.js';
import { searchButtons } from './search-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const KIND_ICON = { folder: 'folder', 'fs-folder': 'hard-drive', widget: 'layers' };

function rowIcon(preset) {
  if (preset.iconImage) {
    const img = el('img', 'icon');
    img.alt = '';
    img.src = preset.iconImage;
    return img;
  }
  if (preset.icon) return el('span', 'search-row-emoji', preset.icon);
  return icon(KIND_ICON[preset.kind] ?? 'rocket');
}

async function goTo({ preset }) {
  if (preset.kind === 'folder' || preset.kind === 'fs-folder') {
    openTab(preset.id, preset.kind === 'fs-folder' ? preset.path : null);
    return;
  }
  await revealTile(preset.parentId ?? null, preset.id);
}

function openSearch() {
  const modal = openModal(t('Buscar botão'), t('Toque num resultado para ir até ele.'));
  const input = el('input', 'picker-search');
  input.placeholder = t('Nome do botão');
  input.setAttribute('aria-label', t('Buscar botão'));
  const list = el('div', 'search-list');
  let hits = [];
  const paint = () => {
    const q = input.value.trim();
    hits = searchButtons(state.presets, q);
    const rows = hits.map((hit) => {
      const row = el('button', 'picker-row search-row');
      row.type = 'button';
      const text = el('span', 'search-row-text');
      text.append(el('span', 'search-row-name', hit.preset.name), el('span', 'search-row-path', hit.path.join(' › ')));
      row.append(rowIcon(hit.preset), text);
      row.onclick = () => modal.finish(hit);
      return row;
    });
    if (q && !hits.length) rows.push(el('p', 'search-empty', t('Nenhum botão com esse nome.')));
    list.replaceChildren(...rows);
  };
  input.oninput = paint;
  input.onkeydown = (e) => {
    if (e.key !== 'Enter' || !hits.length) return;
    e.preventDefault();
    modal.finish(hits[0]);
  };
  modal.body.append(input, list);
  const cancel = el('button', 'btn-ghost', t('CANCELAR'));
  cancel.type = 'button';
  cancel.onclick = () => modal.finish(null);
  modal.footer.append(cancel);
  input.focus();
  modal.result.then((hit) => hit && goTo(hit));
}

document.getElementById('open-search').addEventListener('click', openSearch);

document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t.isContentEditable || t.closest?.('input, textarea, select')) return;
  if (document.querySelector('.picker-overlay, .open')) return;
  e.preventDefault();
  openSearch();
});
