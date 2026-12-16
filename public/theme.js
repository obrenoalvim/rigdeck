export const THEMES = [
  { id: 'padrao', label: 'Padrão' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'meia-noite', label: 'Meia-noite' },
  { id: 'crepusculo', label: 'Crepúsculo' },
  { id: 'brasa', label: 'Brasa' },
  { id: 'lagoa', label: 'Lagoa' },
  { id: 'obsidiana', label: 'Obsidiana' },
  { id: 'prisma', label: 'Prisma' },
];

import { api } from './api.js';

const KEY = 'rigdeck.theme';
const select = document.getElementById('theme-select');

export function useProfileTheme(id) {
  if (!THEMES.some((t) => t.id === id)) return;
  localStorage.setItem(KEY, id);
  applyTheme(id);
  if (select) select.value = id;
}

function applyTheme(id) {
  if (id === 'padrao') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}

const stored = localStorage.getItem(KEY);
const current = THEMES.some((t) => t.id === stored) ? stored : 'padrao';
applyTheme(current);

if (select) {
  for (const t of THEMES) select.add(new Option(t.label, t.id));
  select.value = current;
  select.addEventListener('change', () => {
    localStorage.setItem(KEY, select.value);
    applyTheme(select.value);
    api('/profiles/theme', { method: 'POST', body: JSON.stringify({ theme: select.value }) }).catch(() => {});
  });
}
