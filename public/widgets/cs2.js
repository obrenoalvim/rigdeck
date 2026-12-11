import { registerWidget } from './registry.js';
import { api } from '../api.js';
import { showToast } from '../toast.js';

const BOMB_MS = 40000;
const DEFUSE_KIT_MS = 10000;
const RUN_MS = 5000;
const PANEL_MS = 250;
const STAT_CELLS = ['Vida', 'Colete', 'Dinheiro', 'Abates'];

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

function bombRemaining() {
  if (!latest?.connected || latest.bomb !== 'planted' || latest.bombPlantedAt == null) return null;
  return Math.max(0, BOMB_MS - (Date.now() + offset - latest.bombPlantedAt));
}

function formatBomb(ms) {
  const tenths = Math.floor(ms / 100);
  return `${String(Math.floor(tenths / 10)).padStart(2, '0')},${tenths % 10}`;
}

function bombSub(ms) {
  if (ms <= RUN_MS) return 'Corre!';
  if (ms <= DEFUSE_KIT_MS) return 'Dá pra defusar com kit';
  return 'Bomba plantada';
}

function paintTile(face) {
  const { value, sub } = faceParts(face);
  if (!latest?.connected) {
    setText(value, '💣');
    setText(sub, 'Abra o CS2');
    value.classList.remove('danger');
    return;
  }
  const remaining = bombRemaining();
  if (remaining !== null) {
    setText(value, `💣 ${formatBomb(remaining)}`);
    setText(sub, bombSub(remaining));
    value.classList.toggle('danger', remaining < DEFUSE_KIT_MS);
    return;
  }
  setText(value, `${latest.scoreCT ?? 0} × ${latest.scoreT ?? 0}`);
  setText(sub, `$${latest.money ?? 0} · ❤ ${latest.health ?? 0}`);
  value.classList.remove('danger');
}

async function installCs2() {
  try {
    await api('/cs2/install', { method: 'POST' });
    showToast('Integração instalada. Reinicie o CS2 se ele estiver aberto.');
  } catch (e) {
    showToast(`Erro instalando: ${e.message}`, false);
  }
}

function openCs2Panel(host) {
  const setup = el('div', 'cs2-setup');
  setup.append(
    el('p', 'cs2-info', 'Para o RigDeck ler o jogo, instale a integração oficial do CS2 (um arquivo de configuração da Valve).')
  );
  const installBtn = el('button', 'btn-solid', 'INSTALAR INTEGRAÇÃO');
  installBtn.type = 'button';
  installBtn.onclick = installCs2;
  setup.append(installBtn);

  const live = el('div', 'cs2-live');
  const big = el('div', 'widget-big');
  const sub = el('div', 'widget-sub');
  const grid = el('div', 'cs2-grid');
  const cellValues = STAT_CELLS.map((label) => {
    const cell = el('div', 'cs2-cell');
    const value = el('span', 'cs2-cell-value');
    cell.append(el('span', 'cs2-cell-label', label), value);
    grid.append(cell);
    return value;
  });
  live.append(big, sub, grid);
  host.append(setup, live);

  const show = () => {
    if (!latest) return;
    setup.hidden = latest.installed;
    live.hidden = !latest.installed;
    if (!latest.installed) return;

    const remaining = bombRemaining();
    if (remaining !== null) {
      setText(big, formatBomb(remaining));
      setText(sub, bombSub(remaining));
    } else if (latest.connected) {
      setText(big, `${latest.scoreCT ?? 0} × ${latest.scoreT ?? 0}`);
      setText(sub, latest.map ?? 'Sem mapa');
    } else {
      setText(big, '-');
      setText(sub, 'Abra o CS2');
    }
    big.classList.toggle('danger', remaining !== null && remaining < DEFUSE_KIT_MS);

    const st = latest.connected ? latest : {};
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
  description: 'Bomba, vida e dinheiro ao vivo',
  poll: {
    ms: 1000,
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
