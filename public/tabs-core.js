export const TABS = 'tabs';

export const isTab = (preset) => preset?.parentId === TABS;

export const tabsOf = (presets) => presets.filter(isTab);

export function folderPath(presets, folderId) {
  const byId = new Map(presets.map((p) => [p.id, p]));
  const path = [];
  for (let cur = byId.get(folderId); cur && !path.includes(cur); cur = byId.get(cur.parentId)) path.unshift(cur);
  return path;
}

export function tabIdOf(presets, folderId) {
  const root = folderPath(presets, folderId)[0];
  return isTab(root) ? root.id : null;
}

export const tabLabel = (tab) => (tab.icon ? `${tab.icon} ${tab.name}` : tab.name);
