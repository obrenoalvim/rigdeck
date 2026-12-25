export type MessageVars = Record<string, string | number | MessageBody>;

export interface MessageBody {
  error: string;
  errorKey?: string;
  errorVars?: MessageVars;
}

export function fill(text: string, vars: MessageVars = {}): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    if (!Object.hasOwn(vars, name)) return placeholder;
    const value = vars[name];
    return typeof value === 'object' ? value.error : String(value);
  });
}

export function bodyOf(key: string, vars: MessageVars = {}): MessageBody {
  return { error: fill(key, vars), errorKey: key, errorVars: vars };
}

export class KeyedError extends Error {
  constructor(
    readonly key: string,
    readonly vars: MessageVars = {}
  ) {
    super(fill(key, vars));
  }
}

export function errorBody(error: unknown): MessageBody {
  return error instanceof KeyedError ? bodyOf(error.key, error.vars) : { error: (error as Error).message };
}

export function toBody(error: string | MessageBody): MessageBody {
  return typeof error === 'string' ? { error } : error;
}
