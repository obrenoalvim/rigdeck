import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, createBattery, parseBatteries } from '../src/lib/battery.js';

const MINUTO = 60_000;

const dispositivo = (id: string, name: string | null, percent: number | null, connected = true) => ({ id, name, percent, connected });
const texto = (pc: unknown, devices: unknown) => JSON.stringify({ pc, devices });

test('notebook e aparelhos saem numa lista só, da menor carga para a maior', () => {
  const raw = texto(
    { percent: 64, charging: false },
    [dispositivo('BTHENUM\\DEV_AABBCCDDEEFF\\1', 'Mouse Sem Fio', 12), dispositivo('BTHENUM\\DEV_112233445566\\2', 'Fone', 80)]
  );
  assert.deepEqual(parseBatteries(raw), [
    { key: 'AABBCCDDEEFF', name: 'Mouse Sem Fio', percent: 12, charging: false },
    { key: 'pc', name: 'Notebook', percent: 64, charging: false },
    { key: '112233445566', name: 'Fone', percent: 80, charging: false },
  ]);
});

test('serviços do mesmo endereço viram uma linha só, sem nome de serviço', () => {
  const raw = texto(null, [
    dispositivo('BTHENUM\\{0000111e-0000-1000-8000-00805f9b34fb}_LOCALMFG&0002\\7&2A8F&0&AABBCCDDEEFF_C00000000', 'Hands-Free AG', 50),
    dispositivo('BTHENUM\\{0000110b-0000-1000-8000-00805f9b34fb}_LOCALMFG&0002\\7&2A8F&0&AABBCCDDEEFF_C00000000', 'Avrcp Transport', 50),
    dispositivo('BTHENUM\\DEV_AABBCCDDEEFF\\1', 'Controle Xbox', 50),
  ]);
  assert.deepEqual(parseBatteries(raw), [{ key: 'AABBCCDDEEFF', name: 'Controle Xbox', percent: 50, charging: false }]);
});

test('aparelho só com nome de serviço leva nome padrão', () => {
  const raw = texto(null, [dispositivo('BTHENUM\\DEV_AABBCCDDEEFF\\1', 'Avrcp Transport', 30)]);
  assert.equal(parseBatteries(raw)[0].name, 'Aparelho Bluetooth');
});

test('sufixo de serviço sai do nome, e nó sem bateria empresta o nome', () => {
  const servico = 'BTHENUM\\{0000111e-0000-1000-8000-00805f9b34fb}_LOCALMFG&0002\\7&2A8F&0&AABBCCDDEEFF_C00000000';
  const aparelho = 'BTHENUM\\DEV_AABBCCDDEEFF\\1';
  const linha = [{ key: 'AABBCCDDEEFF', name: 'Fone X', percent: 40, charging: false }];
  assert.deepEqual(parseBatteries(texto(null, [dispositivo(servico, 'Fone X Hands-Free AG', 40), dispositivo(aparelho, 'Fone X', null)])), linha);
  assert.deepEqual(parseBatteries(texto(null, [dispositivo(servico, 'Avrcp Transport', 40), dispositivo(aparelho, 'Fone X', null)])), linha);
  assert.deepEqual(parseBatteries(texto(null, dispositivo(aparelho, 'Fone X', null))), []);
});

test('aparelho desligado some, e basta um nó conectado para o aparelho valer', () => {
  const servico = 'BTHENUM\\{0000111e-0000-1000-8000-00805f9b34fb}_LOCALMFG&0002\\7&2A8F&0&AABBCCDDEEFF_C00000000';
  const aparelho = 'BTHENUM\\DEV_AABBCCDDEEFF\\1';
  assert.deepEqual(parseBatteries(texto(null, [dispositivo(servico, 'Hands-Free AG', 40, false), dispositivo(aparelho, 'Fone X', null, false)])), []);
  assert.equal(parseBatteries(texto(null, [dispositivo(servico, 'Hands-Free AG', 40, false), dispositivo(aparelho, 'Fone X', null, true)]))[0].name, 'Fone X');
});

