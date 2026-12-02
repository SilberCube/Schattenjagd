import type { GameState, TrailEntry } from './types';

/** Ein Bild der Rekonstruktion: wer steht wo, welche Wege sind bisher gezogen. */
export interface ReplayFrame {
  /** Position jedes Spielers nach `step` Zügen */
  positions: number[];
  /** Bisheriger Weg jedes Spielers (Startfeld + Ziele) */
  paths: number[][];
  /** Der zuletzt ausgeführte Zug (null am Anfang) */
  entry: TrailEntry | null;
}

/**
 * Alle Züge der Partie in Reihenfolge. Ältere Spielstände ohne Zugliste
 * liefern nur die Züge des Schattens aus der Fahrtentafel.
 */
export function replayTrail(s: GameState): TrailEntry[] {
  if (s.trail && s.starts) return s.trail;
  return s.log.map((l) => ({ player: 0, ticket: l.ticket, to: l.position, round: l.round }));
}

/** Startfelder für die Rekonstruktion (ohne Zugliste: Detektive stehen dort, wo sie zuletzt waren). */
function replayStarts(s: GameState): number[] {
  if (s.trail && s.starts) return s.starts;
  return s.players.map((p, i) => (i === 0 ? s.schattenStart : p.position));
}

/** Stand nach `step` Zügen (0 = Spielbeginn). Nur mit dem vollständigen Zustand am Spielende aufrufen. */
export function replayFrame(s: GameState, step: number): ReplayFrame {
  const trail = replayTrail(s);
  const n = Math.max(0, Math.min(step, trail.length));
  const positions = [...replayStarts(s)];
  const paths = positions.map((p) => [p]);
  for (let i = 0; i < n; i++) {
    const t = trail[i];
    positions[t.player] = t.to;
    paths[t.player].push(t.to);
  }
  return { positions, paths, entry: n > 0 ? trail[n - 1] : null };
}

/** Ein Zug mit Start und Ziel – für die Spur auf der Karte. */
export interface RecentMove {
  player: number;
  ticket: TrailEntry['ticket'];
  from: number;
  to: number;
}

/**
 * Der jeweils letzte Zug jedes Detektivs aus der laufenden oder vorigen Runde –
 * wer das Tablet übernimmt, sieht so, wer seit seinem eigenen Zug wohin gezogen ist.
 * Funktioniert auch mit der Detektiv-Sicht (dort fehlen nur die Schatten-Züge).
 */
export function recentDetectiveMoves(s: GameState): RecentMove[] {
  if (!s.trail || !s.starts) return [];
  const positions = [...s.starts];
  const last = new Map<number, RecentMove & { round: number }>();
  for (const t of s.trail) {
    if (t.player !== 0) last.set(t.player, { player: t.player, ticket: t.ticket, from: positions[t.player], to: t.to, round: t.round });
    positions[t.player] = t.to;
  }
  return [...last.values()]
    .filter((m) => m.round >= s.round - 1 && m.from !== m.to)
    .sort((a, b) => a.player - b.player)
    .map(({ round: _round, ...m }) => m);
}
