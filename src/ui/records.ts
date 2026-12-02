import { placeOf } from '../game';
import type { GameMap, GameState } from '../game';

/** Wo der Schatten in der letzten Partie zuletzt gesehen (oder gefasst) wurde – für die Pinnwand. */
export interface LastSighting {
  /** Ortsangabe mit Präposition, z. B. „am Hauptbahnhof" */
  place: string;
  round: number;
  caught: boolean;
}

/** Ewige Tabelle dieses Geräts: wer hat wie oft gewonnen. */
export interface Records {
  schatten: number;
  detektive: number;
  /** Früheste Festnahme (Runde) */
  fastestCatch: number | null;
  /** Bereits gezählte Partien, damit nichts doppelt zählt */
  ids: string[];
  lastSighting: LastSighting | null;
}

const KEY = 'schattenjagd.akte';
const EMPTY: Records = { schatten: 0, detektive: 0, fastestCatch: null, ids: [], lastSighting: null };

export function loadRecords(): Records {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (r && typeof r.schatten === 'number' && typeof r.detektive === 'number' && Array.isArray(r.ids)) {
      return { ...EMPTY, ...r };
    }
  } catch {
    // kaputt oder gesperrt → leer beginnen
  }
  return { ...EMPTY, ids: [] };
}

/** Kennung einer Partie – gleich auf allen Geräten und nach dem Neuladen. */
function gameId(s: GameState): string {
  return `${s.startedAt ?? 0}-${s.schattenStart}-${s.log.length}-${s.status}`;
}

/** Gefasst: Ort der Festnahme. Entkommen: das letzte Auftauchen laut Fahrtenbuch. */
export function lastSightingOf(s: GameState, map: GameMap): LastSighting | null {
  const pos = s.players[0]?.position;
  if (s.status === 'detectives_won' && pos > 0) return { place: placeOf(map, pos), round: s.round, caught: true };
  const seen = [...s.log].reverse().find((e) => e.revealed && e.position > 0);
  return seen ? { place: placeOf(map, seen.position), round: seen.round, caught: false } : null;
}

/** Beendete Partie einmalig in die Ewige Tabelle eintragen; gibt den neuen Stand zurück. */
export function recordGame(s: GameState, map?: GameMap): Records {
  const r = loadRecords();
  if (s.status === 'running') return r;
  const id = gameId(s);
  if (r.ids.includes(id)) return r;
  if (s.status === 'detectives_won') {
    r.detektive++;
    r.fastestCatch = r.fastestCatch === null ? s.round : Math.min(r.fastestCatch, s.round);
  } else r.schatten++;
  if (map) r.lastSighting = lastSightingOf(s, map);
  r.ids = [...r.ids, id].slice(-100);
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // ohne Speicher zählt es nur für diesen Blick
  }
  return r;
}
