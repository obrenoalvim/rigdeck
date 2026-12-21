export function log(...args: unknown[]): void {
  console.log(new Date().toISOString(), '[INFO]', ...args);
}

export function logError(...args: unknown[]): void {
  console.error(new Date().toISOString(), '[ERROR]', ...args);
}

export function shouldLogResponse(method: string, statusCode: number, ms: number): boolean {
  if (statusCode >= 400 || ms >= 1000) return true;
  return method !== 'GET' && method !== 'HEAD';
}
