import { state } from './state.js';
import { showToast } from './toast.js';

const modal = document.getElementById('screens');
const listEl = document.getElementById('screens-list');

function buildCard(monitor, index) {
  const card = document.createElement('figure');
  card.className = 'screen-card';

  const img = document.createElement('img');
  img.alt = `Tela do monitor ${index + 1}`;
  img.onload = () => card.classList.remove('loading');
  img.onerror = () => {
    card.classList.remove('loading');
    showToast(`Erro capturando o monitor ${index + 1}`, false);
  };

  const caption = document.createElement('figcaption');
  caption.textContent = `MONITOR ${index + 1}${monitor.primary ? ' · PRINCIPAL' : ''} · ${monitor.width}×${monitor.height}`;

  card.append(img, caption);
  return card;
}

function captureAll() {
  listEl.querySelectorAll('.screen-card').forEach((card, index) => {
    card.classList.add('loading');
    card.querySelector('img').src = `/api/screens/${index}?t=${Date.now()}`;
  });
}

function releaseImages() {
  listEl.querySelectorAll('img').forEach((img) => img.removeAttribute('src'));
}

function openScreens() {
  listEl.replaceChildren(...state.monitors.map(buildCard));
  modal.classList.add('open');
  captureAll();
}

function closeScreens() {
  modal.classList.remove('open');
  releaseImages();
}

document.getElementById('open-screens').onclick = openScreens;
document.getElementById('screens-refresh').onclick = captureAll;
document.getElementById('screens-close').onclick = closeScreens;
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeScreens();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modal.classList.contains('open')) closeScreens();
});
