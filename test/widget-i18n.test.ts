import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../public/i18n-en.js';
import { setDictionary } from '../public/i18n.js';
import { countdownText } from '../public/widgets/countdown-core.js';
import { calendarFace, monthNames, nextHolidayText, weekdayNames } from '../public/widgets/calendar-core.js';
import { readBombStatus } from '../public/widgets/cs2-core.js';
import { dayName, habitsFace, streakText } from '../public/widgets/habits-core.js';
import { quoteDateText } from '../public/widgets/currency-core.js';
import { formatBytes } from '../public/widgets/disk-core.js';
import { noteFace } from '../public/widgets/note-core.js';
import { counterFace, withChanges } from '../public/widgets/counter-core.js';
import { remindersFace, repeatLabel, whenText } from '../public/widgets/reminders-core.js';
import { pointsText, scoreFace } from '../public/widgets/score-core.js';
import { todoFace } from '../public/widgets/todo-core.js';
import { detailText, sinceText, stateText } from '../public/widgets/uptime-core.js';
import { humidityText, rainAlertText, shortDaysText, todayText, windText } from '../public/widgets/weather-core.js';
import { formatBps, weatherInfo } from '../public/widgets/weather-codes.js';
import { formatClock } from '../public/widgets/time-core.js';
import { waterFace } from '../public/widgets/water-core.js';
import { cityView, diffText } from '../public/widgets/worldclock-core.js';
import { chartLabel, perfFace } from '../public/widgets/perf-core.js';

function inEnglish(run: () => void) {
  setDictionary(en);
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => 'en' }, configurable: true });
  try {
    run();
  } finally {
    setDictionary({});
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
}

test('contagem e feriado saem em inglês', () => {
  inEnglish(() => {
    assert.deepEqual(countdownText(0), { value: 'Today', sub: '' });
    assert.deepEqual(countdownText(1), { value: '1', sub: 'day' });
    assert.deepEqual(countdownText(-3), { value: '3', sub: 'days ago' });
    assert.deepEqual(countdownText(null), { value: '--', sub: 'pick a date' });
    assert.equal(nextHolidayText({ name: 'Christmas', days: 1 }), 'Next holiday: Christmas, in 1 day');
    assert.equal(nextHolidayText({ name: 'Christmas', days: 0 }), 'Next holiday: Christmas, today');
  });
});

test('calendário usa nomes do Intl em inglês', () => {
  inEnglish(() => {
    assert.equal(weekdayNames()[0], 'Sunday');
    assert.equal(monthNames()[11], 'December');
    assert.deepEqual(calendarFace(new Date(2026, 0, 2)), { value: '2', sub: 'Fri, Jan' });
  });
});

test('hábitos, nota e data da cotação saem em inglês', () => {
  inEnglish(() => {
    assert.equal(habitsFace([], '2026-01-02').value, 'Tap to create');
    assert.equal(streakText(0), 'no streak');
    assert.equal(streakText(4), '4 days in a row');
    assert.deepEqual(dayName('2026-01-02'), { letter: 'F', label: 'Fri 01/02' });
    assert.equal(noteFace(''), 'Tap to write');
    assert.equal(quoteDateText('2026-12-24'), 'Rate on 12/24');
    assert.equal(formatBytes(1536), '1.5 KB');
  });
});

test('contador sem nome mostra o padrão traduzido, sem mudar o que é salvo', () => {
  inEnglish(() => {
    assert.equal(counterFace(undefined).name, 'Counter');
    assert.equal(counterFace({ name: 'Mortes' }).name, 'Mortes');
    assert.equal(withChanges({}, {}).name, 'Contador');
  });
});

test('bomba do CS2 sai em inglês com o tempo do momento', () => {
  inEnglish(() => {
    const now = Date.UTC(2026, 0, 2, 12, 0, 0);
    const status = readBombStatus({ blowAt: now + 30_000, defuseAt: null, counter: false, kit: false }, now);
    assert.equal(status.label, 'Free without kit');
    assert.equal(status.detail, 'start within 20s');
    assert.equal(status.headline, 'You can defuse it even without a kit. Start within 20s.');
  });
});

test('lembretes, placar, tarefas e água saem em inglês, sem mudar o que é salvo', () => {
  inEnglish(() => {
    const now = new Date(2026, 11, 23, 10, 0);
    const daily = (time: string, text: string) => ({ id: 'a', text, time, repeat: 'daily' as const, date: '2026-12-20' });
    assert.equal(repeatLabel('once'), 'Once');
    assert.equal(whenText(daily('14:30', 'Remédio'), now), 'today at 14:30');
    assert.equal(whenText(daily('08:00', 'Remédio'), now), 'tomorrow at 08:00');
    assert.deepEqual(remindersFace([daily('08:00', 'Remédio')], now), { value: 'tomorrow 08:00', sub: 'Remédio' });
    assert.deepEqual(remindersFace([], now), { value: 'No reminders', sub: 'Reminders' });

    const names = { players: [{ id: 'a', name: 'Jogador 1', points: 3 }, { id: 'b', name: 'Ana', points: 2 }] };
    assert.deepEqual(scoreFace(names), { value: '3 x 2', sub: 'Player 1 x Ana' });
    assert.deepEqual(scoreFace({ players: [{ id: 'a', name: 'Jogador 1', points: 1 }, { id: 'b', name: 'Jogador 2', points: 1 }, { id: 'c', name: 'Ana', points: 0 }] }), { value: 'Tie', sub: '1 point' });
    assert.equal(pointsText(4), '4 points');
    assert.deepEqual(todoFace([]), { value: '0', sub: 'no tasks' });
    assert.deepEqual(todoFace([{ id: 'a', text: 'Pagar', done: true }]), { value: '✓', sub: 'all done' });
    assert.deepEqual(waterFace({ goal: 8, day: '2026-01-02', count: 3 }, '2026-01-02'), {
      count: 3,
      goal: 8,
      value: '3',
      sub: 'of 8',
      percent: 38,
      reached: false,
    });
  });
});

test('tempo do site, clima, cidades e desempenho saem em inglês', () => {
  inEnglish(() => {
    assert.equal(stateText('down'), 'Down');
    assert.equal(detailText({ state: 'error', code: 500 }), 'Error 500');
    assert.equal(sinceText(0, 180_000), '3 min ago');
    assert.equal(humidityText(60), 'Humidity 60%');
    assert.equal(windText(12), 'Wind 12 km/h');
    assert.equal(todayText({ max: 20, min: 10 }), 'Today: 20° / 10°');
    assert.equal(shortDaysText({ max: 20, min: 10 }, { max: 22, min: 12 }), 'Today 20/10° · Tomorrow 22/12°');
    assert.equal(rainAlertText([{ time: '15:00', rain: 70 }]), 'Rain around 15:00 (70%)');
    assert.equal(weatherInfo(63).label, 'rain');
    assert.equal(diffText(0), 'same time');
    assert.equal(cityView(new Date(Date.UTC(2026, 0, 2, 12)), 'Europe/Lisbon', 'America/Sao_Paulo')?.name, 'Lisbon');
    assert.equal(chartLabel('Processor', []), 'Processor: no history yet');
    assert.deepEqual(perfFace({ cpuPercent: 42.5 }, 'cpu'), { value: '42.5%', sub: 'Processor', percent: 42.5, low: false });
  });
});

test('velocidade da rede e décimos do cronômetro usam ponto em inglês', () => {
  inEnglish(() => {
    assert.equal(formatBps(1536 * 1024), '1.5 MB/s');
    assert.equal(formatClock(1500, { tenths: true }), '00:01.5');
  });
});
