export interface Cs2Bomb {
  blowAt: number;
  defuseAt: number | null;
  kit: boolean | null;
  counter: boolean | null;
}

export interface Cs2State {
  connected: boolean;
  map: string | null;
  round: number | null;
  scoreCT: number | null;
  scoreT: number | null;
  health: number | null;
  armor: number | null;
  money: number | null;
  roundKills: number | null;
  bomb: Cs2Bomb | null;
  updatedAt: number;
}

export const EMPTY_CS2: Cs2State = {
  connected: false,
  map: null,
  round: null,
  scoreCT: null,
  scoreT: null,
  health: null,
  armor: null,
  money: null,
  roundKills: null,
  bomb: null,
  updatedAt: 0,
};

export interface Cs2Payload {
  auth?: { token?: string };
  map?: { name?: string; round?: number; team_ct?: { score?: number }; team_t?: { score?: number } };
  round?: { phase?: string; bomb?: string };
  phase_countdowns?: { phase?: string; phase_ends_in?: string | number };
  player?: {
    team?: string;
    state?: { health?: number; armor?: number; money?: number; round_kills?: number; defusekit?: boolean };
  };
}

const FUSE_MS = 40000;
const BLAST_GRACE_MS = 3000;

function readBomb(prev: Cs2Bomb | null, body: Cs2Payload, now: number): Cs2Bomb | null {
  if (body.round?.bomb !== 'planted') return null;
  const phase = body.phase_countdowns?.phase;
  const seconds = parseFloat(String(body.phase_countdowns?.phase_ends_in));
  const endsAt = Number.isFinite(seconds) ? now + seconds * 1000 : null;
  const team = body.player?.team;
  return {
    blowAt: (phase === 'bomb' ? endsAt : null) ?? prev?.blowAt ?? now + FUSE_MS,
    defuseAt: phase === 'defuse' ? endsAt : null,
    kit: body.player?.state?.defusekit ?? null,
    counter: team ? team === 'CT' : null,
  };
}

export function applyGsi(prev: Cs2State, body: Cs2Payload, now: number): Cs2State {
  const st = body.player?.state;
  return {
    connected: true,
    map: body.map?.name ?? null,
    round: body.map?.round ?? null,
    scoreCT: body.map?.team_ct?.score ?? null,
    scoreT: body.map?.team_t?.score ?? null,
    health: st?.health ?? null,
    armor: st?.armor ?? null,
    money: st?.money ?? null,
    roundKills: st?.round_kills ?? null,
    bomb: readBomb(prev.bomb, body, now),
    updatedAt: now,
  };
}

export function liveBomb(bomb: Cs2Bomb | null, now: number): Cs2Bomb | null {
  return bomb && now <= bomb.blowAt + BLAST_GRACE_MS ? bomb : null;
}

export function cfgText(token: string, port: number): string {
  return [
    '"RigDeck"',
    '{',
    ` "uri" "http://127.0.0.1:${port}/api/cs2/gsi"`,
    ' "timeout" "1.0"',
    ' "buffer" "0.1"',
    ' "throttle" "0.1"',
    ' "heartbeat" "10.0"',
    ` "auth" { "token" "${token}" }`,
    ' "data" { "provider" "1" "map" "1" "round" "1" "player_id" "1" "player_state" "1" "phase_countdowns" "1" }',
    '}',
  ].join('\n');
}

export function libraryPathsOf(vdf: string): string[] {
  return [...vdf.matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
}
