export function log(...args: unknown[]): void {
  console.log(new Date().toISOString(), '[INFO]', ...args);
}

export function logError(...args: unknown[]): void {
  console.error(new Date().toISOString(), '[ERROR]', ...args);
}

export function shouldLogResponse(method: string, statusCode: number, ms: number, url = ''): boolean {
  if (statusCode === 404 && (url.startsWith('/api/icon') || url.startsWith('/.well-known/'))) return false;
  if (statusCode >= 400 || ms >= 1000) return true;
  return method !== 'GET' && method !== 'HEAD';
}
