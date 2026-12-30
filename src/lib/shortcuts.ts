export interface Shortcut {
  id: string;
  label: string;
  keys: string;
}

export type ShortcutDecision = { ok: true; keys: string } | { ok: false; status: 400 | 409; error: string };

const BROWSER: Shortcut[] = [
  { id: 'nova-aba', label: 'Nova aba', keys: '^t' },
  { id: 'fechar-aba', label: 'Fechar aba', keys: '^w' },
  { id: 'reabrir-aba', label: 'Reabrir aba', keys: '^+t' },
  { id: 'proxima-aba', label: 'Próxima aba', keys: '^{TAB}' },
  { id: 'aba-anterior', label: 'Aba anterior', keys: '^+{TAB}' },
  { id: 'recarregar', label: 'Recarregar', keys: '^r' },
  { id: 'buscar-pagina', label: 'Buscar na página', keys: '^f' },
];

const VSCODE: Shortcut[] = [
  { id: 'abrir-arquivo', label: 'Abrir arquivo', keys: '^p' },
  { id: 'paleta-comandos', label: 'Paleta de comandos', keys: '^+p' },
  { id: 'terminal', label: 'Terminal', keys: '^j' },
  { id: 'salvar', label: 'Salvar', keys: '^s' },
  { id: 'buscar-tudo', label: 'Buscar em tudo', keys: '^+f' },
];

const EXPLORER: Shortcut[] = [
  { id: 'nova-pasta', label: 'Nova pasta', keys: '^+n' },
  { id: 'renomear', label: 'Renomear', keys: 'F2' },
  { id: 'voltar', label: 'Voltar', keys: '%{LEFT}' },
  { id: 'subir-pasta', label: 'Subir uma pasta', keys: '%{UP}' },
];

const GENERAL: Shortcut[] = [
  { id: 'copiar', label: 'Copiar', keys: '^c' },
  { id: 'colar', label: 'Colar', keys: '^v' },
  { id: 'desfazer', label: 'Desfazer', keys: '^z' },
  { id: 'refazer', label: 'Refazer', keys: '^y' },
  { id: 'salvar', label: 'Salvar', keys: '^s' },
  { id: 'selecionar-tudo', label: 'Selecionar tudo', keys: '^a' },
];

const GROUPS = new Map<string, Shortcut[]>([
  ['chrome', BROWSER],
  ['msedge', BROWSER],
  ['brave', BROWSER],
  ['firefox', BROWSER],
  ['code', VSCODE],
  ['explorer', EXPLORER],
]);

export function normalizeProcess(name: string): string {
  return name.trim().toLowerCase().replace(/\.exe$/, '');
}

export function shortcutsOf(processName: string): Shortcut[] {
  return GROUPS.get(normalizeProcess(processName)) ?? GENERAL;
}

export function shortcutView(processName: string | null) {
  return {
    processName: processName ? normalizeProcess(processName) : null,
    items: shortcutsOf(processName ?? '').map(({ id, label }) => ({ id, label })),
  };
}

export function decideShortcut(body: unknown, focused: string | null): ShortcutDecision {
  const { processName, id } = (body ?? {}) as { processName?: unknown; id?: unknown };
  if (typeof processName !== 'string' || typeof id !== 'string' || processName.length > 200) {
    return { ok: false, status: 400, error: 'atalho inválido' };
  }
  const item = shortcutsOf(processName).find((shortcut) => shortcut.id === id);
  if (!item) return { ok: false, status: 400, error: 'atalho desconhecido para este programa' };
  if (focused === null || normalizeProcess(focused) !== normalizeProcess(processName)) {
    return { ok: false, status: 409, error: 'o programa em foco mudou, nenhuma tecla foi enviada' };
  }
  return { ok: true, keys: item.keys };
}
