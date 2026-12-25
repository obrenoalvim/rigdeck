export interface EqRule {
  id: string;
  process: string;
  presetName: string;
  bands: number[];
}

export interface EqAutoState {
  activeRuleId: string | null;
  savedBands: number[] | null;
  activeBands: number[] | null;
}

function sameBands(a: number[], b: number[] | null): boolean {
  return b !== null && a.length === b.length && a.every((v, i) => v === b[i]);
}

export function normalizeProcessName(v: unknown): string {
  const name = typeof v === 'string' ? v.trim().toLowerCase().replace(/\.exe$/, '') : '';
  if (name.length < 1 || name.length > 60) throw new Error('processo obrigatorio (ate 60 caracteres)');
  return name;
}

export function decideEqAction(
  rules: EqRule[],
  running: Set<string>,
  state: EqAutoState,
  currentBands: number[]
): { apply: number[] | null; next: EqAutoState } {
  const target = rules.find((r) => running.has(r.process));
  if (target) {
    if (target.id === state.activeRuleId) {
      if (sameBands(target.bands, state.activeBands)) return { apply: null, next: state };
      return { apply: target.bands, next: { ...state, activeBands: target.bands } };
    }
    return {
      apply: target.bands,
      next: { activeRuleId: target.id, savedBands: state.savedBands ?? currentBands, activeBands: target.bands },
    };
  }
  if (state.activeRuleId) return { apply: state.savedBands, next: { activeRuleId: null, savedBands: null, activeBands: null } };
  return { apply: null, next: state };
}
