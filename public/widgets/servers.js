import { api, bodyText } from '../api.js';
import { showToast } from '../toast.js';
import { t } from '../i18n.js';
import { confirmDialog } from '../confirm.js';
import { registerWidget } from './registry.js';
import { PANEL_MS, SERVERS_MS, canOpenHere, openHereUrl, readingText, scopeText, serversFace } from './servers-core.js';

const el = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

function button(label, className, onClick) {
  const btn = el('button', className, label);
  btn.type = 'button';
  btn.onclick = onClick;
  return btn;
}

function paint(face, data) {
  if (!data) {
    face.replaceChildren(el('span', 'widget-sub', t('Consultando…')));
    return;
  }
  const shown = serversFace(data.servers);
  face.replaceChildren(el('span', 'widget-value', shown.value), el('span', 'widget-sub', shown.sub));
}

function openServersPanel(host) {
  host.classList.add('widget-col');
  let all = false;
  let deckIsLocal = false;
  let last = null;
  let painted = '';
  const toggle = button(t('Mostrar todas as portas'), 'btn-ghost servers-toggle', () => {
    all = !all;
    toggle.textContent = all ? t('Mostrar só os seus servidores') : t('Mostrar todas as portas');
    toggle.setAttribute('aria-pressed', String(all));
    refresh();
  });
  toggle.setAttribute('aria-pressed', 'false');
  const time = el('div', 'widget-sub');
  const list = el('div', 'servers-list');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', t('Servidores abertos'));
  host.append(toggle, time, list);

  const openRow = (server) => {
    const row = el('div', 'servers-row');
    const head = el('div', 'servers-head');
    head.append(el('span', 'servers-port', `:${server.port}`), el('span', 'servers-name', server.name));
    const actions = el('div', 'servers-actions');
    const names = { nome: server.name, porta: server.port };
    const action = (key, label, name, onClick, extra = '') => {
      const btn = button(label, `btn-ghost servers-action${extra}`, onClick);
      btn.setAttribute('aria-label', name);
      btn.dataset.key = `${server.pid}:${server.port}:${key}`;
      return btn;
    };
    actions.append(
      action('pc', t('Abrir no PC'), t('Abrir no PC {nome}, porta {porta}', names), () =>
        api('/widgets/servers/open-pc', { method: 'POST', body: JSON.stringify({ port: server.port }) })
          .then(() => showToast(t('Pedi pro PC abrir a porta {porta}.', { porta: server.port })))
          .catch((e) => showToast(t('Erro abrindo a porta {porta}: {erro}', { porta: server.port, erro: e.message }), false))
      )
    );
    if (canOpenHere(server, deckIsLocal)) {
      actions.append(
        action('here', t('Abrir aqui'), t('Abrir aqui {nome}, porta {porta}', names), () =>
          window.open(openHereUrl(location.hostname, server.port), '_blank', 'noopener')
        )
      );
    }
    if (server.closable) {
      actions.append(action('kill', t('Encerrar'), t('Encerrar {nome}, porta {porta}', names), () => kill(server), ' danger'));
    }
    row.append(head, el('span', 'servers-scope', scopeText(server.network)), actions);
    return row;
  };

  const paintAll = () => {
    if (!last) return;
    time.textContent = readingText(last.at, last.failed);
    const signature = JSON.stringify([last.servers, deckIsLocal]);
    if (signature === painted) return;
    painted = signature;
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    list.replaceChildren(
      ...(last.servers.length ? last.servers.map(openRow) : [el('div', 'widget-sub', t('Nenhum servidor aberto'))])
    );
    if (focused) ([...list.querySelectorAll('button')].find((btn) => btn.dataset.key === focused) ?? toggle).focus();
  };

  async function kill(server) {
    const name = server.name;
    const ok = await confirmDialog(t('Encerrar {nome} na porta {porta}? O programa fecha de vez.', { nome: name, porta: server.port }), {
      okLabel: t('Encerrar'),
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api('/widgets/servers/kill', {
        method: 'POST',
        body: JSON.stringify({ port: server.port, pid: server.pid, started: server.started }),
      });
      if (res.ok) showToast(t('{nome} encerrado.', { nome: name }));
      else showToast(res.error ? bodyText(res) : t('Não foi possível encerrar.'), false);
    } catch (e) {
      showToast(t('Erro encerrando {nome}: {erro}', { nome: name, erro: e.message }), false);
    }
    refresh();
  }

  const refresh = () => {
    if (document.hidden) return;
    return api(`/widgets/servers${all ? '?all=1' : ''}`)
      .then((view) => {
        last = view;
        paintAll();
      })
      .catch((e) => showToast(t('Erro lendo portas: {erro}', { erro: e.message }), false));
  };

  api('/client')
    .then((client) => {
      deckIsLocal = client.local === true;
      paintAll();
    })
    .catch(() => {});
  refresh();
  const timer = setInterval(refresh, PANEL_MS);
  return () => clearInterval(timer);
}

registerWidget({
  type: 'servers',
  label: 'Servidores locais',
  icon: '🖥️',
  category: 'Sistema',
  description: 'Servidores de desenvolvimento abertos no PC, com porta e botão para encerrar',
  poll: { ms: SERVERS_MS, fetch: () => api('/widgets/servers') },
  renderTile: paint,
  openPanel: openServersPanel,
});
