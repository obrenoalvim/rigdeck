import { THEMES, resolveTheme } from './theme-core.js';
import { t } from './i18n.js';
import { api } from './api.js';
import { applyAccent } from './accent.js';

const KEY = 'rigdeck.theme';
const select = document.getElementById('theme-select');
const light = matchMedia('(prefers-color-scheme: light)');
let current = 'padrao';

export function useProfileTheme(id) {
  if (!THEMES.some((t) => t.id === id)) return;
  localStorage.setItem(KEY, id);
  current = id;
  applyTheme();
  if (select) select.value = id;
}

function applyTheme() {
  const id = resolveTheme(current, light.matches);
  if (id === 'padrao') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  applyAccent();
}

const stored = localStorage.getItem(KEY);
current = THEMES.some((t) => t.id === stored) ? stored : 'padrao';
applyTheme();
light.addEventListener('change', () => {
  if (current === 'auto') applyTheme();
});

if (select) {
  for (const theme of THEMES) select.add(new Option(t(theme.label), theme.id));
  select.value = current;
  select.addEventListener('change', () => {
    current = select.value;
    localStorage.setItem(KEY, current);
    applyTheme();
    api('/profiles/theme', { method: 'POST', body: JSON.stringify({ theme: current }) }).catch(() => {});
  });
}
