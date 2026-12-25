export const PRESENTATION_KEYS = ['LEFT', 'RIGHT', 'F5', 'ESC', 'B'] as const;

export type PresentationKey = (typeof PRESENTATION_KEYS)[number];

export function isPresentationKey(value: unknown): value is PresentationKey {
  return typeof value === 'string' && (PRESENTATION_KEYS as readonly string[]).includes(value);
}

export function presentationSendKey(key: PresentationKey): string {
  return key === 'B' ? 'b' : key;
}
