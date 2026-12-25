import { ACTIONS } from './catalog.js';
import { savable } from './drafts.js';
import { t } from '../i18n.js';

export const KITS = [
  { id: 'musica', label: 'Música e som', description: 'Anterior, tocar, próxima, volume e mudo.', actions: ['prev', 'play-pause', 'next', 'volume-down', 'volume-up', 'mute'] },
  { id: 'dia-a-dia', label: 'Dia a dia', description: 'Relógio, clima, tarefas, lembretes e água.', actions: ['widget-clock', 'widget-weather', 'widget-todo', 'widget-reminders', 'widget-water'] },
  { id: 'transmissao', label: 'Transmissão', description: 'Cena do OBS, microfone, gravar e transmitir.', actions: ['obs-scene', 'obs-mic', 'obs-record', 'obs-stream'] },
  { id: 'estudo', label: 'Estudo', description: 'Pomodoro, hábitos, nota e contagem regressiva.', actions: ['widget-pomodoro', 'widget-habits', 'widget-note', 'widget-countdown'] },
  { id: 'jogos', label: 'Jogos', description: 'Jogos, hora do jogo, placar e desempenho.', actions: ['widget-games', 'game-time', 'widget-score', 'widget-perf'] },
  { id: 'controle-pc', label: 'Controle do PC', description: 'Abrir programa, touchpad, enviar para o PC, brilho e bloquear a tela.', actions: ['widget-open-program', 'widget-touchpad', 'widget-send', 'widget-brightness', 'power'] },
];

const FOLDER_ID = 'kit-folder';

export function kitItems(kit, folderName) {
  const folder = folderName ? [{ id: FOLDER_ID, name: folderName, icon: '📁', kind: 'folder', steps: [], parentId: null }] : [];
  const parentId = folderName ? FOLDER_ID : null;
  const buttons = kit.actions.map((actionId, i) => {
    const action = ACTIONS.find((a) => a.id === actionId);
    return savable({ ...action.create({ name: t(action.label), target: '', processName: '' }), id: `kit-${i}`, parentId });
  });
  return [...folder, ...buttons];
}
