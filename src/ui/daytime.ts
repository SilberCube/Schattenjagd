import { useEffect, useState } from 'react';
import type { GameState } from '../game';

/**
 * Tageszeit auf der Karte nach der echten Spieldauer: Beim Spielstart ist es 13 Uhr,
 * in 30 Minuten Spielzeit vergeht ein ganzer Tag (Nachmittag → Abend → Nacht → Morgen),
 * danach geht es von vorn los. Rein optisch – an den Regeln ändert sich nichts.
 */

const START_HOUR = 13;
/** Echte Minuten für einen ganzen Tag auf der Karte */
const DAY_MINUTES = 30;

/** Uhrzeit auf der Karte (0–24, mit Nachkommastellen) nach so vielen ms Spielzeit. */
export function hourAfter(elapsedMs: number): number {
  const hours = (Math.max(0, elapsedMs) / 60000 / DAY_MINUTES) * 24;
  return (START_HOUR + hours) % 24;
}

/** „23:40" – auf 10 Minuten gerundet */
export function clockLabel(hour: number): string {
  const m = (Math.round((hour * 60) / 10) * 10) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Aktuelle Uhrzeit auf der Karte, läuft von selbst weiter.
 * Ältere Spielstände ohne Startzeit beginnen beim ersten Anzeigen um 13 Uhr.
 */
export function useGameHour(view: GameState): number {
  const [fallbackStart] = useState(() => Date.now());
  const start = view.startedAt ?? fallbackStart;
  const [now, setNow] = useState(() => Date.now());
  const running = view.status === 'running';
  useEffect(() => {
    if (!running) return;
    // Eine Kartenstunde dauert 75 s – alle 5 s nachziehen reicht für einen weichen Verlauf
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, [running]);
  return hourAfter(now - start);
}

export interface Sky {
  /** Farbe, mit der der Stadtplan multipliziert wird */
  tint: string;
  tintOpacity: number;
  /** Stärke der Laternen an den Haltestellen, 0–1 */
  lamps: number;
}

/**
 * Stützpunkte über den Tag: [Stunde, Farbe, Deckkraft, Laternen].
 * Eine kurze Sommernacht: lange hell, dunkel nur etwa von 22:30 bis 3 Uhr.
 */
const KEYS: [number, string, number, number][] = [
  [0, '#13204a', 0.55, 1], // Nacht
  [3, '#13204a', 0.55, 1],
  [3.8, '#4f4a8c', 0.4, 0.6], // erstes Licht
  [4.8, '#ffb08a', 0.2, 0.1], // Morgengrauen
  [6, '#ffffff', 0, 0], // Tag
  [19.5, '#ffffff', 0, 0],
  [20.5, '#ff8a3d', 0.22, 0.15], // Abendrot
  [21.6, '#5a4a9a', 0.42, 0.65], // blaue Stunde
  [22.5, '#13204a', 0.55, 1], // Nacht
  [24, '#13204a', 0.55, 1],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function skyAt(hour: number): Sky {
  const h = ((hour % 24) + 24) % 24;
  let k = 0;
  while (k < KEYS.length - 2 && h > KEYS[k + 1][0]) k++;
  const [h0, c0, o0, l0] = KEYS[k];
  const [h1, c1, o1, l1] = KEYS[k + 1];
  const f = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  const mix = (a: number, b: number) => a + (b - a) * f;
  const [r0, g0, b0] = rgb(c0);
  const [r1, g1, b1] = rgb(c1);
  return {
    tint: `rgb(${Math.round(mix(r0, r1))}, ${Math.round(mix(g0, g1))}, ${Math.round(mix(b0, b1))})`,
    tintOpacity: mix(o0, o1),
    lamps: mix(l0, l1),
  };
}
