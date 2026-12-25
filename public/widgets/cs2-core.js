import { t } from '../i18n.js';

export const FUSE_S = 40;
export const KIT_S = 5;
export const BARE_S = 10;

export const TIERS = { free: 'go', kit: 'kit', late: 'late', defusing: 'go', lost: 'late' };
const labelOf = (verdict) => ({
  free: t('Dá sem kit'),
  kit: t('Só com kit'),
  late: t('Sem tempo'),
  defusing: t('Defusando'),
  lost: t('Não dá tempo'),
})[verdict];

export function readBombStatus(bomb, now) {
  const left = Math.max(0, (bomb.blowAt - now) / 1000);
  const margin = bomb.defuseAt === null ? 0 : (bomb.blowAt - bomb.defuseAt) / 1000;
  let verdict;
  if (bomb.defuseAt !== null) verdict = margin > 0 ? 'defusing' : 'lost';
  else verdict = left > BARE_S ? 'free' : left > KIT_S ? 'kit' : 'late';

  const noKit = bomb.counter === true && bomb.kit === false;
  const texts = {
    free: [t('comece em até {s}s', { s: Math.floor(left - BARE_S) }), t('Dá para defusar, até sem kit. Comece em até {s}s.', { s: Math.floor(left - BARE_S) })],
    kit: noKit
      ? [t('você está sem kit'), t('Agora só com kit, e você está sem.')]
      : [t('comece em até {s}s', { s: Math.floor(left - KIT_S) }), t('Agora só com kit. Comece em até {s}s.', { s: Math.floor(left - KIT_S) })],
    late: [t('explode em {s}s', { s: Math.ceil(left) }), t('Sem tempo: a bomba explode em {s}s e até com kit leva {kit}s.', { s: Math.ceil(left), kit: KIT_S })],
    defusing: [t('termina {s}s antes', { s: Math.floor(margin) }), t('Defusando: termina {s}s antes da explosão.', { s: Math.floor(margin) })],
    lost: [t('termina {s}s tarde', { s: Math.ceil(-margin) }), t('O defuse terminaria {s}s depois da explosão.', { s: Math.ceil(-margin) })],
  };
  const [detail, headline] = texts[verdict];
  return { left, verdict, tier: TIERS[verdict], label: labelOf(verdict), detail, headline };
}

export function signedSlack(seconds) {
  return seconds >= 0 ? `+${Math.floor(seconds)}s` : `−${Math.ceil(-seconds)}s`;
}
