import { registerWidget } from './registry.js';
import { api } from '../api.js';
import { t } from '../i18n.js';
import { BARE_S, FUSE_S, KIT_S, readBombStatus, signedSlack } from './cs2-core.js';

const PANEL_MS = 250;

let latest = null;
let offset = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function faceParts(face) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  return { value: face.children[0], sub: face.children[1] };
}

function bombStatus() {
  return latest?.connected && latest.bomb ? readBombStatus(latest.bomb, Date.now() + offset) : null;
}

function idleText() {
  if (latest && !latest.installed) return t('CS2 não encontrado na Steam');
  return latest?.connected ? t('Esperando a partida') : t('Abra o CS2');
}

function paintTile(face) {
  const { value, sub } = faceParts(face);
  const bomb = bombStatus();
  face.dataset.cs2 = bomb?.tier ?? '';
  if (bomb) {
    setText(value, `💣 ${Math.ceil(bomb.left)}`);
    setText(sub, `${bomb.label} · ${bomb.detail}`);
  } else if (latest?.connected && latest.map) {
    setText(value, `${latest.scoreCT ?? 0} × ${latest.scoreT ?? 0}`);
    setText(sub, latest.health === null ? latest.map : `$${latest.money ?? 0} · ❤ ${latest.health}`);
  } else {
    setText(value, '💣');
    setText(sub, idleText());
  }
}

function openCs2Panel(host) {
  const live = el('div', 'cs2-live');
  const big = el('div', 'widget-big');
  const meter = el('div', 'cs2-meter');
  const fill = el('span');
  meter.append(fill);
  const headline = el('div', 'cs2-headline');
  const options = el('div', 'cs2-options');
  const slack = [[t('Com kit'), KIT_S], [t('Sem kit'), BARE_S]].map(([label, needed]) => {
    const row = el('div', 'cs2-option');
    const value = el('strong');
    row.append(el('span', '', t('{opcao} ({segundos}s)', { opcao: label, segundos: needed })), value);
    options.append(row);
    return { needed, value };
  });
  const match = el('div', 'widget-sub');
  const grid = el('div', 'cs2-grid');
  const cellValues = [t('Vida'), t('Colete'), t('Dinheiro'), t('Abates')].map((label) => {
    const cell = el('div', 'cs2-cell');
    const value = el('span', 'cs2-cell-value');
    cell.append(el('span', 'cs2-cell-label', label), value);
    grid.append(cell);
    return value;
  });
  live.append(big, meter, headline, options, match, grid);
  host.append(live);

  const show = () => {
    if (!latest) return;
    const bomb = bombStatus();
    const st = latest.connected ? latest : {};
    live.dataset.cs2 = bomb?.tier ?? '';
    meter.hidden = !bomb;
    options.hidden = !bomb || latest.bomb.defuseAt !== null;
    if (bomb) {
      setText(big, `${Math.ceil(bomb.left)} s`);
      fill.style.width = `${Math.min(100, (bomb.left / FUSE_S) * 100)}%`;
      setText(headline, bomb.headline);
      for (const { needed, value } of slack) {
        setText(value, signedSlack(bomb.left - needed));
        value.classList.toggle('late', bomb.left < needed);
      }
    } else {
      setText(big, st.map ? `${st.scoreCT ?? 0} × ${st.scoreT ?? 0}` : '💣');
      setText(headline, st.map ? t('Sem bomba plantada') : idleText());
    }
    setText(match, st.map ? t('{mapa} · round {rodada} · CT {ct} x {tr} T', { mapa: st.map, rodada: st.round ?? 0, ct: st.scoreCT ?? 0, tr: st.scoreT ?? 0 }) : '');
    const stats = [st.health ?? '-', st.armor ?? '-', st.money != null ? `$${st.money}` : '-', st.roundKills ?? '-'];
    cellValues.forEach((node, i) => setText(node, String(stats[i])));
  };

  show();
  const timer = setInterval(() => {
    if (!document.hidden) show();
  }, PANEL_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'cs2',
  label: 'CS2',
  icon: '💣',
  category: 'Jogos',
  description: 'Bomba, defuse, vida e dinheiro ao vivo',
  poll: {
    ms: 500,
    fetch: async () => {
      const data = await api('/widgets/cs2');
      offset = data.now - Date.now();
      latest = data;
      return data;
    },
  },
  renderTile: paintTile,
  tick: paintTile,
  openPanel: openCs2Panel,
});
