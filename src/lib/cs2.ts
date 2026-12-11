export interface Cs2State {
  connected: boolean;
  map: string | null;
  mapPhase: string | null;
  roundPhase: string | null;
  bomb: string | null;
  bombPlantedAt: number | null;
  scoreCT: number | null;
  scoreT: number | null;
  team: string | null;
  health: number | null;
  armor: number | null;
  helmet: boolean | null;
  money: number | null;
  roundKills: number | null;
  updatedAt: number;
}

export const EMPTY_CS2: Cs2State = {
  connected: false,
  map: null,
  mapPhase: null,
  roundPhase: null,
  bomb: null,
  bombPlantedAt: null,
  scoreCT: null,
  scoreT: null,
  team: null,
  health: null,
  armor: null,
  helmet: null,
  money: null,
  roundKills: null,
  updatedAt: 0,
};

export interface Cs2Payload {
  auth?: { token?: string };
  map?: { name?: string; phase?: string; team_ct?: { score?: number }; team_t?: { score?: number } };
  round?: { phase?: string; bomb?: string };
  player?: {
    team?: string;
    state?: { health?: number; armor?: number; helmet?: boolean; money?: number; round_kills?: number };
  };
}

export function applyGsi(prev: Cs2State, body: Cs2Payload, now: number): Cs2State {
  const bomb = body.round?.bomb ?? prev.bomb;
  const bombPlantedAt = bomb !== 'planted' ? null : prev.bomb === 'planted' ? prev.bombPlantedAt : now;
  const st = body.player?.state;
  return {
    connected: true,
    map: body.map?.name ?? prev.map,
    mapPhase: body.map?.phase ?? prev.mapPhase,
    roundPhase: body.round?.phase ?? prev.roundPhase,
    bomb,
    bombPlantedAt,
    scoreCT: body.map?.team_ct?.score ?? prev.scoreCT,
    scoreT: body.map?.team_t?.score ?? prev.scoreT,
    team: body.player?.team ?? prev.team,
    health: st?.health ?? prev.health,
    armor: st?.armor ?? prev.armor,
    helmet: st?.helmet ?? prev.helmet,
    money: st?.money ?? prev.money,
    roundKills: st?.round_kills ?? prev.roundKills,
    updatedAt: now,
  };
}

export function cfgText(token: string, port: number): string {
  return [
    '"RigDeck"',
    '{',
    ` "uri" "http://127.0.0.1:${port}/api/cs2/gsi"`,
    ' "timeout" "1.1"',
    ' "buffer" "0.1"',
    ' "throttle" "0.25"',
    ' "heartbeat" "10.0"',
    ` "auth" { "token" "${token}" }`,
    ' "data" { "provider" "1" "map" "1" "round" "1" "player_id" "1" "player_state" "1" }',
    '}',
  ].join('\n');
}

export function libraryPathsOf(vdf: string): string[] {
  return [...vdf.matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
}
