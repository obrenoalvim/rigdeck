import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import type dgram from 'node:dgram';
import { normalizeMac, magicPacket, broadcastAddresses, sendMagicPacket } from '../src/lib/executor.js';

test('aceita MAC com dois pontos, com traço ou sem separador, e devolve no formato com dois pontos em maiúsculas', () => {
  assert.equal(normalizeMac('aa:bb:cc:dd:ee:ff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(normalizeMac('AA-BB-CC-DD-EE-FF'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(normalizeMac('aabbccddeeff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(normalizeMac('  aa:bb:cc:dd:ee:ff  '), 'AA:BB:CC:DD:EE:FF');
});

test('recusa MAC incompleto, com caractere inválido, separadores misturados, endereço só de zeros ou só de F', () => {
  for (const ruim of ['', 'AA:BB:CC:DD:EE', 'AA:BB:CC:DD:EE:FG', 'AA:BB-CC:DD:EE:FF', 'AA:BB:CC:DD:EE:FF:00', '00:00:00:00:00:00', 'FF:FF:FF:FF:FF:FF']) {
    assert.equal(normalizeMac(ruim), null, ruim);
  }
});

test('pacote mágico tem 102 bytes: 6 de FF e o endereço repetido 16 vezes', () => {
  const pacote = magicPacket('AA:BB:CC:DD:EE:FF');
  assert.equal(pacote.length, 102);
  assert.deepEqual([...pacote.subarray(0, 6)], [0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  for (let i = 0; i < 16; i++) {
    assert.deepEqual([...pacote.subarray(6 + i * 6, 12 + i * 6)], [0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
  }
});

function rede(address: string, netmask: string, internal = false): os.NetworkInterfaceInfo {
  return { address, netmask, family: 'IPv4', internal, mac: '00:00:00:00:00:00', cidr: `${address}/24` } as os.NetworkInterfaceInfo;
}

test('calcula a difusão de cada rede IPv4 externa, sem repetir e sem incluir loopback nem IPv6', () => {
  const enderecos = broadcastAddresses({
    eth0: [rede('192.168.1.10', '255.255.255.0'), { ...rede('fe80::1', 'ffff:ffff::'), family: 'IPv6' } as os.NetworkInterfaceInfo],
    wifi: [rede('10.0.0.5', '255.255.0.0'), rede('192.168.0.2', '255.255.255.252')],
    lo: [rede('127.0.0.1', '255.0.0.0', true)],
    repetida: [rede('192.168.1.11', '255.255.255.0')],
  });
  assert.deepEqual(enderecos, ['255.255.255.255', '192.168.1.255', '10.0.255.255', '192.168.0.3']);
});

function socketFalso(falhaNoBind = false) {
  const registro = { broadcast: false, enviados: [] as Array<[number, string]>, fechado: 0 };
  let aoErro: ((erro: Error) => void) | undefined;
  const socket = {
    on(_evento: string, cb: (erro: Error) => void) {
      aoErro = cb;
      return socket;
    },
    bind(cb: () => void) {
      if (falhaNoBind) aoErro?.(new Error('porta ocupada'));
      else cb();
    },
    setBroadcast(liga: boolean) {
      registro.broadcast = liga;
    },
    send(_pacote: Buffer, porta: number, endereco: string, cb: (erro: Error | null) => void) {
      registro.enviados.push([porta, endereco]);
      cb(null);
    },
    close() {
      registro.fechado++;
    },
  };
  return { socket: socket as unknown as dgram.Socket, registro };
}

test('envia o pacote na porta 9 para cada endereço, com difusão ligada, e fecha o socket uma vez', async () => {
  const { socket, registro } = socketFalso();
  const enviado = await sendMagicPacket(magicPacket('AA:BB:CC:DD:EE:FF'), ['255.255.255.255', '192.168.1.255'], () => socket);
  assert.equal(enviado, true);
  assert.equal(registro.broadcast, true);
  assert.deepEqual(registro.enviados, [
    [9, '255.255.255.255'],
    [9, '192.168.1.255'],
  ]);
  assert.equal(registro.fechado, 1);
});

test('falha ao abrir o socket devolve falso e ainda fecha o socket', async () => {
  const { socket, registro } = socketFalso(true);
  const enviado = await sendMagicPacket(magicPacket('AA:BB:CC:DD:EE:FF'), ['255.255.255.255'], () => socket);
  assert.equal(enviado, false);
  assert.equal(registro.enviados.length, 0);
  assert.equal(registro.fechado, 1);
});
