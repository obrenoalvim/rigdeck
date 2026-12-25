import type { Preset, PresetStep, StepResult } from '../types.js';

export function stepsChanged(before: Partial<Preset> | undefined, after: Partial<Preset>): boolean {
  return JSON.stringify([before?.steps ?? null, before?.altSteps ?? null]) !== JSON.stringify([after.steps ?? null, after.altSteps ?? null]);
}

export interface AltRun {
  steps: PresetStep[] | undefined;
  settle(results: StepResult[]): boolean;
}

export class AltSides {
  private readonly on = new Set<string>();
  private readonly versions = new Map<string, number>();

  ids(profile: string): string[] {
    const prefix = `${profile}/`;
    return [...this.on].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
  }

  start(profile: string, preset: Preset, double = false): AltRun {
    if (double) return { steps: preset.doubleSteps, settle: () => false };
    const key = `${profile}/${preset.id}`;
    const alt = this.on.has(key) && !!preset.altSteps?.length;
    const stamp = this.stamp(profile, key);
    return {
      steps: alt ? preset.altSteps! : preset.steps,
      settle: (results) => {
        if (!preset.altSteps?.length || results.some((r) => !r.ok)) return false;
        if (this.stamp(profile, key) !== stamp || this.on.has(key) === !alt) return false;
        if (alt) this.on.delete(key);
        else this.on.add(key);
        return true;
      },
    };
  }

  forget(profile: string, id: string): boolean {
    const key = `${profile}/${id}`;
    this.bump(key);
    return this.on.delete(key);
  }

  clear(profile?: string): void {
    this.bump(profile ?? '');
    for (const key of this.on) if (profile === undefined || key.startsWith(`${profile}/`)) this.on.delete(key);
  }

  private bump(scope: string): void {
    this.versions.set(scope, (this.versions.get(scope) ?? 0) + 1);
  }

  private stamp(profile: string, key: string): string {
    return ['', profile, key].map((scope) => this.versions.get(scope) ?? 0).join('.');
  }
}
