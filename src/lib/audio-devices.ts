import { runPsScript } from './ps-worker.js';

export interface AudioDevice {
  id: string;
  name: string;
  default: boolean;
  apo?: boolean;
}

type Flow = 'render' | 'capture';

function asArray<T>(value: T | T[] | null | undefined): T[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

export function parseDevices(json: string): { render: AudioDevice[]; capture: AudioDevice[] } {
  const raw = JSON.parse(json);
  const render = asArray<AudioDevice>(raw.render).sort(
    (a, b) => Number(b.default) - Number(a.default) || a.name.localeCompare(b.name)
  );
  return { render, capture: asArray<AudioDevice>(raw.capture) };
}

export async function listDevices(): Promise<{ render: AudioDevice[]; capture: AudioDevice[] }> {
  return parseDevices(await runPsScript('fast', 'audio-devices.ps1', { Action: 'list' }));
}

export async function setDefaultDevice(id: string, flow: Flow): Promise<void> {
  const devices = await listDevices();
  if (!devices[flow].some((d) => d.id === id)) throw new Error('dispositivo desconhecido');
  const result = JSON.parse(
    await runPsScript('fast', 'audio-devices.ps1', { Action: 'set-default', Id: id, Flow: flow })
  );
  if (!result.ok) throw new Error(result.error || 'falha ao trocar o dispositivo padrao');
}
