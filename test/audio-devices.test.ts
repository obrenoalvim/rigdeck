import test from 'node:test';
import assert from 'node:assert';
import { parseDevices } from '../src/lib/audio-devices.js';

test('normaliza render objeto unico e capture null em arrays', () => {
  const out = parseDevices('{"render":{"id":"a","name":"Alto-falantes","default":true,"apo":false},"capture":null}');
  assert.deepStrictEqual(out, {
    render: [{ id: 'a', name: 'Alto-falantes', default: true, apo: false }],
    capture: [],
  });
});

test('render ordena padrao primeiro e depois por nome', () => {
  const out = parseDevices(
    JSON.stringify({
      render: [
        { id: 'b', name: 'Zeta', default: false },
        { id: 'c', name: 'Beta', default: false },
        { id: 'a', name: 'Alfa', default: true },
      ],
      capture: [{ id: 'm', name: 'Mic', default: true }],
    })
  );
  assert.deepStrictEqual(out.render.map((d) => d.id), ['a', 'c', 'b']);
  assert.deepStrictEqual(out.capture, [{ id: 'm', name: 'Mic', default: true }]);
});
