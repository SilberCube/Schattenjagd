import { buildGameMap, draftFromData, parseMapData } from '../game';
import type { GameMap, MapData, MapDraft } from '../game';

/** Entwurf im Editor (überlebt Neuladen). */
const DRAFT_KEY = 'schattenjagd.editor.entwurf.v1';
/** Zum Spielen übernommene eigene Karte. */
const CUSTOM_KEY = 'schattenjagd.eigeneKarte.v1';
export const CUSTOM_MAP_NAME = 'Eigene Karte';

export function loadDraft(): MapDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as MapDraft;
    // Über die Kartendaten-Prüfung laufen lassen, damit kaputte Entwürfe nicht abstürzen
    parseMapData({ nodes: d.nodes, edges: [], lines: d.lines, schattenStarts: d.schattenStarts, detectiveStarts: d.detectiveStarts });
    if (!Array.isArray(d.streets) || typeof d.tramVia !== 'object') return null;
    return d;
  } catch {
    return null;
  }
}

export function storeDraft(d: MapDraft | null): void {
  try {
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Speicher voll/gesperrt – Editor funktioniert trotzdem
  }
}

export function loadCustomMapData(): MapData | null {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    return raw ? parseMapData(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function loadCustomMap(): GameMap | null {
  const data = loadCustomMapData();
  return data ? buildGameMap(data, CUSTOM_MAP_NAME) : null;
}

export function storeCustomMap(data: MapData | null): boolean {
  try {
    if (data) localStorage.setItem(CUSTOM_KEY, JSON.stringify(data));
    else localStorage.removeItem(CUSTOM_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Datei auf das Gerät laden (Export). */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Eine exportierte Karte (JSON) als Entwurf einlesen. */
export async function readMapFile(file: File): Promise<MapDraft> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Die Datei ist kein JSON.');
  }
  return draftFromData(parseMapData(raw));
}
