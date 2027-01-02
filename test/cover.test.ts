import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverStore, type CoverLoad } from '../src/lib/cover.js';

const picture: CoverLoad = { mime: 'image/jpeg', base64: Buffer.from('foto').toString('base64') };

test('sem capa não fica guardado: o próximo pedido do mesmo som pergunta de novo', async () => {
  const answers: CoverLoad[] = [{ mime: null }, picture];
  let calls = 0;
  const cover = coverStore(async () => answers[calls++]);
  assert.equal(await cover('Musica|Artista'), null);
  const found = await cover('Musica|Artista');
  assert.equal(found?.mime, 'image/jpeg');
  assert.equal(found?.bytes.toString(), 'foto');
  assert.equal(calls, 2);
});

test('capa achada não chama load de novo para o mesmo som', async () => {
  let calls = 0;
  const cover = coverStore(async () => {
    calls++;
    return picture;
  });
  await cover('Musica|Artista');
  await cover('Musica|Artista');
  await cover('Musica|Artista');
  assert.equal(calls, 1);
});

test('som novo chama load de novo e só guarda o último', async () => {
  let calls = 0;
  const cover = coverStore(async () => {
    calls++;
    return picture;
  });
  await cover('Musica|Artista');
  await cover('Outra|Artista');
  await cover('Musica|Artista');
  assert.equal(calls, 3);
});

test('erro do load vira exceção e o próximo pedido pergunta de novo', async () => {
  const answers: CoverLoad[] = [{ error: 'powershell falhou' }, picture];
  let calls = 0;
  const cover = coverStore(async () => answers[calls++]);
  await assert.rejects(cover('Musica|Artista'), { message: 'powershell falhou' });
  assert.equal((await cover('Musica|Artista'))?.mime, 'image/jpeg');
  assert.equal(calls, 2);
});
