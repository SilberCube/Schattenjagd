import { DETECTIVE_ABILITIES, MAX_DETECTIVES, MIN_DETECTIVES, isCityId } from '../game';
import type { CityId, DetectiveAbility } from '../game';
import type { AbilityMode } from './Abilities';

/** Gewählte Karte: eine der Städte oder die im Editor gebaute */
export type MapChoice = CityId | 'eigene';

/** Was die Startseite fürs nächste Mal vorbelegt: Namen, Anzahl, Fähigkeiten, Karte. */
export interface SetupPrefs {
  schattenName: string;
  /** Immer alle fünf Namen, auch wenn gerade weniger mitspielen */
  names: string[];
  count: number;
  abilityMode: AbilityMode;
  roles: (DetectiveAbility | null)[];
  map: MapChoice;
  /** Stadtplan (2D) oder Modellstadt (3D) */
  view: BoardView;
}

/** Spielansicht: klassischer Stadtplan oder begehbare Modellstadt. */
export type BoardView = '2d' | '3d';

/** Modellstadt in 3D: Nebelhafen, Nebelinsel (Hügel) und Felsenburg (Berg mit Seilbahn). */
export function supports3d(city: CityId | undefined): boolean {
  return ['nebelhafen', 'nebelinsel', 'felsenburg'].includes(city ?? 'nebelhafen');
}

const KEY = 'schattenjagd.runde';
const MODES: AbilityMode[] = ['aus', 'zufall', 'wahl'];

export const DEFAULT_PREFS: SetupPrefs = {
  schattenName: 'Schatten',
  names: Array.from({ length: MAX_DETECTIVES }, (_, i) => `Detektiv ${i + 1}`),
  count: 3,
  abilityMode: 'aus',
  roles: Array.from({ length: MAX_DETECTIVES }, () => null),
  map: 'nebelhafen',
  view: '2d',
};

const str = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.slice(0, 16) : fallback);

/** Gespeicherte Runde lesen; alles Unbrauchbare fällt auf die Vorgabe zurück. */
export function loadPrefs(): SetupPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return DEFAULT_PREFS;
    const names = DEFAULT_PREFS.names.map((d, i) => str(raw.names?.[i], d));
    const count = Number.isInteger(raw.count) ? Math.min(MAX_DETECTIVES, Math.max(MIN_DETECTIVES, raw.count)) : DEFAULT_PREFS.count;
    const roles = DEFAULT_PREFS.roles.map((_, i) => {
      const r = raw.roles?.[i];
      return DETECTIVE_ABILITIES.includes(r) ? (r as DetectiveAbility) : null;
    });
    return {
      schattenName: str(raw.schattenName, DEFAULT_PREFS.schattenName),
      names,
      count,
      abilityMode: MODES.includes(raw.abilityMode) ? raw.abilityMode : 'aus',
      roles,
      map: isCityId(raw.map) || raw.map === 'eigene' ? raw.map : DEFAULT_PREFS.map,
      view: raw.view === '3d' ? '3d' : '2d',
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(p: SetupPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // ohne Speicher eben beim nächsten Mal wieder die Vorgabe
  }
}

/**
 * Revanche mit Rollentausch: der erste Detektiv wird Schatten, der bisherige Schatten
 * stellt sich hinten bei den Detektiven an. So kommt reihum jeder einmal dran.
 */
export function rotateRoles(schattenName: string, detectiveNames: string[]): { schattenName: string; detectiveNames: string[] } {
  if (detectiveNames.length === 0) return { schattenName, detectiveNames };
  const [next, ...rest] = detectiveNames;
  return { schattenName: next, detectiveNames: [...rest, schattenName] };
}

/** Neue Aufstellung (nach dem Rollentausch) für die Startseite merken – Anzahl und Fähigkeiten bleiben. */
export function rememberLineup(schattenName: string, detectiveNames: string[]) {
  const p = loadPrefs();
  const names = p.names.map((n, i) => detectiveNames[i] ?? n);
  savePrefs({ ...p, schattenName, names, count: detectiveNames.length });
}
