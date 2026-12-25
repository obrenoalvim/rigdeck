import { state } from './state.js';

document.getElementById('toggle-edit').onclick = () => {
  const here = state.presets.find((p) => p.id === state.currentFolderId);
  location.href = here?.kind === 'folder' ? `/config/?folder=${here.id}` : '/config/';
};
