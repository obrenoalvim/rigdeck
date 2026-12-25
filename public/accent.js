import { accentVars, fitAccent, isHexColor, textOn } from './accent-core.js';

const KEY = 'rigdeck.accent';
const APPLIED_KEY = 'rigdeck.accent.applied';
const CHOSEN = ['--accent', '--accent-soft', '--accent-strong', '--accent-dark'];
const DARK_SURFACE = '#23272d';

let chosen = localStorage.getItem(KEY);
if (!isHexColor(chosen)) chosen = null;

function remember(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    localStorage.removeItem(key);
  }
}

export const storedAccent = () => chosen;

export function setStoredAccent(hex) {
  chosen = isHexColor(hex) ? hex : null;
  if (chosen) remember(KEY, chosen);
  else localStorage.removeItem(KEY);
  applyAccent();
}

export function shownAccent() {
  return storedAccent() ?? getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
}

export function applyAccent() {
  const root = document.documentElement;
  for (const name of [...CHOSEN, '--accent-ink']) root.style.removeProperty(name);
  const style = getComputedStyle(root);
  const vars = {};
  if (chosen) {
    const panel = style.getPropertyValue('--panel').trim();
    const soft = style.getPropertyValue('--accent-soft').trim();
    Object.assign(vars, accentVars(chosen, root.dataset.theme, panel, soft));
    vars['--accent-dark'] = fitAccent(chosen, DARK_SURFACE);
  }
  vars['--accent-ink'] = textOn(vars['--accent'] ?? style.getPropertyValue('--accent').trim());
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  remember(APPLIED_KEY, JSON.stringify({ theme: root.dataset.theme || 'padrao', vars }));
}
