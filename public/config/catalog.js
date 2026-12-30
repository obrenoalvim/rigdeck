import { isTab } from '../tabs-core.js';
import { t } from '../i18n.js';

export const CATEGORIES = ['Abrir', 'Mídia', 'Sistema', 'OBS', 'Organizar', 'Widgets'];

export const STEP_KEYS = [
  { value: 'F11', label: 'F11 (tela cheia)' },
  { value: 'ESC', label: 'ESC' },
  { value: 'ENTER', label: 'Enter' },
  { value: 'ALT+ENTER', label: 'Alt+Enter (tela cheia alt.)' },
  { value: 'ALT+TAB', label: 'Alt+Tab' },
  { value: 'TAB', label: 'Tab' },
  { value: 'SPACE', label: 'Espaço' },
  { value: 'MAXIMIZE', label: 'Maximizar janela' },
  { value: 'RESTORE', label: 'Restaurar janela' },
  { value: 'PLAY_PAUSE', label: 'Play/Pause' },
  { value: 'NEXT', label: 'Próxima faixa' },
  { value: 'PREV', label: 'Faixa anterior' },
  { value: 'VOLUME_UP', label: 'Volume +' },
  { value: 'VOLUME_DOWN', label: 'Volume -' },
  { value: 'MUTE', label: 'Mudo' }
];

export const OBS_ACTIONS = [
  { value: 'scene', label: 'Trocar cena' },
  { value: 'mic-mute', label: 'Mutar microfone' },
  { value: 'mic-unmute', label: 'Desmutar microfone' },
  { value: 'mic-toggle', label: 'Alternar mudo do microfone' },
  { value: 'start-record', label: 'Iniciar gravação' },
  { value: 'stop-record', label: 'Parar gravação' },
  { value: 'start-stream', label: 'Iniciar transmissão' },
  { value: 'stop-stream', label: 'Parar transmissão' }
];

export const POWER_ACTIONS = [
  { value: 'lock', label: 'Bloquear o PC' },
  { value: 'display-off', label: 'Desligar a tela' },
  { value: 'sleep', label: 'Suspender o PC' },
  { value: 'restart', label: 'Reiniciar o PC' },
  { value: 'shutdown', label: 'Desligar o PC' }
];

const launchStep = (p) => ({ type: 'launch', target: p.target, processName: p.processName || '', monitor: 0, fullscreen: false });

export const WINDOW_ACTIONS = [
  { value: 'minimize', label: 'Minimizar' },
  { value: 'maximize', label: 'Maximizar ou restaurar (alterna)' },
  { value: 'left', label: 'Metade esquerda' },
  { value: 'right', label: 'Metade direita' },
  { value: 'next-monitor', label: 'Mandar para o próximo monitor' },
  { value: 'topmost', label: 'Sempre visível (alterna)' },
  { value: 'desktop', label: 'Mostrar a área de trabalho (alterna)' }
];

