import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhotoStore, DIM_DEFAULT, dimLevel, fitSize, photoAllowed } from '../public/background-core.js';

test('foto no retrato e na paisagem cabe no lado maior de 1920 px, sem perder a proporção', () => {
  assert.deepEqual(fitSize(3840, 2160), { width: 1920, height: 1080 });
  assert.deepEqual(fitSize(2160, 3840), { width: 1080, height: 1920 });
  assert.deepEqual(fitSize(4000, 3000), { width: 1920, height: 1440 });
});

test('foto menor que o limite não é ampliada, e a 1x1 continua 1x1', () => {
  assert.deepEqual(fitSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitSize(1080, 1920), { width: 1080, height: 1920 });
  assert.deepEqual(fitSize(1, 1), { width: 1, height: 1 });
});

test('nível de escurecer usa o padrão quando vazio ou inválido e fica entre 0 e 90', () => {
  assert.equal(DIM_DEFAULT, 55);
  assert.equal(dimLevel(null), 55);
  assert.equal(dimLevel(''), 55);
  assert.equal(dimLevel('abc'), 55);
  assert.equal(dimLevel(NaN), 55);
  assert.equal(dimLevel(-10), 0);
  assert.equal(dimLevel(120), 90);
  assert.equal(dimLevel('30'), 30);
  assert.equal(dimLevel(33.6), 34);
});

test('tema Alto contraste não mostra a foto', () => {
  assert.equal(photoAllowed('contraste'), false);
  assert.equal(photoAllowed('padrao'), true);
  assert.equal(photoAllowed('papel'), true);
});

function falso(inicial?: string) {
  const dados = new Map<string, unknown>();
  if (inicial !== undefined) dados.set('foto', inicial);
  return {
    dados,
    get: async (chave: string) => dados.get(chave),
    put: async (chave: string, valor: unknown) => {
      if (valor === 'falha') throw new Error('sem espaço');
      dados.set(chave, valor);
    },
    delete: async (chave: string) => {
      dados.delete(chave);
    },
  };
}

test('guarda, troca e tira a foto no armazenamento', async () => {
  const db = falso();
  const loja = createPhotoStore(db);
  assert.equal(await loja.load(), null);
  await loja.save('antiga');
  assert.equal(await loja.load(), 'antiga');
  await loja.save('nova');
  assert.equal(await loja.load(), 'nova');
  await loja.remove();
  assert.equal(await loja.load(), null);
  assert.equal(db.dados.size, 0);
});

test('falha ao guardar mantém a foto anterior', async () => {
  const loja = createPhotoStore(falso('antiga'));
  await assert.rejects(loja.save('falha'), /sem espaço/);
  assert.equal(await loja.load(), 'antiga');
});
