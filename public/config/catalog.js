export const CATEGORIES = ['Abrir', 'Mídia', 'Sistema', 'OBS', 'Organizar', 'Widgets'];

export const STEP_KEYS = [
  ['F11', 'F11 (tela cheia)'],
  ['ESC', 'ESC'],
  ['ENTER', 'Enter'],
  ['ALT+ENTER', 'Alt+Enter (tela cheia alt.)'],
  ['ALT+TAB', 'Alt+Tab'],
  ['TAB', 'Tab'],
  ['SPACE', 'Espaço'],
  ['MAXIMIZE', 'Maximizar janela'],
  ['RESTORE', 'Restaurar janela'],
  ['PLAY_PAUSE', 'Play/Pause'],
  ['NEXT', 'Próxima faixa'],
  ['PREV', 'Faixa anterior'],
  ['VOLUME_UP', 'Volume +'],
  ['VOLUME_DOWN', 'Volume -'],
  ['MUTE', 'Mudo']
];

export const OBS_ACTIONS = [
  ['scene', 'Trocar cena'],
  ['mic-mute', 'Mutar microfone'],
  ['mic-unmute', 'Desmutar microfone'],
  ['mic-toggle', 'Alternar mudo do microfone'],
  ['start-record', 'Iniciar gravação'],
  ['stop-record', 'Parar gravação'],
  ['start-stream', 'Iniciar transmissão'],
  ['stop-stream', 'Parar transmissão']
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
      steps: [{ type: 'launch', target: p.target, processName: p.processName || '', monitor: 0, fullscreen: false }]
    })
  },
  {
    id: 'site',
    glyph: 'globe',
    label: 'Site',
    icon: '🌐',
    category: 'Abrir',
    create: () => ({
      name: 'Site',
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
    create: () => ({ name: 'Play/Pause', icon: '⏯️', kind: 'launcher', steps: [{ type: 'key', key: 'PLAY_PAUSE' }] })
  },
  {
    id: 'next',
    glyph: 'skip-forward',
    label: 'Próxima faixa',
    icon: '⏭️',
    category: 'Mídia',
    create: () => ({ name: 'Próxima faixa', icon: '⏭️', kind: 'launcher', steps: [{ type: 'key', key: 'NEXT' }] })
  },
  {
    id: 'prev',
    glyph: 'skip-back',
    label: 'Faixa anterior',
    icon: '⏮️',
    category: 'Mídia',
    create: () => ({ name: 'Faixa anterior', icon: '⏮️', kind: 'launcher', steps: [{ type: 'key', key: 'PREV' }] })
  },
  {
    id: 'volume-up',
    glyph: 'volume-2',
    label: 'Volume +',
    icon: '🔊',
    category: 'Mídia',
    create: () => ({ name: 'Volume +', icon: '🔊', kind: 'launcher', steps: [{ type: 'key', key: 'VOLUME_UP' }] })
  },
  {
    id: 'volume-down',
    glyph: 'volume-1',
    label: 'Volume -',
    icon: '🔉',
    category: 'Mídia',
    create: () => ({ name: 'Volume -', icon: '🔉', kind: 'launcher', steps: [{ type: 'key', key: 'VOLUME_DOWN' }] })
  },
  {
    id: 'mute',
    glyph: 'volume-x',
    label: 'Mudo',
    icon: '🔇',
    category: 'Mídia',
    create: () => ({ name: 'Mudo', icon: '🔇', kind: 'launcher', steps: [{ type: 'key', key: 'MUTE' }] })
  },
  {
    id: 'hotkey',
    glyph: 'keyboard',
    label: 'Tecla',
    icon: '⌨️',
    category: 'Sistema',
    create: () => ({ name: 'Tecla', icon: '⌨️', kind: 'launcher', steps: [{ type: 'key', key: 'F11' }] })
  },
  {
    id: 'command',
    glyph: 'terminal',
    label: 'Comando',
    icon: '💻',
    category: 'Sistema',
    create: () => ({ name: 'Comando', icon: '💻', kind: 'launcher', steps: [{ type: 'cmd', command: '' }] })
  },
  {
    id: 'sound',
    glyph: 'bell',
    label: 'Tocar som',
    icon: '🔔',
    category: 'Sistema',
    create: () => ({ name: 'Tocar som', icon: '🔔', kind: 'launcher', steps: [{ type: 'sound', path: '' }] })
  },
  {
    id: 'multi',
    glyph: 'layers',
    label: 'Multi ação',
    icon: '🧩',
    category: 'Sistema',
    create: () => ({ name: 'Multi ação', icon: '🧩', kind: 'launcher', steps: [] })
  },
  {
    id: 'obs-scene',
    glyph: 'clapperboard',
    label: 'Trocar cena',
    icon: '🎬',
    category: 'OBS',
    create: () => ({ name: 'Trocar cena', icon: '🎬', kind: 'launcher', steps: [{ type: 'obs', action: 'scene', sceneName: '' }] })
  },
  {
    id: 'obs-mic',
    glyph: 'mic-off',
    label: 'Mudo do mic',
    icon: '🎙️',
    category: 'OBS',
    create: () => ({
      name: 'Mudo do mic',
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
      name: 'Gravar',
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
      name: 'Ao vivo',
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
    create: () => ({ name: 'Pasta', icon: '📁', kind: 'folder', steps: [] })
  },
  {
    id: 'widget-clock',
    glyph: 'clock',
    label: 'Data e hora',
    icon: '🕒',
    category: 'Widgets',
    create: () => ({ name: 'Data e hora', kind: 'widget', widget: { type: 'clock', options: {} } })
  },
  {
    id: 'widget-stopwatch',
    glyph: 'timer',
    label: 'Cronômetro',
    icon: '⏱️',
    category: 'Widgets',
    create: () => ({ name: 'Cronômetro', kind: 'widget', widget: { type: 'stopwatch', options: {} } })
  },
  {
    id: 'widget-timer',
    glyph: 'hourglass',
    label: 'Timer',
    icon: '⏲️',
    category: 'Widgets',
    create: () => ({ name: 'Timer', kind: 'widget', widget: { type: 'timer', options: { minutes: 5 } } })
  },
  {
    id: 'widget-pomodoro',
    glyph: 'alarm-clock',
    label: 'Pomodoro',
    icon: '🍅',
    category: 'Widgets',
    create: () => ({ name: 'Pomodoro', kind: 'widget', widget: { type: 'pomodoro', options: {} } })
  },
  {
    id: 'widget-games',
    glyph: 'gamepad-2',
    label: 'Jogos',
    icon: '🎮',
    category: 'Widgets',
    create: () => ({ name: 'Jogos', kind: 'widget', widget: { type: 'games', options: {} } })
  },
  {
    id: 'widget-cs2',
    glyph: 'crosshair',
    label: 'CS2',
    icon: '💣',
    category: 'Widgets',
    create: () => ({ name: 'CS2', kind: 'widget', widget: { type: 'cs2', options: {} } })
  },
  {
    id: 'widget-mic',
    glyph: 'mic',
    label: 'Microfone',
    icon: '🎙️',
    category: 'Widgets',
    create: () => ({ name: 'Microfone', kind: 'widget', widget: { type: 'mic', options: {} } })
  },
  {
    id: 'widget-weather',
    glyph: 'cloud-sun',
    label: 'Clima',
    icon: '🌤️',
    category: 'Widgets',
    create: () => ({ name: 'Clima', kind: 'widget', widget: { type: 'weather', options: {} } })
  },
  {
    id: 'widget-network',
    glyph: 'wifi',
    label: 'Rede',
    icon: '📶',
    category: 'Widgets',
    create: () => ({ name: 'Rede', kind: 'widget', widget: { type: 'network', options: {} } })
  },
  {
    id: 'widget-music',
    glyph: 'music',
    label: 'Música',
    icon: '🎵',
    category: 'Widgets',
    create: () => ({ name: 'Música', kind: 'widget', widget: { type: 'music', options: {} } })
  },
  {
    id: 'widget-output',
    glyph: 'speaker',
    label: 'Saída de som',
    icon: '🔈',
    category: 'Widgets',
    create: () => ({ name: 'Saída de som', kind: 'widget', widget: { type: 'output', options: {} } })
  }
];

export function normalize(text) {
  return String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function searchActions(query) {
  const term = normalize(query).trim();
  if (!term) return ACTIONS;
  return ACTIONS.filter((a) => normalize(a.label + ' ' + a.category).includes(term));
}

export function describePreset(preset) {
  if (preset.kind === 'folder') return 'Pasta';
  if (preset.kind === 'fs-folder') return 'Pasta do disco';
  if (preset.kind === 'widget') {
    const entry = ACTIONS.find((a) => a.id === 'widget-' + preset.widget.type);
    return 'Widget: ' + (entry ? entry.label : preset.widget.type);
  }
  const steps = preset.steps || [];
  if (steps.length === 0) return 'Vazio: escolha uma ação';
  if (steps.length > 1) return 'Multi ação (' + steps.length + ' passos)';
  const step = steps[0];
  if (step.type === 'launch') {
    if (String(step.target || '').startsWith('http')) return 'Abrir site';
    return 'Abrir programa';
  }
  if (step.type === 'key') {
    const entry = STEP_KEYS.find((k) => k[0] === step.key);
    return 'Tecla: ' + (entry ? entry[1] : step.key);
  }
  if (step.type === 'cmd') return 'Comando';
  if (step.type === 'sound') return 'Tocar som';
  if (step.type === 'obs') {
    const entry = OBS_ACTIONS.find((o) => o[0] === step.action);
    return 'OBS: ' + (entry ? entry[1] : step.action);
  }
  return '';
}
