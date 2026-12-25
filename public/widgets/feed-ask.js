import { t } from '../i18n.js';
import { askSite } from './uptime-ask.js';

export const askFeed = (current = {}) =>
  askSite(current, {
    title: t('Notícias RSS'),
    hint: t('Digite o endereço do feed RSS ou Atom.'),
    placeholder: 'https://exemplo.com/feed.xml',
    address: t('Endereço do feed'),
    name: t('Nome curto do feed'),
  });
