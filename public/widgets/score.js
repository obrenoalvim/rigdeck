import { confirmDialog } from '../confirm.js';
import { newId } from '../duplicate.js';
import { t } from '../i18n.js';
import { registerWidget, refreshWidgetTiles } from './registry.js';
import { widgetSaver } from './widget-save.js';
import { MAX_NAME, MAX_PLAYERS, MIN_PLAYERS, leaderOf, pointsText, roundOf, scoreFace, scoreOf, shownName, withName, withPlayerAdded, withPlayerRemoved, withPoints, withPointsReset, withUndo } from './score-core.js';

const POINT_STEPS = [-1, 1, 5];

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const button = (className, text) => Object.assign(el('button', className, text), { type: 'button' });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

let liveSync = null;
const saver = widgetSaver('placar', (preset) => {
  refreshWidgetTiles();
  liveSync?.(preset);
});

const undoStacks = new Map();
const undoOf = (id) => {
  if (!undoStacks.has(id)) undoStacks.set(id, []);
  return undoStacks.get(id);
};

function paint(face, preset) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [valueNode, subNode] = face.children;
  const view = scoreFace(saver.optionsOf(preset));
  setText(valueNode, view.value);
  valueNode.classList.toggle('widget-long', view.value.length > 8);
  setText(subNode, view.sub);
}

function openScorePanel(host, preset) {
  host.classList.add('widget-col');
  const list = el('div', 'score-list');
  const status = el('p', 'score-status');
  status.setAttribute('aria-live', 'polite');
  const add = button('btn-ghost score-control', t('ACRESCENTAR'));
  const undo = button('btn-ghost score-control', t('DESFAZER'));
  const reset = button('btn-ghost score-control', t('ZERAR'));
  const actions = el('div', 'score-actions');
  actions.append(add, undo, reset);
  host.append(list, status, actions);

  const playerOf = (id) => scoreOf(saver.optionsOf(preset)).find((player) => player.id === id);
  const announce = (id) => {
    const players = scoreOf(saver.optionsOf(preset));
    const index = players.findIndex((player) => player.id === id);
    if (index < 0) return;
    const player = players[index];
    setText(status, t('{nome} agora tem {pontos}', { nome: shownName(player, index), pontos: pointsText(player.points) }));
  };
  const addPoints = (id, delta) => saver.save(preset, (options) => withPoints(options, id, delta));

  const bump = (id, delta) => {
    const before = playerOf(id);
    const round = roundOf(saver.optionsOf(preset));
    if (!before) return paintPanel();
    addPoints(id, delta);
    const after = playerOf(id);
    const applied = after.points - before.points;
    if (applied) undoOf(preset.id).push({ id, delta: applied, round });
    paintPanel();
    announce(id);
  };

  const makeRow = (id) => {
    const row = el('div', 'score-row');
    const name = el('input', 'picker-search score-name');
    name.type = 'text';
    name.maxLength = MAX_NAME;
    name.onchange = () => saver.save(preset, (options) => withName(options, id, name.value));
    const lead = el('span', 'score-lead', t('★ Na frente'));
    const points = el('span', 'score-points');
    const steps = POINT_STEPS.map((delta) => {
      const step = button('btn-ghost score-control score-step', delta > 0 ? `+${delta}` : `${delta}`);
      step.onclick = () => bump(id, delta);
      return step;
    });
    const btns = el('div', 'score-btns');
    btns.append(...steps);
    const remove = button('btn-ghost score-control', t('TIRAR'));
    remove.onclick = () => saver.save(preset, (options) => withPlayerRemoved(options, id));
    row.append(name, lead, points, btns, remove);
    return { id, node: row, name, lead, points, steps, remove };
  };

  const rows = [];
  const paintPanel = () => {
    const options = saver.optionsOf(preset);
    const players = scoreOf(options);
    if (rows.length !== players.length || players.some((player, index) => rows[index].id !== player.id)) {
      rows.splice(0, rows.length, ...players.map((player) => makeRow(player.id)));
      list.replaceChildren(...rows.map((row) => row.node));
    }
    const leader = leaderOf(options);
    players.forEach((player, index) => {
      const row = rows[index];
      const name = shownName(player, index);
      if (document.activeElement !== row.name) row.name.value = name;
      row.node.classList.toggle('score-leader', index === leader);
      row.lead.hidden = index !== leader;
      setText(row.points, String(player.points));
      row.steps.forEach((step, j) => {
        const delta = POINT_STEPS[j];
        step.setAttribute(
          'aria-label',
          delta > 0 ? t('Somar {pontos} de {nome}', { pontos: delta, nome: name }) : t('Tirar {pontos} de {nome}', { pontos: -delta, nome: name })
        );
      });
      row.remove.setAttribute('aria-label', t('Tirar {nome} do placar', { nome: name }));
      row.remove.disabled = players.length <= MIN_PLAYERS;
    });
    add.disabled = players.length >= MAX_PLAYERS;
    const stack = undoOf(preset.id);
    stack.splice(0, stack.length, ...stack.filter((entry) => entry.round === roundOf(options)));
    undo.disabled = stack.length === 0;
  };

  add.onclick = () => {
    const id = newId();
    saver.save(preset, (options) => withPlayerAdded(options, id));
  };
  undo.onclick = async () => {
    const last = undoOf(preset.id).pop();
    if (!last) return;
    const saved = saver.save(preset, (options) => withUndo(options, last));
    paintPanel();
    if (playerOf(last.id)) announce(last.id);
    else setText(status, t('Participante saiu do placar, nada a desfazer'));
    await saved;
    if (roundOf(saver.optionsOf(preset)) !== last.round) setText(status, t('Os pontos foram zerados, nada a desfazer'));
  };
  reset.onclick = async () => {
    if (!(await confirmDialog(t('Zerar os pontos?'), { okLabel: t('Zerar'), danger: true }))) return;
    undoStacks.delete(preset.id);
    saver.save(preset, withPointsReset);
  };

  liveSync = (latest) => {
    if (latest.id === preset.id) paintPanel();
  };
  paintPanel();
  return () => {
    liveSync = null;
  };
}

registerWidget({
  type: 'score',
  label: 'Placar',
  icon: '🏆',
  category: 'Jogos',
  description: 'Pontos de jogo de mesa ou esporte, com até 6 participantes',
  renderTile: (face, _data, preset) => {
    paint(face, preset);
    liveSync?.(preset);
  },
  openPanel: openScorePanel,
});
