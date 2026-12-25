import { dateLocale, t } from '../i18n.js';

export const SERVERS_MS = 30_000;
export const PANEL_MS = 5_000;

export function serversFace(servers) {
  if (!servers.length) return { value: '0', sub: t('Nenhum servidor aberto') };
  return { value: String(servers.length), sub: servers.map((server) => server.port).join(', ') };
}

export function scopeText(network) {
  return network ? t('aberto na rede') : t('só no PC');
}

export function canOpenHere(server, deckIsLocal) {
  return server.network || deckIsLocal;
}

export function openHereUrl(hostname, port) {
  return `http://${hostname}:${port}`;
}

export function readingText(at, failed) {
  const hora = new Date(at).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
  return failed ? t('Não consegui ler agora. Mostrando a leitura de {hora}', { hora }) : t('Lido às {hora}', { hora });
}
