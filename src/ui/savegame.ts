import type { GameState, MapData } from '../game';
import type { SetupResult } from './Setup';

/** Gespeicherter Spielstand – überlebt Neuladen, App-Wechsel und leeren Akku. */
export interface SavedGame {
  version: 1;
  mapName: string;
  /** Die gespielte Karte – so lässt sich das Spiel fortsetzen, auch wenn die Karte inzwischen bearbeitet wurde. */
  map?: MapData;
  setup: SetupResult;
  state: GameState;
  /** Frühere Zustände für „Rückgängig" (ältester zuerst). */
  history: GameState[];
  /** Schatten hat gezogen, Tablet muss noch zurück an die Detektive. */
  handBack: boolean;
  savedAt: number;
}

const KEY = 'schattenjagd.save.v2'; // v2: Karte mit 150 Feldern
/** Mehr Rückgängig-Schritte braucht niemand – hält den Speicher klein. */
export const MAX_HISTORY = 60;

export function loadGame(): SavedGame | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const save = JSON.parse(raw) as SavedGame;
    if (save?.version !== 1 || typeof save.mapName !== 'string' || save.state?.status !== 'running') return null;
    if (!Array.isArray(save.history) || !Array.isArray(save.state.players)) return null;
    return save;
  } catch {
    return null;
  }
}

export function storeGame(save: Omit<SavedGame, 'version' | 'savedAt'>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...save, version: 1, savedAt: Date.now() }));
  } catch {
    // Speicher voll oder gesperrt (privates Fenster) – Spiel läuft trotzdem weiter.
  }
}

export function clearGame(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignorieren
  }
}
