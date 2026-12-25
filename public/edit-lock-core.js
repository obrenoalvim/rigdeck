export const EDIT_LOCK_KEY = 'rigdeck-edit-lock';

export const LOCKED_ACTIONS = ['move', 'resize', 'edit-menu', 'add-tab', 'add-button', 'profile-write'];

export function readEditLock(storage) {
  try {
    return storage.getItem(EDIT_LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeEditLock(storage, on) {
  if (on) storage.setItem(EDIT_LOCK_KEY, '1');
  else storage.removeItem(EDIT_LOCK_KEY);
}

export function blockedByLock(locked, action) {
  return locked && LOCKED_ACTIONS.includes(action);
}
