let dictionary = {};

export function langFrom(stored, primary) {
  if (stored === 'pt' || stored === 'en') return stored;
  return /^pt/i.test(primary ?? '') ? 'pt' : 'en';
}

export function lang() {
  let stored = null;
  try {
    stored = localStorage.getItem('rigdeck.lang');
  } catch {}
  return langFrom(stored, globalThis.navigator?.language);
}

export function dateLocale() {
  return lang() === 'en' ? 'en-US' : 'pt-BR';
}

export function setDictionary(next) {
  dictionary = next;
}

export function t(text, vars = {}) {
  const shown = Object.hasOwn(dictionary, text) ? dictionary[text] : text;
  return shown.replace(/\{(\w+)\}/g, (placeholder, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : placeholder));
}

export async function loadDictionary() {
  if (lang() !== 'en') return;
  setDictionary((await import('./i18n-en.js')).default);
}

export function applyStatic() {
  if (lang() !== 'en') return;
  document.documentElement.lang = 'en';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-t-attr]')) {
    for (const name of el.dataset.tAttr.split(',').map((item) => item.trim())) {
      el.setAttribute(name, t(el.getAttribute(name)));
    }
  }
}

if (typeof document !== 'undefined') {
  try {
    await loadDictionary();
    applyStatic();
  } catch (error) {
    document.documentElement.lang = 'pt-br';
    console.error(error);
  } finally {
    document.documentElement.style.visibility = '';
  }
}
