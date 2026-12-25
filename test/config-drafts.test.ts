import test from 'node:test';
import assert from 'node:assert';
import { savable, keepDrafts } from '../public/config/drafts.js';

const filled = { type: 'key', key: 'F11' };
const blank = { type: 'text', text: '' };

test('savable tira o passo de texto ainda vazio e mantém o resto', () => {
  assert.deepStrictEqual(savable({ name: 'a', steps: [filled, blank], doubleSteps: [blank] }), {
    name: 'a',
    steps: [filled],
    doubleSteps: [],
  });
  assert.deepStrictEqual(savable({ name: 'a' }), { name: 'a' });
});

test('savable trata o passo de fechar sem processo conhecido como rascunho', () => {
  const vazio = { type: 'close', target: '', processName: '' };
  const uri = { type: 'close', target: 'com.epicgames.launcher://apps/jogo', processName: '' };
  const porNome = { type: 'close', target: '', processName: 'chrome' };
  const porExe = { type: 'close', target: 'C:\\Jogos\\Jogo.exe', processName: '' };
  assert.deepStrictEqual(savable({ steps: [vazio, porNome], doubleSteps: [uri, porExe] }), {
    steps: [porNome],
    doubleSteps: [porExe],
  });
});

test('savable trata o passo de fechar só com espaços como rascunho, e aceita .exe com espaço sobrando', () => {
  const espacos = { type: 'close', target: '', processName: '   ' };
  const porExe = { type: 'close', target: 'C:\\Jogos\\Jogo.exe ', processName: '' };
  assert.deepStrictEqual(savable({ steps: [espacos, porExe] }), { steps: [porExe] });
});

test('savable trata o passo de som sem nada para fazer como rascunho', () => {
  const vazio = { type: 'audio', target: 'master' };
  const volume = { type: 'audio', target: 'master', volume: 50 };
  const mudo = { type: 'audio', target: 'mic', muted: false };
  assert.deepStrictEqual(savable({ steps: [vazio, volume], doubleSteps: [vazio, mudo] }), {
    steps: [volume],
    doubleSteps: [mudo],
  });
});

test('passo de ligar outro PC sem MAC é rascunho: savable o remove e keepDrafts o mantém', () => {
  const vazio = { type: 'wake', mac: '' };
  const pronto = { type: 'wake', mac: 'AA:BB:CC:DD:EE:FF' };
  assert.deepStrictEqual(savable({ steps: [vazio, pronto], doubleSteps: [vazio] }), {
    steps: [pronto],
    doubleSteps: [],
  });
  assert.deepStrictEqual(keepDrafts([{ id: '1', steps: [pronto] }], [{ id: '1', steps: [vazio, pronto] }]), [
    { id: '1', steps: [vazio, pronto] },
  ]);
});

test('passo trocar de perfil sem perfil é rascunho e não vai ao servidor', () => {
  const vazio = { type: 'profile', profileId: '' };
  const pronto = { type: 'profile', profileId: 'abcdef12' };
  assert.deepStrictEqual(savable({ steps: [vazio, pronto] }), { steps: [pronto] });
});

test('passo Webhook sem endereço é rascunho e o com endereço vai ao servidor', () => {
  const vazio = { type: 'http', url: '', method: 'GET' };
  const pronto = { type: 'http', url: 'https://exemplo.com', method: 'GET' };
  assert.deepStrictEqual(savable({ steps: [vazio, pronto], doubleSteps: [vazio] }), {
    steps: [pronto],
    doubleSteps: [],
  });
});

test('keepDrafts preserva o passo vazio depois de recarregar do servidor', () => {
  const local = [{ id: '1', steps: [filled, blank] }];
  const server = [{ id: '1', steps: [filled] }, { id: '2', steps: [filled] }];
  assert.deepStrictEqual(keepDrafts(server, local), [{ id: '1', steps: [filled, blank] }, { id: '2', steps: [filled] }]);
});
