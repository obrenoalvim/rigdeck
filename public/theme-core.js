export const THEMES = [
  { id: 'padrao', label: 'Padrão' },
  { id: 'auto', label: 'Automático (claro ou escuro)' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'meia-noite', label: 'Meia-noite' },
  { id: 'crepusculo', label: 'Crepúsculo' },
  { id: 'brasa', label: 'Brasa' },
  { id: 'lagoa', label: 'Lagoa' },
  { id: 'obsidiana', label: 'Obsidiana' },
  { id: 'prisma', label: 'Prisma' },
  { id: 'floresta', label: 'Floresta' },
  { id: 'cafe', label: 'Café' },
  { id: 'neon', label: 'Neon' },
  { id: 'cereja', label: 'Cereja' },
  { id: 'papel', label: 'Papel' },
  { id: 'lavanda', label: 'Lavanda' },
  { id: 'menta', label: 'Menta' },
  { id: 'contraste', label: 'Alto contraste' },
];

export function resolveTheme(id, prefersLight) {
  if (id === 'auto') return prefersLight ? 'papel' : 'padrao';
  return THEMES.some((t) => t.id === id) ? id : 'padrao';
}
