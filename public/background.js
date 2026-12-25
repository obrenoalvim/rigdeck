import { photoStore, dimStored } from './background-store.js';

const layer = document.getElementById('deck-photo');
let shownUrl = null;

let latest = 0;

async function paintPhoto() {
  const mine = ++latest;
  const blob = await photoStore.load().catch(() => null);
  if (mine !== latest) return;
  if (shownUrl) URL.revokeObjectURL(shownUrl);
  shownUrl = blob ? URL.createObjectURL(blob) : null;
  layer.hidden = !blob;
  if (!blob) return;
  layer.style.setProperty('--photo', `url("${shownUrl}")`);
  layer.style.setProperty('--photo-dim', String(dimStored() / 100));
}

window.addEventListener('pageshow', paintPhoto);
