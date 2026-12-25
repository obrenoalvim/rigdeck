import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dateLocale, lang, langFrom, setDictionary, t } from '../public/i18n.js';

function withStorage(storage: unknown, run: () => void) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
}

const storageWith = (value: string | null) => ({ getItem: () => value });

test('sem tradução, t devolve o próprio texto em português', () => {
  setDictionary({});
  assert.equal(t('Perfis'), 'Perfis');
});

test('com tradução, t usa o dicionário', () => {
  setDictionary({ Perfis: 'Profiles' });
  assert.equal(t('Perfis'), 'Profiles');
  setDictionary({});
});

test('t troca {nome} pelo valor, com número e texto', () => {
  setDictionary({});
  assert.equal(t('Apagar o perfil {nome}', { nome: 'Jogos' }), 'Apagar o perfil Jogos');
  assert.equal(t('Página {atual} de {total}', { atual: 2, total: 5 }), 'Página 2 de 5');
});

test('valor que contém {} ou {nome} não é trocado de novo', () => {
  setDictionary({});
  assert.equal(t('Preset "{nome}" salvo.', { nome: '{total}' }), 'Preset "{total}" salvo.');
  assert.equal(t('Preset "{nome}" salvo.', { nome: '{}' }), 'Preset "{}" salvo.');
});

test('{nome} sem valor informado fica como está', () => {
  setDictionary({});
  assert.equal(t('Erro: {erro}'), 'Erro: {erro}');
});

test('o valor entra na tradução mesmo quando ela tem {nome}', () => {
  setDictionary({ 'Erro: {erro}': 'Error: {erro}' });
  assert.equal(t('Erro: {erro}', { erro: 'falhou' }), 'Error: falhou');
  setDictionary({});
});

test('langFrom usa a escolha salva e, sem escolha, o idioma principal do navegador', () => {
  assert.equal(langFrom('en', 'pt-BR'), 'en');
  assert.equal(langFrom('pt', 'en-US'), 'pt');
  assert.equal(langFrom(null, 'pt-BR'), 'pt');
  assert.equal(langFrom('auto', 'PT-pt'), 'pt');
  assert.equal(langFrom(null, 'en-US'), 'en');
  assert.equal(langFrom('fr', 'de-DE'), 'en');
  assert.equal(langFrom(null, undefined), 'en');
});

test('lang lê a escolha salva em rigdeck.lang', () => {
  withStorage(storageWith('en'), () => assert.equal(lang(), 'en'));
  withStorage(storageWith('pt'), () => assert.equal(lang(), 'pt'));
});

test('dateLocale acompanha o idioma', () => {
  withStorage(storageWith('en'), () => assert.equal(dateLocale(), 'en-US'));
  withStorage(storageWith('pt'), () => assert.equal(dateLocale(), 'pt-BR'));
});

test('na abertura, aparelho que já usava o RigDeck fica em português e aparelho novo segue o navegador', () => {
  for (const page of ['index.html', 'config/index.html']) {
    const script = /<script>(try\{.*?)<\/script>/s.exec(readFileSync(new URL(`../public/${page}`, import.meta.url), 'utf8'))![1];
    const open = (saved: Record<string, string>, language: string) => {
      const storage = Object.create({
        getItem(this: Record<string, string>, key: string) { return this[key] ?? null; },
        setItem(this: Record<string, string>, key: string, value: string) { this[key] = value; },
      });
      Object.assign(storage, saved);
      const root = { dataset: {}, style: { setProperty() {} }, lang: 'pt-br' };
      new Function('localStorage', 'navigator', 'document', 'matchMedia', script)(storage, { language }, { documentElement: root }, () => ({ matches: false }));
      return [storage['rigdeck.lang'], root.lang];
    };
    assert.deepEqual(open({ 'rigdeck.theme': 'padrao' }, 'en-US'), ['pt', 'pt-br']);
    assert.deepEqual(open({}, 'en-US'), ['auto', 'en']);
    assert.deepEqual(open({ 'rigdeck.theme': 'padrao', 'rigdeck.lang': 'auto' }, 'en-US'), ['auto', 'en']);
    assert.deepEqual(open({}, 'pt-BR'), ['auto', 'pt-br']);
  }
});
