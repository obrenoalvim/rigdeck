export interface WlanInfo {
  ssid: string | null;
  signal: number | null;
}

export interface NetSample {
  rx: number;
  tx: number;
  at: number;
}

export function parseWlan(text: string): WlanInfo {
  const ssid = /^\s*SSID\s*:\s*(.+?)\s*$/m.exec(text)?.[1] ?? null;
  const signalText = /^\s*(?:Signal|Sinal)\s*:\s*(\d+)%/m.exec(text)?.[1];
  return { ssid, signal: signalText === undefined ? null : Number(signalText) };
}

export function rates(prev: NetSample | null, cur: NetSample): { downBps: number; upBps: number } {
  if (!prev) return { downBps: 0, upBps: 0 };
  const dt = (cur.at - prev.at) / 1000;
  if (dt <= 0 || cur.rx < prev.rx || cur.tx < prev.tx) return { downBps: 0, upBps: 0 };
  return { downBps: (cur.rx - prev.rx) / dt, upBps: (cur.tx - prev.tx) / dt };
}