export const ACTIONS = [
  {
    id: 'program',
    glyph: 'rocket',
    label: 'Programa ou jogo',
    icon: '🚀',
    category: 'Abrir',
    needs: 'program',
    create: (p) => ({
      name: p.name,
      kind: 'launcher',
      steps: [launchStep(p)]
    })
  },
  {
    id: 'game-time',
    glyph: 'gamepad-2',
    label: 'Hora do Jogo',
    icon: '🎮',
    category: 'Abrir',
    needs: 'program',
    create: (p) => ({
      name: p.name,
      kind: 'launcher',
      steps: [
        { type: 'close', target: '', processName: '' },
        { type: 'audio', target: 'master', volume: 60 },
        launchStep(p)
      ]
    })
  },
  {
    id: 'site',
    glyph: 'globe',
    label: 'Site',
    icon: '🌐',
    category: 'Abrir',
    create: () => ({
      name: t('Site'),
      kind: 'launcher',
      steps: [{ type: 'launch', target: 'https://', processName: '', monitor: 0, fullscreen: false }]
    })
  },
  {
    id: 'disk-folder',
    glyph: 'hard-drive',
    label: 'Pasta do disco',
    icon: '💾',
    category: 'Abrir',
    needs: 'folder',
    create: (path) => {
      const parts = path.split(/[/\\]/).filter(Boolean);
      return {
        name: parts.length ? parts[parts.length - 1] : path,
        kind: 'fs-folder',
        path,
        steps: []
      };
    }
  },
  {
    id: 'play-pause',
    glyph: 'play',
    label: 'Play/Pause',
    icon: '⏯️',
    category: 'Mídia',
    create: () => ({ name: t('Play/Pause'), icon: '⏯️', kind: 'launcher', steps: [{ type: 'key', key: 'PLAY_PAUSE' }] })
  },
  {
    id: 'next',
    glyph: 'skip-forward',
    label: 'Próxima faixa',
    icon: '⏭️',
    category: 'Mídia',
    create: () => ({ name: t('Próxima faixa'), icon: '⏭️', kind: 'launcher', steps: [{ type: 'key', key: 'NEXT' }] })
  },
  {
    id: 'prev',
    glyph: 'skip-back',
    label: 'Faixa anterior',
    icon: '⏮️',
    category: 'Mídia',
    create: () => ({ name: t('Faixa anterior'), icon: '⏮️', kind: 'launcher', steps: [{ type: 'key', key: 'PREV' }] })
  },
  {
    id: 'volume-up',
    glyph: 'volume-2',
    label: 'Volume +',
    icon: '🔊',
    category: 'Mídia',
    create: () => ({ name: t('Volume +'), icon: '🔊', kind: 'launcher', steps: [{ type: 'key', key: 'VOLUME_UP' }] })
  },
  {
    id: 'volume-down',
    glyph: 'volume-1',
    label: 'Volume -',
    icon: '🔉',
    category: 'Mídia',
    create: () => ({ name: t('Volume -'), icon: '🔉', kind: 'launcher', steps: [{ type: 'key', key: 'VOLUME_DOWN' }] })
  },
  {
    id: 'mute',
    glyph: 'volume-x',
    label: 'Mudo',
    icon: '🔇',
    category: 'Mídia',
    create: () => ({ name: t('Mudo'), icon: '🔇', kind: 'launcher', steps: [{ type: 'key', key: 'MUTE' }] })
  },
  {
    id: 'audio',
    glyph: 'volume-2',
    label: 'Som 50%',
    icon: '🔊',
    category: 'Mídia',
    create: () => ({ name: t('Som 50%'), icon: '🔊', kind: 'launcher', steps: [{ type: 'audio', target: 'master', volume: 50 }] })
  },
  {
    id: 'hotkey',
    glyph: 'keyboard',
    label: 'Tecla',
    icon: '⌨️',
    category: 'Sistema',
    create: () => ({ name: t('Tecla'), icon: '⌨️', kind: 'launcher', steps: [{ type: 'key', key: 'F11' }] })
  },
  {
    id: 'command',
    glyph: 'terminal',
    label: 'Comando',
    icon: '💻',
    category: 'Sistema',
    create: () => ({ name: t('Comando'), icon: '💻', kind: 'launcher', steps: [{ type: 'cmd', command: '' }] })
  },
  {
    id: 'sound',
    glyph: 'bell',
    label: 'Tocar som',
    icon: '🔔',
    category: 'Sistema',
    create: () => ({ name: t('Tocar som'), icon: '🔔', kind: 'launcher', steps: [{ type: 'sound', path: '' }] })
  },
  {
    id: 'text',
    glyph: 'type',
    label: 'Texto',
    icon: '📝',
    category: 'Sistema',
    create: () => ({ name: t('Texto'), icon: '📝', kind: 'launcher', steps: [{ type: 'text', text: 'Olá!', enter: false }] })
  },
  {
    id: 'power',
    glyph: 'power',
    label: 'Energia',
    icon: '🔌',
    category: 'Sistema',
    create: () => ({ name: t('Bloquear PC'), icon: '🔌', kind: 'launcher', steps: [{ type: 'power', action: 'lock' }] })
  },
  {
    id: 'wake',
    glyph: 'power',
    label: 'Ligar outro PC',
    icon: '🖥️',
    category: 'Sistema',
    create: () => ({ name: t('Ligar outro PC'), icon: '🖥️', kind: 'launcher', steps: [{ type: 'wake', mac: '' }] })
  },
  {
    id: 'webhook',
    glyph: 'globe',
    label: 'Webhook',
    icon: '🌐',
    category: 'Sistema',
    create: () => ({ name: t('Webhook'), icon: '🌐', kind: 'launcher', steps: [{ type: 'http', url: '', method: 'GET' }] })
  },
  {
    id: 'profile',
    glyph: 'users',
    label: 'Trocar de perfil',
    icon: '👤',
    category: 'Sistema',
    create: () => ({ name: t('Trocar de perfil'), icon: '👤', kind: 'launcher', steps: [{ type: 'profile', profileId: '' }] })
  },
  {
    id: 'close',
    glyph: 'x',
    label: 'Fechar programa',
    icon: '🚪',
    category: 'Sistema',
    needs: 'program',
    create: (p) => ({
      name: t('Fechar {nome}', { nome: p.name }),
      kind: 'launcher',
      steps: [{ type: 'close', target: p.target, processName: p.processName || '' }]
    })
  },
  {
    id: 'window',
    glyph: 'monitor',
    label: 'Janela',
    icon: '🪟',
    category: 'Sistema',
    create: () => ({ name: t('Janela'), icon: '🪟', kind: 'launcher', steps: [{ type: 'window', action: 'minimize' }] })
  },
  {
    id: 'multi',
    glyph: 'layers',
    label: 'Multi ação',
    icon: '🧩',
    category: 'Sistema',
    create: () => ({ name: t('Multi ação'), icon: '🧩', kind: 'launcher', steps: [] })
  },
  {
    id: 'obs-scene',
    glyph: 'clapperboard',
    label: 'Trocar cena',
    icon: '🎬',
    category: 'OBS',
    create: () => ({ name: t('Trocar cena'), icon: '🎬', kind: 'launcher', steps: [{ type: 'obs', action: 'scene', sceneName: '' }] })
  },
  {
    id: 'obs-mic',
    glyph: 'mic-off',
    label: 'Mudo do mic',
    icon: '🎙️',
    category: 'OBS',
    create: () => ({
      name: t('Mudo do mic'),
      icon: '🎙️',
      kind: 'launcher',
      steps: [{ type: 'obs', action: 'mic-toggle' }],
      stateSource: 'obs-mic',
      iconOn: '🔇',
      colorOn: '#ff4d4d'
    })
  },
  {
    id: 'obs-record',
    glyph: 'circle-dot',
    label: 'Gravar',
    icon: '⏺️',
    category: 'OBS',
    create: () => ({
      name: t('Gravar'),
      icon: '⏺️',
      kind: 'launcher',
      steps: [{ type: 'obs', action: 'start-record' }],
      stateSource: 'obs-record',
      colorOn: '#ff4d4d'
    })
  },
  {
    id: 'obs-stream',
    glyph: 'radio',
    label: 'Ao vivo',
    icon: '📡',
    category: 'OBS',
    create: () => ({
      name: t('Ao vivo'),
      icon: '📡',
      kind: 'launcher',
      steps: [{ type: 'obs', action: 'start-stream' }],
      stateSource: 'obs-stream',
      colorOn: '#ff4d4d'
    })
  },
  {
    id: 'folder',
    glyph: 'folder',
    label: 'Pasta',
    icon: '📁',
    category: 'Organizar',
    create: () => ({ name: t('Pasta'), icon: '📁', kind: 'folder', steps: [] })
  },
  {
    id: 'widget-clock',
    glyph: 'clock',
    label: 'Data e hora',
    icon: '🕒',
    category: 'Widgets',
    create: () => ({ name: t('Data e hora'), kind: 'widget', widget: { type: 'clock', options: {} } })
  },
  {
    id: 'widget-stopwatch',
    glyph: 'timer',
    label: 'Cronômetro',
    icon: '⏱️',
    category: 'Widgets',
    create: () => ({ name: t('Cronômetro'), kind: 'widget', widget: { type: 'stopwatch', options: {} } })
  },
  {
    id: 'widget-timer',
    glyph: 'hourglass',
    label: 'Timer',
    icon: '⏲️',
    category: 'Widgets',
    create: () => ({ name: t('Timer'), kind: 'widget', widget: { type: 'timer', options: { minutes: 5 } } })
  },
  {
    id: 'widget-pomodoro',
    glyph: 'alarm-clock',
    label: 'Pomodoro',
    icon: '🍅',
    category: 'Widgets',
    create: () => ({ name: t('Pomodoro'), kind: 'widget', widget: { type: 'pomodoro', options: {} } })
  },
  {
    id: 'widget-countdown',
    glyph: 'hourglass',
    label: 'Contagem regressiva',
    icon: '📅',
    category: 'Widgets',
    create: () => ({ name: t('Contagem regressiva'), kind: 'widget', widget: { type: 'countdown', options: {} } })
  },
  {
    id: 'widget-games',
    glyph: 'gamepad-2',
    label: 'Jogos',
    icon: '🎮',
    category: 'Widgets',
    create: () => ({ name: t('Jogos'), kind: 'widget', widget: { type: 'games', options: {} } })
  },
  {
    id: 'widget-open-program',
    glyph: 'rocket',
    label: 'Abrir programa',
    icon: '🚀',
    category: 'Widgets',
    create: () => ({ name: t('Abrir programa'), kind: 'widget', widget: { type: 'open-program', options: {} } })
  },
  {
    id: 'widget-cs2',
    glyph: 'crosshair',
    label: 'CS2',
    icon: '💣',
    category: 'Widgets',
    create: () => ({ name: t('CS2'), kind: 'widget', widget: { type: 'cs2', options: {} } })
  },
  {
    id: 'widget-mic',
    glyph: 'mic',
    label: 'Microfone',
    icon: '🎙️',
    category: 'Widgets',
    create: () => ({ name: t('Microfone'), kind: 'widget', widget: { type: 'mic', options: {} } })
  },
  {
    id: 'widget-weather',
    glyph: 'cloud-sun',
    label: 'Clima',
    icon: '🌤️',
    category: 'Widgets',
    create: () => ({ name: t('Clima'), kind: 'widget', widget: { type: 'weather', options: {} } })
  },
  {
    id: 'widget-network',
    glyph: 'wifi',
    label: 'Rede',
    icon: '📶',
    category: 'Widgets',
    create: () => ({ name: t('Rede'), kind: 'widget', widget: { type: 'network', options: {} } })
  },
  {
    id: 'widget-music',
    glyph: 'music',
    label: 'Música',
    icon: '🎵',
    category: 'Widgets',
    create: () => ({ name: t('Música'), kind: 'widget', widget: { type: 'music', options: {} } })
  },
  {
    id: 'widget-output',
    glyph: 'speaker',
    label: 'Saída de som',
    icon: '🔈',
    category: 'Widgets',
    create: () => ({ name: t('Saída de som'), kind: 'widget', widget: { type: 'output', options: {} } })
  },
  {
    id: 'widget-notifications',
    glyph: 'bell',
    label: 'Notificações',
    icon: '🔔',
    category: 'Widgets',
    create: () => ({ name: t('Notificações'), kind: 'widget', widget: { type: 'notifications', options: {} } })
  },
  {
    id: 'widget-todo',
    glyph: 'check',
    label: 'Tarefas',
    icon: '✅',
    category: 'Widgets',
    create: () => ({ name: t('Tarefas'), kind: 'widget', widget: { type: 'todo', options: { items: [] } } })
  },
  {
    id: 'widget-habits',
    glyph: 'calendar-check',
    label: 'Hábitos',
    icon: '🔁',
    category: 'Widgets',
    create: () => ({ name: t('Hábitos'), kind: 'widget', widget: { type: 'habits', options: { habits: [] } } })
  },
  {
    id: 'widget-reminders',
    glyph: 'bell',
    label: 'Lembretes',
    icon: '⏰',
    category: 'Widgets',
    create: () => ({ name: t('Lembretes'), kind: 'widget', widget: { type: 'reminders', options: { reminders: [] } } })
  },
  {
    id: 'widget-currency',
    glyph: 'arrow-left-right',
    label: 'Cotação',
    icon: '💱',
    category: 'Widgets',
    create: () => ({ name: t('Cotação'), kind: 'widget', widget: { type: 'currency', options: { from: 'USD', to: 'BRL' } } })
  },
  {
    id: 'widget-uptime',
    glyph: 'globe',
    label: 'Site no ar',
    icon: '🌐',
    category: 'Widgets',
    needs: 'site',
    create: (options) => ({ name: t('Site no ar'), kind: 'widget', widget: { type: 'uptime', options } })
  },
  {
    id: 'widget-feed',
    glyph: 'globe',
    label: 'Notícias',
    icon: '📰',
    category: 'Widgets',
    needs: 'feed',
    create: (options) => ({ name: t('Notícias'), kind: 'widget', widget: { type: 'feed', options } })
  },
  {
    id: 'widget-disk',
    glyph: 'hard-drive',
    label: 'Disco',
    icon: '💾',
    category: 'Widgets',
    create: () => ({ name: t('Disco'), kind: 'widget', widget: { type: 'disk', options: {} } })
  },
  {
    id: 'widget-battery',
    glyph: 'battery',
    label: 'Baterias',
    icon: '🔋',
    category: 'Widgets',
    create: () => ({ name: t('Baterias'), kind: 'widget', widget: { type: 'battery', options: {} } })
  },
  {
    id: 'widget-servers',
    glyph: 'terminal',
    label: 'Servidores locais',
    icon: '🖥️',
    category: 'Widgets',
    create: () => ({ name: t('Servidores locais'), kind: 'widget', widget: { type: 'servers', options: {} } })
  },
  {
    id: 'widget-perf',
    glyph: 'gauge',
    label: 'Desempenho',
    icon: '📈',
    category: 'Widgets',
    create: () => ({ name: t('Desempenho'), kind: 'widget', widget: { type: 'perf', options: {} } })
  },
  {
    id: 'widget-send',
    glyph: 'type',
    label: 'Enviar para o PC',
    icon: '📤',
    category: 'Widgets',
    create: () => ({ name: t('Enviar para o PC'), kind: 'widget', widget: { type: 'send', options: {} } })
  },
  {
    id: 'widget-touchpad',
    glyph: 'type',
    label: 'Touchpad',
    icon: '🖱️',
    category: 'Widgets',
    create: () => ({ name: t('Touchpad'), kind: 'widget', widget: { type: 'touchpad', options: {} } })
  },
  {
    id: 'widget-water',
    glyph: 'droplet',
    label: 'Água',
    icon: '💧',
    category: 'Widgets',
    create: () => ({ name: t('Água'), kind: 'widget', widget: { type: 'water', options: {} } })
  },
  {
    id: 'widget-worldclock',
    glyph: 'globe',
    label: 'Relógio mundial',
    icon: '🌍',
    category: 'Widgets',
    create: () => ({ name: t('Relógio mundial'), kind: 'widget', widget: { type: 'worldclock', options: {} } })
  },
  {
    id: 'widget-interval',
    glyph: 'hourglass',
    label: 'Treino intervalado',
    icon: '⏳',
    category: 'Widgets',
    create: () => ({ name: t('Treino intervalado'), kind: 'widget', widget: { type: 'interval', options: {} } })
  },
  {
    id: 'widget-presentation',
    glyph: 'monitor',
    label: 'Apresentação',
    icon: '📽️',
    category: 'Widgets',
    create: () => ({ name: t('Apresentação'), kind: 'widget', widget: { type: 'presentation', options: {} } })
  },
  {
    id: 'widget-shortcuts',
    glyph: 'keyboard',
    label: 'Atalhos do programa',
    icon: '⌨️',
    category: 'Widgets',
    create: () => ({ name: t('Atalhos do programa'), kind: 'widget', widget: { type: 'shortcuts', options: {} } })
  },
  {
    id: 'widget-sleep-timer',
    glyph: 'power',
    label: 'Desligar depois',
    icon: '⏻',
    category: 'Widgets',
    create: () => ({ name: t('Desligar depois'), kind: 'widget', widget: { type: 'sleep-timer', options: {} } })
  },
  {
    id: 'widget-counter',
    glyph: 'hash',
    label: 'Contador',
    icon: '🔢',
    category: 'Widgets',
    create: () => ({ name: t('Contador'), kind: 'widget', widget: { type: 'counter', options: {} } })
  },
  {
    id: 'widget-score',
    glyph: 'users',
    label: 'Placar',
    icon: '🏆',
    category: 'Widgets',
    create: () => ({ name: t('Placar'), kind: 'widget', widget: { type: 'score', options: {} } })
  },
  {
    id: 'widget-draw',
    glyph: 'layers',
    label: 'Sorteio',
    icon: '🎲',
    category: 'Widgets',
    create: () => ({ name: t('Sorteio'), kind: 'widget', widget: { type: 'draw', options: {} } })
  },
  {
    id: 'widget-note',
    glyph: 'type',
    label: 'Nota',
    icon: '📝',
    category: 'Widgets',
    create: () => ({ name: t('Nota'), kind: 'widget', widget: { type: 'note', options: { text: '' } } })
  },
  {
    id: 'widget-night-light',
    glyph: 'moon',
    label: 'Filtro de luz azul',
    icon: '🌙',
    category: 'Widgets',
    create: () => ({ name: t('Filtro de luz azul'), kind: 'widget', widget: { type: 'night-light', options: {} } })
  },
  {
    id: 'widget-brightness',
    glyph: 'monitor',
    label: 'Brilho',
    icon: '🔆',
    category: 'Widgets',
    create: () => ({ name: t('Brilho'), kind: 'widget', widget: { type: 'brightness', options: {} } })
  },
  {
    id: 'widget-calendar',
    glyph: 'calendar',
    label: 'Calendário',
    icon: '🗓️',
    category: 'Widgets',
    create: () => ({ name: t('Calendário'), kind: 'widget', widget: { type: 'calendar', options: {} } })
  },
  {
    id: 'widget-volume',
    glyph: 'volume-2',
    label: 'Volume',
    icon: '🔊',
    category: 'Widgets',
    create: () => ({ name: t('Volume'), kind: 'widget', widget: { type: 'volume', options: {} } })
  }
];

