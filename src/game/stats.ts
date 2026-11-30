import { replayFrame, replayTrail } from './replay';
import type { GameMap, GameState, MoveTicket } from './types';

/** Kartenbreite (1500 Einheiten) entspricht etwa 6 km Stadt. */
const KM_PER_UNIT = 0.004;

export interface PlayerStats {
  index: number;
  name: string;
  moves: number;
  tickets: Record<MoveTicket, number>;
  /** Zurückgelegte Strecke in km (Luftlinie zwischen den Haltestellen) */
  km: number;
}

export interface GameStats {
  players: PlayerStats[];
  /** Engste Begegnung: wer kam dem Schatten wie viele Felder nahe, in welcher Runde */
  closest: { player: number; hops: number; round: number } | null;
  sightings: number;
  doubles: number;
  rounds: number;
}

/** Kürzeste Zahl von Feldern zwischen zwei Haltestellen (egal mit welchem Verkehrsmittel). */
function hopsBetween(map: GameMap, from: number, to: number): number {
  if (from === to) return 0;
  const seen = new Set([from]);
  let frontier = [from];
  for (let d = 1; frontier.length; d++) {
    const next: number[] = [];
    for (const id of frontier) {
      for (const c of map.adjacency[id] ?? []) {
        if (c.to === to) return d;
        if (!seen.has(c.to)) {
          seen.add(c.to);
          next.push(c.to);
        }
      }
    }
    frontier = next;
  }
  return Infinity;
}

/** Doppelzüge: je zwei markierte Fahrten hintereinander (ein verfallener zweiter Zug zählt mit). */
function countDoubles(s: GameState): number {
  let count = 0;
  let run = 0;
  for (const l of [...s.log, null]) {
    if (l?.partOfDouble) run++;
    else {
      count += Math.ceil(run / 2);
      run = 0;
    }
  }
  return count;
}

/** Zahlen zum Fall – nur mit dem vollständigen Zustand am Spielende aufrufen. */
export function gameStats(s: GameState, map: GameMap): GameStats {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const trail = replayTrail(s);
  const players: PlayerStats[] = s.players.map((p, i) => ({
    index: i,
    name: p.name,
    moves: 0,
    tickets: { rad: 0, tram: 0, metro: 0, schatten: 0 },
    km: 0,
  }));

  let closest: GameStats['closest'] = null;
  let prev = replayFrame(s, 0).positions;
  for (let step = 1; step <= trail.length; step++) {
    const { positions, entry } = replayFrame(s, step);
    const e = entry!;
    const ps = players[e.player];
    ps.moves++;
    ps.tickets[e.ticket]++;
    const a = pos.get(prev[e.player]);
    const b = pos.get(e.to);
    if (a && b) ps.km += Math.hypot(b.x - a.x, b.y - a.y) * KM_PER_UNIT;
    prev = positions;

    for (let d = 1; d < positions.length; d++) {
      const hops = hopsBetween(map, positions[d], positions[0]);
      if (!closest || hops < closest.hops) closest = { player: d, hops, round: e.round };
    }
  }

  return {
    players,
    closest,
    sightings: s.log.filter((l) => l.revealed).length,
    doubles: countDoubles(s),
    rounds: s.round,
  };
}
