import { test } from 'node:test';
import assert from 'node:assert/strict';

test('painéis de servidores e bateria não leem com a página escondida', async () => {
  let hidden = false;
  const node: any = new Proxy(function () {}, {
    get: (_, key) => {
      if (key === 'hidden') return hidden;
      if (key === 'querySelectorAll') return () => [];
      if (key === Symbol.toPrimitive) return () => '';
      return key === 'then' || key === 'fonts' ? undefined : node;
    },
    apply: () => node,
    construct: () => node,
    set: () => true,
  });
  const timers: { fn: () => unknown; ms: number }[] = [];
  const paths: string[] = [];
  Object.assign(globalThis, {
    document: node,
    window: node,
    location: node,
    matchMedia: () => node,
    localStorage: node,
    setInterval: (fn: () => unknown, ms: number) => timers.push({ fn, ms }),
    clearInterval: () => {},
    fetch: async (url: string) => {
      paths.push(url);
      return { ok: true, status: 200, json: async () => ({ servers: [], devices: [], at: 0 }) };
    },
  });
  const grid: string = '../public/grid.js';
  await import(grid);
  const registry: string = '../public/widgets/registry.js';
  const { WIDGETS } = await import(registry);

  for (const [type, url] of [['servers', '/api/widgets/servers'], ['battery', '/api/widgets/battery']]) {
    hidden = false;
    timers.length = 0;
    WIDGETS.get(type).openPanel(node, { id: 'p', widget: { type } });
    const [{ fn }] = timers;
    const reads = () => paths.filter((path) => path === url).length;

    hidden = true;
    const before = reads();
    await fn();
    assert.equal(reads(), before, `${type} leu com a página escondida`);

    hidden = false;
    await fn();
    assert.equal(reads(), before + 1, `${type} não leu com a página visível`);
  }
});
