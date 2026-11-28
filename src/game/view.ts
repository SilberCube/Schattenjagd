import type { GameState } from './types';

/** Platzhalter für eine unbekannte Position. */
export const UNKNOWN = -1;

/** Zuletzt aufgedeckte Position des Schattens (oder null). */
export function lastKnownPosition(s: GameState): number | null {
  for (let i = s.log.length - 1; i >= 0; i--) if (s.log[i].revealed) return s.log[i].position;
  return null;
}

/**
 * Was die Detektive sehen dürfen: Schatten-Position und nicht aufgedeckte
 * Fahrtentafel-Einträge werden versteckt. Nach Spielende ist alles sichtbar.
 */
export function detectiveView(s: GameState): GameState {
  if (s.status !== 'running') return s;
  const v = structuredClone(s);
  v.players[0].position = lastKnownPosition(s) ?? UNKNOWN;
  for (const entry of v.log) if (!entry.revealed) entry.position = UNKNOWN;
  return v;
}
