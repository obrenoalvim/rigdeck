import { createPhotoStore, dimLevel, fitSize, DIM_KEY } from './background-core.js';

const DB_NAME = 'rigdeck-fotos';
const STORE = 'fotos';
const QUALITY = 0.82;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const photoStore = createPhotoStore({
  get: (key) => withStore('readonly', (s) => s.get(key)),
  put: (key, value) => withStore('readwrite', (s) => s.put(value, key)),
  delete: (key) => withStore('readwrite', (s) => s.delete(key)),
});

export async function encodePhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob vazio'))), 'image/jpeg', QUALITY);
    });
  } finally {
    bitmap.close();
  }
}

export const dimStored = () => dimLevel(localStorage.getItem(DIM_KEY));

export function setDimStored(value) {
  localStorage.setItem(DIM_KEY, String(dimLevel(value)));
}

export function clearDimStored() {
  localStorage.removeItem(DIM_KEY);
}
