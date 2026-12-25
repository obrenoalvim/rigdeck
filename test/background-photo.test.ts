import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

type Entry = { run: () => void };

function fakeIndexedDB({ quota = false, manual = false } = {}) {
  const rows = new Map<string, unknown>();
  const pending: Entry[] = [];
  const db = {
    close() {},
    createObjectStore() {},
    transaction() {
      const tx: Record<string, unknown> = { error: null };
      const store = {
        get: (key: string) => {
          const value = rows.get(key);
          return request(() => value);
        },
        put: (value: unknown, key: string) =>
          request(() => {
            if (quota) throw Object.assign(new Error('cheio'), { name: 'QuotaExceededError' });
            rows.set(key, value);
          }),
        delete: (key: string) => request(() => rows.delete(key)),
      };
      tx.objectStore = () => store;
      const request = (op: () => unknown) => {
        const req: Record<string, unknown> = {};
        const run = () => {
          try {
            req.result = op();
            setTimeout(() => (tx.oncomplete as () => void)?.(), 0);
          } catch (e) {
            req.error = e;
            (tx.onerror as (ev: unknown) => void)?.({ target: req });
            tx.error = e;
            (tx.onabort as () => void)?.();
          }
        };
        if (manual) pending.push({ run });
        else setTimeout(run, 0);
        return req;
      };
      return tx;
    },
  };
  const idb = {
    open() {
      const req: Record<string, unknown> = {};
      setTimeout(() => {
        req.result = db;
        (req.onupgradeneeded as () => void)?.();
        (req.onsuccess as () => void)?.();
      }, 0);
      return req;
    },
  };
  return { idb, rows, pending };
}

const originals = { indexedDB: globalThis.indexedDB, localStorage: globalThis.localStorage };

async function esperaLeituras(pending: Entry[], total: number) {
  while (pending.length < total) await new Promise((r) => setTimeout(r, 1));
}

beforeEach(() => {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} } as unknown as Storage;
});

afterEach(() => {
  globalThis.indexedDB = originals.indexedDB;
  globalThis.localStorage = originals.localStorage;
});

test('guardar foto com espaço cheio rejeita com QuotaExceededError, para a tela dizer falta de espaço', async () => {
  const { idb } = fakeIndexedDB({ quota: true });
  globalThis.indexedDB = idb as unknown as IDBFactory;
  const { photoStore } = await import('../public/background-store.js');
  await assert.rejects(photoStore.save({ id: 'a' }), { name: 'QuotaExceededError' });
});

test('trocar a foto duas vezes seguidas mostra a última, mesmo quando a leitura antiga chega depois', async () => {
  const fake = fakeIndexedDB({ manual: true });
  globalThis.indexedDB = fake.idb as unknown as IDBFactory;
  const revoked: string[] = [];
  const handlers: (() => unknown)[] = [];
  const style = new Map<string, string>();
  const layer = { hidden: true, style: { setProperty: (k: string, v: string) => style.set(k, v) } };
  Object.assign(globalThis, {
    document: { getElementById: () => layer },
    window: { addEventListener: (_: string, fn: () => unknown) => handlers.push(fn) },
    URL: Object.assign(URL, {
      createObjectURL: (blob: { id: string }) => `blob:${blob.id}`,
      revokeObjectURL: (url: string) => revoked.push(url),
    }),
  });
  fake.rows.set('foto', { id: 'antiga' });
  await import('../public/background.js');
  const primeira = handlers[0]();
  await esperaLeituras(fake.pending, 1);
  fake.rows.set('foto', { id: 'nova' });
  const segunda = handlers[0]();
  await esperaLeituras(fake.pending, 2);
  fake.pending[1].run();
  fake.pending[0].run();
  await Promise.all([primeira, segunda]);
  assert.equal(style.get('--photo'), 'url("blob:nova")');
  assert.ok(!revoked.includes('blob:nova'));
});

test('só a última foto escolhida é salva, mesmo quando a anterior termina de processar depois', async () => {
  const { createPhotoPicker } = await import('../public/background-core.js');
  const encoding = new Map<string, (blob: string) => void>();
  const saved: string[] = [];
  const picker = createPhotoPicker({
    encode: (file: string) => new Promise<string>((resolve) => encoding.set(file, resolve)),
    save: async (blob: string) => void saved.push(blob),
    onEncodeError: assert.fail,
    onSaveError: assert.fail,
    onSaved: () => {},
  });
  const enorme = picker.pick('enorme');
  const nova = picker.pick('nova');
  encoding.get('nova')!('nova');
  encoding.get('enorme')!('enorme');
  await Promise.all([enorme, nova]);
  assert.deepStrictEqual(saved, ['nova']);
  const tirada = picker.pick('tirada');
  picker.cancel();
  encoding.get('tirada')!('tirada');
  await tirada;
  assert.deepStrictEqual(saved, ['nova']);
});
