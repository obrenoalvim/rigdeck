import test from 'node:test';
import assert from 'node:assert/strict';
import { dismissalOf, isBrowser, mergeSources, parseBadge, parseToast, pendingSources, runningBadges, siteName, titleCount, titleDetail, updateDismissals } from '../src/lib/notifications.js';
import { countText, currentApp, hasNews, ROTATE_MS } from '../public/widgets/notifications-core.js';

test('parseBadge: numero, simbolo sem numero e vazio', () => {
  assert.equal(parseBadge('<badge value="3"/>'), 3);
  assert.equal(parseBadge('<badge value="newMessage"/>'), null);
  assert.equal(parseBadge('<badge value="none"/>'), 0);
  assert.equal(parseBadge('<badge/>'), 0);
});

test('parseToast: entidade numerica fora do Unicode nao derruba a leitura do aviso', () => {
  assert.equal(parseToast('<toast><visual><binding><text>Oi &#x110000; tudo</text></binding></visual></toast>').title, 'Oi &#x110000; tudo');
});

test('titleCount: so conta numero no comeco do titulo', () => {
  assert.equal(titleCount('(3) WhatsApp'), 3);
  assert.equal(titleCount('(99+) Feed | LinkedIn'), 99);
  assert.equal(titleCount('Relatorio (2) final'), 0);
});

test('siteName: tira contador, navegador e o nome da conversa', () => {
  assert.equal(siteName('(1) Chat | Fulano | Microsoft Teams - Brave'), 'Microsoft Teams');
  assert.equal(siteName('(3) WhatsApp - Google Chrome'), 'WhatsApp');
  assert.equal(siteName('(5) Um video - YouTube - Brave'), 'YouTube');
  assert.equal(siteName('(2) Home / X'), 'X');
});

test('titleDetail mostra a conversa sem repetir o nome do app', () => {
  assert.equal(titleDetail('(1) Chat | Fulano | Microsoft Teams - Brave', 'Microsoft Teams'), 'Chat · Fulano');
  assert.equal(titleDetail('(3) WhatsApp - Brave', 'WhatsApp'), '');
});

test('parseToast separa titulo, texto, site e cabecalho', () => {
  assert.deepEqual(
    parseToast(
      '<toast><visual><binding template="ToastGeneric"><text>Fulano</text><text>oi &amp; tchau &#x1F600;</text><text placement="attribution">teams.microsoft.com</text></binding></visual></toast>'
    ),
    { title: 'Fulano', body: 'oi & tchau \u{1F600}', header: '', site: 'teams.microsoft.com' }
  );
  assert.deepEqual(
    parseToast('<toast><visual><binding><text id="1">Aviso</text><text/><text id="2">Corpo</text></binding></visual><header id="x" title="Windows Security"/></toast>'),
    { title: 'Aviso', body: 'Corpo', header: 'Windows Security', site: '' }
  );
});

test('isBrowser reconhece pelo executavel', () => {
  assert.ok(isBrowser('C:\\Program Files\\Brave\\brave.exe'));
  assert.ok(!isBrowser('C:\\Apps\\Discord.exe'));
  assert.ok(!isBrowser(null));
});

test('runningBadges descarta selo zerado e selo velho de app fechado', () => {
  const badges = [
    { appId: 'MSTeams_abc!MSTeams', count: 1 },
    { appId: 'WhatsApp_xyz!App', count: 2 },
    { appId: 'Mail_xyz!App', count: 0 },
    { appId: 'Classico', count: null },
  ];
  assert.deepEqual(
    runningBadges(badges, ['whatsapp_XYZ', 'Mail_xyz']).map((b) => b.appId),
    ['WhatsApp_xyz!App', 'Classico']
  );
});

test('mergeSources junta o mesmo app, fica com a maior contagem e guarda a janela', () => {
  const merged = mergeSources([
    { name: 'WhatsApp', count: 2, appId: 'w!App', messages: [{ title: 'velha', body: '', at: 1 }] },
    { name: 'WhatsApp', count: 5, hwnd: 10, messages: [{ title: 'nova', body: '', at: 2 }] },
    { name: 'Discord', count: null, hwnd: 20, messages: [] },
  ]);
  assert.deepEqual(
    merged.map((m) => [m.id, m.count, m.hwnd, m.appId]),
    [
      ['discord', null, 20, undefined],
      ['whatsapp', 5, 10, 'w!App'],
    ]
  );
  assert.deepEqual(merged[1].messages.map((m) => m.title), ['nova', 'velha']);
});

test('aviso fechado some e so volta com algo novo', () => {
  const teams = (count: number | null) => ({ id: 'teams', name: 'Teams', count, messages: [{ title: 'Chat', body: '', at: null }] });
  const closed = { teams: dismissalOf(teams(4), 0) };
  assert.equal(pendingSources([teams(4)], {}).length, 1);
  assert.equal(pendingSources([teams(4)], closed).length, 0);
  assert.equal(pendingSources([teams(3)], closed).length, 0);
  assert.equal(pendingSources([teams(5)], closed)[0].count, 5);
  const afterReading = updateDismissals(closed, [teams(1)], 1000);
  assert.equal(pendingSources([teams(2)], afterReading).length, 1);
});

test('mensagem fechada nao volta, mensagem mais nova aparece sozinha', () => {
  const old = { title: 'velha', body: '', at: 100 };
  const source = { id: 'w', name: 'W', count: null, messages: [old] };
  const closed = { w: dismissalOf(source, 0) };
  assert.equal(pendingSources([source], closed).length, 0);
  const [again] = pendingSources([{ ...source, messages: [{ title: 'nova', body: '', at: 200 }, old] }], closed);
  assert.deepEqual([again.count, again.messages.map((m) => m.title)], [1, ['nova']]);
});

test('janela piscando fechada continua fechada; fechamento vence depois que o app para de avisar', () => {
  const flash = { id: 'd', name: 'D', count: null, messages: [] };
  const closed = { d: dismissalOf(flash, 0) };
  assert.equal(pendingSources([flash], closed).length, 0);
  assert.ok(updateDismissals(closed, [], 5000).d);
  assert.deepEqual(updateDismissals(closed, [], 20000), {});
});

test('currentApp alterna entre os apps', () => {
  const apps = [{ id: 'a' }, { id: 'b' }];
  assert.equal(currentApp(apps, 0).id, 'a');
  assert.equal(currentApp(apps, ROTATE_MS).id, 'b');
  assert.equal(currentApp(apps, ROTATE_MS * 2).id, 'a');
  assert.equal(currentApp([], 0), null);
});

test('hasNews: app novo ou contagem maior avisa, contagem menor nao', () => {
  assert.ok(hasNews([], [{ id: 'a', count: null }]));
  assert.ok(hasNews([{ id: 'a', count: 1 }], [{ id: 'a', count: 2 }]));
  assert.ok(!hasNews([{ id: 'a', count: 2 }], [{ id: 'a', count: 1 }]));
  assert.ok(!hasNews([{ id: 'a', count: 2 }], []));
});

test('countText limita em 99+', () => {
  assert.equal(countText(100), '99+');
  assert.equal(countText(7), '7');
  assert.equal(countText(null), '');
});
