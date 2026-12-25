import { t } from '../i18n.js';
import { registerWidget } from './registry.js';
import { calendarFace, dateKey, holidaysOfMonth, monthNames, monthWeeks, nextHoliday, nextHolidayText, weekdayNames } from './calendar-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
const setText = (node, text) => {
  if (node.textContent !== text) node.textContent = text;
};

function paint(face) {
  if (!face.firstElementChild) face.append(el('span', 'widget-value'), el('span', 'widget-sub'));
  const [valueNode, subNode] = face.children;
  const view = calendarFace(new Date());
  setText(valueNode, view.value);
  setText(subNode, view.sub);
}

function openCalendarPanel(host) {
  host.classList.add('widget-col');
  const start = new Date();
  const view = { year: start.getFullYear(), month: start.getMonth() };

  const head = el('div', 'cal-head');
  const prev = el('button', 'btn-ghost cal-nav', '‹');
  prev.type = 'button';
  prev.setAttribute('aria-label', t('Mês anterior'));
  const title = el('span', 'cal-title');
  title.setAttribute('aria-live', 'polite');
  const next = el('button', 'btn-ghost cal-nav', '›');
  next.type = 'button';
  next.setAttribute('aria-label', t('Próximo mês'));
  head.append(prev, title, next);

  const todayBtn = el('button', 'btn-ghost cal-today', t('HOJE'));
  todayBtn.type = 'button';

  const table = el('table', 'cal-grid');
  const thead = el('thead');
  const headRow = el('tr');
  for (const name of weekdayNames()) {
    const th = el('th');
    th.scope = 'col';
    const abbr = el('abbr', '', name.slice(0, 3));
    abbr.title = name;
    th.append(abbr);
    headRow.append(th);
  }
  thead.append(headRow);
  const body = el('tbody');
  table.append(thead, body);

  const list = el('ul', 'cal-holidays');
  const upcoming = el('div', 'widget-sub');
  host.append(head, todayBtn, table, list, upcoming);

  const repaint = () => {
    const today = new Date();
    const { year, month } = view;
    const name = monthNames()[month];
    setText(title, t('{mes} de {ano}', { mes: `${name[0].toUpperCase()}${name.slice(1)}`, ano: year }));
    todayBtn.disabled = year === today.getFullYear() && month === today.getMonth();

    const todayKey = dateKey(today);
    const holidays = holidaysOfMonth(year, month);
    const holidayKeys = new Set(holidays.map((h) => h.key));
    body.replaceChildren(
      ...monthWeeks(year, month).map((week) => {
        const row = el('tr');
        row.append(
          ...week.map((day) => {
            const cell = el('td');
            if (day) {
              cell.textContent = String(day.getDate());
              const key = dateKey(day);
              if (holidayKeys.has(key)) {
                cell.className = 'cal-holiday';
                cell.append(el('span', 'cal-dot'));
              }
              if (key === todayKey) cell.setAttribute('aria-current', 'date');
            }
            return cell;
          })
        );
        return row;
      })
    );

    list.replaceChildren(...holidays.map((h) => el('li', '', `${Number(h.key.slice(8))} · ${h.name}`)));
    setText(upcoming, nextHolidayText(nextHoliday(today)));
  };

  const shift = (delta) => {
    const moved = new Date(view.year, view.month + delta, 1);
    view.year = moved.getFullYear();
    view.month = moved.getMonth();
    repaint();
  };
  prev.onclick = () => shift(-1);
  next.onclick = () => shift(1);
  todayBtn.onclick = () => {
    const now = new Date();
    view.year = now.getFullYear();
    view.month = now.getMonth();
    repaint();
  };

  repaint();
}

registerWidget({
  type: 'calendar',
  label: 'Calendário',
  icon: '🗓️',
  category: 'Tempo',
  description: 'Dia de hoje, com o mês e os feriados do Brasil',
  renderTile: paint,
  tick: paint,
  openPanel: openCalendarPanel,
});
