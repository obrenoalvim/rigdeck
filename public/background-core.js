export const MAX_SIDE = 1920;
export const DIM_DEFAULT = 55;
export const DIM_MIN = 0;
export const DIM_MAX = 90;
export const DIM_KEY = 'rigdeck.background.dim';
const PHOTO_KEY = 'foto';

export function fitSize(width, height, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function dimLevel(value) {
  if (value === null || value === undefined || value === '') return DIM_DEFAULT;
  const n = Number(value);
  if (!Number.isFinite(n)) return DIM_DEFAULT;
  return Math.min(DIM_MAX, Math.max(DIM_MIN, Math.round(n)));
}

export const photoAllowed = (theme) => theme !== 'contraste';

export function createPhotoPicker({ encode, save, onEncodeError, onSaveError, onSaved }) {
  let latest = 0;
  return {
    cancel() {
      latest++;
    },
    async pick(file) {
      const mine = ++latest;
      let blob;
      try {
        blob = await encode(file);
      } catch (e) {
        if (mine === latest) onEncodeError(e);
        return;
      }
      if (mine !== latest) return;
      try {
        await save(blob);
      } catch (e) {
        onSaveError(e);
        return;
      }
      onSaved();
    },
  };
}

export function createPhotoStore(db) {
  return {
    load: async () => (await db.get(PHOTO_KEY)) ?? null,
    save: (blob) => db.put(PHOTO_KEY, blob),
    remove: () => db.delete(PHOTO_KEY),
  };
}