test('nó de serviço Bluetooth LE é juntado pelo endereço', () => {
  const raw = texto(null, [
    dispositivo('BTHLE\\DEV_C1A2B3D4E5F6\\7&1&0&C1A2B3D4E5F6', 'Mouse LE', null),
    dispositivo('BTHLEDEVICE\\{0000180f-0000-1000-8000-00805f9b34fb}_DEV_VID&02046D_PID&B023_REV&0009_C1A2B3D4E5F6\\8&2B&0&0020', 'Serviço de bateria', 55),
    dispositivo('BTHLEDEVICE\\{00001800-0000-1000-8000-00805f9b34fb}_C1A2B3D4E5F6\\8&2B&0&0001', 'Generic Access Profile', null),
  ]);
  assert.deepEqual(parseBatteries(raw), [{ key: 'C1A2B3D4E5F6', name: 'Mouse LE', percent: 55, charging: false }]);
});

test('valor fora de 0 a 100, vazio ou quebrado é ignorado', () => {
  const raw = texto(null, [
    dispositivo('BTHENUM\\DEV_000000000001\\1', 'Alto', 255),
    dispositivo('BTHENUM\\DEV_000000000002\\1', 'Negativo', -1),
    dispositivo('BTHENUM\\DEV_000000000003\\1', 'Decimal', 50.5),
    dispositivo('BTHENUM\\DEV_000000000004\\1', 'Sem valor', null),
    dispositivo('BTHENUM\\DEV_000000000005\\1', 'Limite', 100),
  ]);
  assert.deepEqual(parseBatteries(raw).map((d) => d.name), ['Limite']);
});

test('saída vazia, sem notebook e sem aparelhos dá lista vazia', () => {
  assert.deepEqual(parseBatteries(''), []);
  assert.deepEqual(parseBatteries(texto(null, null)), []);
  assert.deepEqual(parseBatteries(texto(null, [])), []);
});

test('um aparelho só, que o PowerShell devolve como objeto, também entra', () => {
  const raw = texto(null, dispositivo('BTHENUM\\DEV_AABBCCDDEEFF\\1', 'Teclado', 70));
  assert.deepEqual(parseBatteries(raw), [{ key: 'AABBCCDDEEFF', name: 'Teclado', percent: 70, charging: false }]);
});

test('notebook na tomada guarda o estado de carregamento', () => {
  const [pc] = parseBatteries(texto({ percent: 15, charging: true }, null));
  assert.deepEqual(pc, { key: 'pc', name: 'Notebook', percent: 15, charging: true });
});

test('nome é limpo de controles e limitado a 40 caracteres', () => {
  assert.equal(cleanName('  Fone\u0007   Azul  '), 'Fone Azul');
  assert.equal(cleanName('a'.repeat(80)).length, 40);
  assert.equal(cleanName(null), '');
});

function falso(...respostas: Array<string | Error>) {
  const chamadas = { total: 0 };
  const run = async () => {
    chamadas.total++;
    const r = respostas.shift() ?? texto(null, null);
    if (r instanceof Error) throw r;
    return r;
  };
  return { run, chamadas };
}

test('consulta é reaproveitada por 5 minutos e chamadas simultâneas viram uma', async () => {
  let t = 0;
  const { run, chamadas } = falso(texto({ percent: 40, charging: false }, null));
  const ler = createBattery(run, () => t);
  const [a, b] = await Promise.all([ler(), ler()]);
  assert.equal(chamadas.total, 1);
  assert.equal(a, b);
  t = 4 * MINUTO;
  await ler();
  assert.equal(chamadas.total, 1);
  t = 5 * MINUTO;
  await ler();
  assert.equal(chamadas.total, 2);
});

test('falha mantém o último valor por até 30 minutos e só tenta de novo depois de 1 minuto', async () => {
  let t = 0;
  const { run, chamadas } = falso(texto({ percent: 40, charging: false }, null), new Error('timeout'));
  const ler = createBattery(run, () => t);
  await ler();
  t = 5 * MINUTO;
  assert.equal((await ler()).devices[0].percent, 40);
  assert.equal(chamadas.total, 2);
  t = 5 * MINUTO + 30_000;
  await ler();
  assert.equal(chamadas.total, 2);
  t = 6 * MINUTO;
  await ler();
  assert.equal(chamadas.total, 3);
});

test('depois de 30 minutos sem leitura, a falha aparece', async () => {
  let t = 0;
  const { run } = falso(texto({ percent: 40, charging: false }, null), new Error('timeout'));
  const ler = createBattery(run, () => t);
  await ler();
  t = 31 * MINUTO;
  await assert.rejects(ler(), /timeout/);
});

test('sem nenhuma leitura boa, a primeira falha aparece direto', async () => {
  const { run } = falso(new Error('PowerShell nao respondeu em 20s'));
  const ler = createBattery(run, () => 0);
  await assert.rejects(ler(), /nao respondeu/);
});
