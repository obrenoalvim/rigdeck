import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import en from '../public/i18n-en.js';
import { sourceMessages } from './server-text.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const FILES = [
  'app.js', 'api.js', 'apps.js', 'audio-mixer.js', 'ask-core.js', 'confirm.js', 'context-menu.js', 'grid.js',
  'media-bar.js', 'picker.js', 'power-core.js', 'profiles.js', 'rest-core.js', 'screens.js', 'search.js',
  'search-core.js', 'status.js', 'tabs.js', 'tile-resize.js', 'tile-drag.js', 'duplicate.js',
  'agenda-core.js', 'theme-core.js', 'editor.js', 'aprovacao.js',
  'config/actions.js', 'config/canvas.js', 'config/catalog.js', 'config/devices.js', 'config/drafts.js', 'config/inspector.js', 'config/main.js',
  'config/kits.js', 'config/order.js', 'config/save-queue.js', 'config/selection-core.js', 'config/step-fields.js',
  'widgets/registry.js', 'widgets/battery.js', 'widgets/battery-core.js', 'widgets/servers.js', 'widgets/servers-core.js', 'widgets/brightness.js', 'widgets/brightness-core.js',
  'widgets/calendar.js', 'widgets/calendar-core.js', 'widgets/clock.js', 'widgets/clock-core.js', 'widgets/countdown.js',
  'widgets/countdown-core.js', 'widgets/counter.js', 'widgets/counter-core.js', 'widgets/cs2.js', 'widgets/cs2-core.js',
  'widgets/currency.js', 'widgets/currency-core.js', 'widgets/disk.js', 'widgets/disk-core.js', 'widgets/draw.js',
  'widgets/draw-core.js', 'widgets/feed.js', 'widgets/feed-core.js', 'widgets/feed-ask.js', 'widgets/games.js',
  'widgets/habits.js', 'widgets/habits-core.js', 'widgets/interval.js', 'widgets/interval-core.js', 'widgets/lyrics-core.js',
  'widgets/music-core.js', 'widgets/night-light.js', 'widgets/note.js', 'widgets/note-core.js',
  'widgets/notifications.js', 'widgets/notifications-core.js', 'widgets/open-program.js', 'widgets/open-program-core.js', 'widgets/perf.js', 'widgets/perf-core.js',
  'widgets/reminders.js', 'widgets/reminders-core.js', 'widgets/score.js', 'widgets/score-core.js', 'widgets/send.js',
  'widgets/send-core.js', 'widgets/system.js', 'widgets/time-core.js', 'widgets/timers.js', 'widgets/todo.js',
  'widgets/todo-core.js', 'widgets/touchpad.js', 'widgets/touchpad-core.js', 'widgets/uptime.js', 'widgets/uptime-core.js',
  'widgets/uptime-ask.js', 'widgets/water.js', 'widgets/water-core.js', 'widgets/weather-codes.js', 'widgets/weather-core.js',
  'widgets/widget-save.js', 'widgets/widget-save-core.js', 'widgets/worldclock.js', 'widgets/worldclock-core.js',
  'widgets/presentation.js', 'widgets/presentation-core.js', 'widgets/volume.js', 'widgets/volume-core.js',
  'widgets/sleep-timer.js', 'widgets/sleep-timer-core.js', 'sleep-warn.js',
  'widgets/shortcuts.js', 'widgets/shortcuts-core.js',
];
const HTML_FILES = ['index.html', 'config/index.html', 'aprovacao.html'];
const ACCENT_EXCEPTIONS = ['hábitos', 'água', 'Mídia', 'Olá!', 'Música (V)', 'Área de Trabalho'];
const DYNAMIC_KEYS = [
  'Celular', 'Computador', 'navegador',
  'TODOS', 'APPS', 'JOGOS', 'STEAM', 'EPIC', 'Pequeno', 'Largo', 'Grande', 'Nenhum', 'Voz Feminina', 'Voz Masculina',
  'Hélio', 'Bebê', 'Robô', 'Rádio', 'Alien', 'Mutação', 'Silêncio', 'Plano', 'Passos (FPS)', 'Graves', 'Voz / Podcast', 'Música (V)',
  'Tempo', 'Jogos', 'Sistema', 'Dia a dia', 'Outros', 'hábitos', 'água', 'placar', 'tarefas', 'contador',
  'Nova aba', 'Fechar aba', 'Reabrir aba', 'Próxima aba', 'Aba anterior', 'Recarregar', 'Buscar na página',
  'Abrir arquivo', 'Paleta de comandos', 'Terminal', 'Salvar', 'Buscar em tudo',
  'Nova pasta', 'Renomear', 'Voltar', 'Subir uma pasta', 'Copiar', 'Colar', 'Desfazer', 'Refazer', 'Selecionar tudo',
  'Abrir', 'Mídia', 'OBS', 'Organizar', 'Widgets', 'CPU', 'RAM', 'Disco', 'FPS (precisa do RivaTuner)', 'Claude 5h', 'Claude semanal',
  'Laranja', 'Ciano', 'Verde', 'Rosa', 'Violeta', 'Amarelo',
];
const LETTER = /[\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]/;

const used = new Set<string>([...DYNAMIC_KEYS, ...sourceMessages()]);

for (const file of FILES) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  for (const match of source.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) used.add(match[1]);
  for (const match of source.matchAll(/\b(?:label|description): '((?:[^'\\]|\\.)*)'/g)) used.add(match[1]);
}

for (const file of HTML_FILES) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  for (const match of html.matchAll(/data-t="([^"]*)"/g)) used.add(match[1]);
  for (const tag of html.matchAll(/<[^>]*\bdata-t-attr="([^"]*)"[^>]*>/g)) {
    const [whole, names] = tag;
    for (const name of names.split(',').map((item) => item.trim())) {
      const value = whole.match(new RegExp(`\\s${name}="([^"]*)"`));
      assert.ok(value, `atributo ${name} não encontrado em ${whole}`);
      used.add(value[1]);
    }
  }
}

const placeholdersOf = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

test('todo texto usado nesta etapa tem tradução no dicionário inglês', () => {
  const missing = [...used].filter((key) => !Object.hasOwn(en, key));
  assert.deepEqual(missing, []);
});

test('o dicionário não tem chave sobrando sem uso nesta etapa', () => {
  const unused = Object.keys(en).filter((key) => !used.has(key));
  assert.deepEqual(unused, []);
});

test('os {nomes} da tradução são os mesmos do texto em português', () => {
  for (const [key, value] of Object.entries(en)) {
    assert.equal(placeholdersOf(value), placeholdersOf(key), key);
  }
});

test('texto com acento fora de t, em todos os arquivos da lista, passa só nas exceções', () => {
  const offenders: string[] = [];
  for (const file of FILES) {
    const source = fs.readFileSync(path.join(root, file), 'utf8')
      .replace(/\bt\(\s*'(?:[^'\\]|\\.)*'/g, 't(')
      .replace(/\b(?:label|description): '(?:[^'\\]|\\.)*'/g, '');
    for (const match of source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const text = match[1] ?? match[2] ?? match[3];
      if (LETTER.test(text) && !ACCENT_EXCEPTIONS.includes(text)) offenders.push(`${file}: ${text}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test('a tradução inglesa não usa travessão', () => {
  for (const value of Object.values(en)) assert.ok(!value.includes('—'), value);
});