export function normalize(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function searchActions(query) {
  const term = normalize(query).trim();
  if (!term) return ACTIONS;
  return ACTIONS.filter((a) => normalize(t(a.label) + ' ' + t(a.category)).includes(term));
}

function describeAudio(step) {
  const who = step.target === 'mic' ? t('Microfone') : t('Som do PC');
  const parts = [];
  if (step.volume !== undefined) parts.push(step.volume + '%');
  if (step.muted === true) parts.push(t('silenciado'));
  if (step.muted === false) parts.push(t('com som'));
  if (step.deviceId !== undefined) parts.push(step.deviceName || t('dispositivo'));
  return parts.length ? t('{quem}: {detalhes}', { quem: who, detalhes: parts.join(', ') }) : who;
}

export function describePreset(preset) {
  if (isTab(preset)) return t('Aba');
  if (preset.kind === 'folder') return t('Pasta');
  if (preset.kind === 'fs-folder') return t('Pasta do disco');
  if (preset.kind === 'widget') {
    const entry = ACTIONS.find((a) => a.id === 'widget-' + preset.widget.type);
    return t('Widget: {nome}', { nome: entry ? t(entry.label) : preset.widget.type });
  }
  const steps = preset.steps || [];
  if (steps.length === 0) return t('Vazio: escolha uma ação');
  if (steps.length > 1) return t('Multi ação ({total} passos)', { total: steps.length });
  const step = steps[0];
  if (step.type === 'launch') {
    if (String(step.target || '').startsWith('http')) return t('Abrir site');
    return t('Abrir programa');
  }
  if (step.type === 'key') {
    const entry = STEP_KEYS.find((k) => k.value === step.key);
    return t('Tecla: {tecla}', { tecla: entry ? t(entry.label) : step.key });
  }
  if (step.type === 'cmd') return t('Comando');
  if (step.type === 'sound') return t('Tocar som');
  if (step.type === 'text') return t('Escrever texto');
  if (step.type === 'close') return t('Fechar programa');
  if (step.type === 'audio') return describeAudio(step);
  if (step.type === 'power') {
    const entry = POWER_ACTIONS.find((p) => p.value === step.action);
    return t('Energia: {acao}', { acao: entry ? t(entry.label) : step.action });
  }
  if (step.type === 'window') {
    const entry = WINDOW_ACTIONS.find((w) => w.value === step.action);
    return t('Janela: {acao}', { acao: entry ? t(entry.label) : step.action });
  }
  if (step.type === 'wake') return t('Ligar outro PC');
  if (step.type === 'profile') return t('Trocar de perfil');
  if (step.type === 'http') return t('Webhook');
  if (step.type === 'obs') {
    const entry = OBS_ACTIONS.find((o) => o.value === step.action);
    return t('OBS: {acao}', { acao: entry ? t(entry.label) : step.action });
  }
  return '';
}
