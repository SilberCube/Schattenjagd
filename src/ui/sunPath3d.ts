/**
 * Sonnenlauf für die Modellstadt: Die Sonne wandert mit der Uhrzeit auf der Karte über den
 * Himmel – mittags hoch im Südwesten (wie bisher fest eingestellt), morgens und abends tief,
 * dann mit langen Schatten und warmem Licht. Nachts kommt das schwache Licht (Mond) von
 * mittlerer Höhe. Rein optisch, am Spiel ändert sich nichts.
 *
 * Achsen wie in der Szene: x nach Osten, z nach Süden, y nach oben.
 */

export interface SunState {
  /** Richtung zur Sonne (Länge 1) */
  dir: [number, number, number];
  /** Höhe über dem Horizont in Grad */
  elevation: number;
  /** 0 = Mittagslicht, 1 = tiefe, goldene Sonne */
  warm: number;
  /** Faktor für die Stärke des Sonnenlichts (0,7–1) */
  strength: number;
}

const DEG = Math.PI / 180;
/** Richtung um 13 Uhr (Spielstart): Südwesten, wie das bisherige feste Licht */
const AZ_13 = Math.atan2(380, -520);
/** So viel Grad dreht die Sonne je Stunde weiter (nach Westen) */
const AZ_PER_HOUR = 13 * DEG;
/** Höchststand und Zeiten (kurze Sommernacht wie in daytime.ts) */
const MAX_EL = 54;
const RISE = 4.8;
const SET = 20.8;
/** Tiefer sinkt das Licht nicht (sonst werfen Häuser endlos lange Schatten) */
const MIN_EL = 11;
/** Mondlicht nachts */
const MOON_EL = 38;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Sonnenstand zur Uhrzeit (0–24). `night` (0–1) blendet zum Mondlicht über. */
export function sunAt(hour: number, night = 0): SunState {
  const h = ((hour % 24) + 24) % 24;
  // Richtung: nur innerhalb des Tages weiterdrehen, nachts bleibt sie beim Abend stehen
  const dh = Math.min(SET - 0.5, Math.max(RISE + 0.5, h));
  const az = AZ_13 + (dh - 13) * AZ_PER_HOUR;
  const t = (h - RISE) / (SET - RISE);
  const sunEl = t <= 0 || t >= 1 ? MIN_EL : Math.max(MIN_EL, MAX_EL * Math.sin(Math.PI * t));
  const n = Math.min(1, Math.max(0, night));
  const elevation = sunEl + (MOON_EL - sunEl) * n;
  const e = elevation * DEG;
  const dir: [number, number, number] = [Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)];
  const warm = (1 - smooth(MIN_EL, 32, sunEl)) * (1 - n);
  const strength = 0.7 + 0.3 * smooth(MIN_EL, 30, sunEl);
  return { dir, elevation, warm, strength };
}
