import type { GameState } from './types';

/** Platzhalter für eine unbekannte Position. */
export const UNKNOWN = -1;

/** Zuletzt aufgedeckte Position des Schattens (oder null). */
export function lastKnownPosition(s: GameState): number | null {
  for (let i = s.log.length - 1; i >= 0; i--) if (s.log[i].revealed) return s.log[i].position;
  return null;
}

/** Komplette Route des Schattens (Startfeld + alle Züge). Nur mit dem echten Zustand aufrufen. */
export function schattenRoute(s: GameState): number[] {
  return [s.schattenStart, ...s.log.map((l) => l.position)];
}

/**
 * Was die Detektive sehen dürfen: Schatten-Position und nicht aufgedeckte
 * Fahrtentafel-Einträge werden versteckt. Nach Spielende ist alles sichtbar.
 */
export function detectiveView(s: GameState): GameState {
  if (s.status !== 'running') return s;
  const v = structuredClone(s);
  v.players[0].position = lastKnownPosition(s) ?? UNKNOWN;
  v.schattenStart = UNKNOWN;
  for (const entry of v.log) if (!entry.revealed) entry.position = UNKNOWN;
  // Für die Rekonstruktion: Züge des Schattens bleiben bis Spielende geheim.
  if (v.starts) v.starts[0] = UNKNOWN;
  if (v.trail) v.trail = v.trail.filter((t) => t.player !== 0);
  return v;
}
