import test from 'node:test';
import assert from 'node:assert/strict';
import { decideShortcut, shortcutView, shortcutsOf } from '../src/lib/shortcuts.js';
import { createLatestGate, sameView } from '../public/widgets/shortcuts-core.js';

const PROCESSES = ['chrome', 'msedge', 'brave', 'firefox', 'code', 'explorer', 'notepad'];
const FORBIDDEN_KEYS = ['%{F4}', '^q', '^{DEL}', '{DEL}', '^+{ESC}', '#l'];

test('programas do navegador, do VS Code e do explorador têm a lista certa', () => {
  assert.ok(shortcutsOf('chrome').some((s) => s.id === 'nova-aba'));
  assert.deepEqual(shortcutsOf('msedge'), shortcutsOf('chrome'));
  assert.ok(shortcutsOf('code').some((s) => s.id === 'paleta-comandos'));
  assert.ok(shortcutsOf('explorer').some((s) => s.id === 'renomear'));
});

test('programa sem grupo próprio recebe a lista geral', () => {
  assert.deepEqual(shortcutsOf('notepad').map((s) => s.id), ['copiar', 'colar', 'desfazer', 'refazer', 'salvar', 'selecionar-tudo']);
});

test('nome com maiúsculas e .exe acha o mesmo grupo', () => {
  assert.deepEqual(shortcutsOf('CHROME.exe'), shortcutsOf('chrome'));
  assert.deepEqual(shortcutsOf('Code.EXE'), shortcutsOf('code'));
});

test('nenhum atalho fecha o programa inteiro, desliga, suspende ou apaga arquivo', () => {
  for (const name of PROCESSES) {
    for (const shortcut of shortcutsOf(name)) {
      assert.ok(!FORBIDDEN_KEYS.includes(shortcut.keys), `${name}: ${shortcut.id}`);
    }
  }
});

test('a lista de um programa aberto mostra o nome e os itens, sem programa em foco mostra a geral', () => {
  assert.deepEqual(shortcutView('Code.exe').processName, 'code');
  assert.deepEqual(shortcutView(null), { processName: null, items: shortcutsOf('notepad').map(({ id, label }) => ({ id, label })) });
});

test('envia a tecla do programa certo quando o foco continua nele', () => {
  assert.deepEqual(decideShortcut({ processName: 'chrome.exe', id: 'nova-aba' }, 'chrome'), { ok: true, keys: '^t' });
  assert.deepEqual(decideShortcut({ processName: 'CHROME', id: 'nova-aba' }, 'chrome'), { ok: true, keys: '^t' });
});

test('id que existe só em outro programa é recusado com 400', () => {
  assert.deepEqual(decideShortcut({ processName: 'chrome', id: 'copiar' }, 'chrome'), {
    ok: false,
    status: 400,
    error: 'atalho desconhecido para este programa',
  });
});

test('corpo inválido é recusado com 400 antes de qualquer tecla', () => {
  const bodies = [null, undefined, 'chrome', {}, { processName: 'chrome' }, { id: 'nova-aba' }, { processName: 42, id: 'nova-aba' }, { processName: 'a'.repeat(201), id: 'nova-aba' }];
  for (const body of bodies) {
    assert.deepEqual(decideShortcut(body, 'chrome'), { ok: false, status: 400, error: 'atalho inválido' }, String(body));
  }
});

test('se o foco mudou, ou não há programa em foco, devolve 409 sem tecla', () => {
  const body = { processName: 'chrome', id: 'nova-aba' };
  for (const focused of ['msedge', 'code', null]) {
    const decision = decideShortcut(body, focused);
    assert.equal(decision.ok, false, String(focused));
    assert.equal(decision.ok === false && decision.status, 409, String(focused));
    assert.ok(!('keys' in decision), String(focused));
  }
});

test('o painel só redesenha quando a lista muda', () => {
  const view = shortcutView('chrome');
  assert.equal(sameView(view, shortcutView('chrome')), true);
  assert.equal(sameView(view, shortcutView('code')), false);
  assert.equal(sameView(view, null), false);
  assert.equal(sameView(null, null), false);
});

test('uma leitura antiga que chega depois da mais nova é descartada', () => {
  const gate = createLatestGate();
  const first = gate.issue();
  const second = gate.issue();
  assert.equal(gate.accept(second), true);
  assert.equal(gate.accept(first), false);
  const third = gate.issue();
  assert.equal(gate.accept(third), true);
});
