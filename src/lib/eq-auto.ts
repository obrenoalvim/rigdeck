export interface EqRule {
  id: string;
  process: string;
  presetName: string;
  bands: number[];
}

export interface EqAutoState {
  activeRuleId: string | null;
  savedBands: number[] | null;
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
    if (target.id === state.activeRuleId) return { apply: null, next: state };
    return { apply: target.bands, next: { activeRuleId: target.id, savedBands: state.savedBands ?? currentBands } };
  }
  if (state.activeRuleId) return { apply: state.savedBands, next: { activeRuleId: null, savedBands: null } };
  return { apply: null, next: state };
}
