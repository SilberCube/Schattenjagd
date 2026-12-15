/** Gemeinsame Grundmaße der Häuser (Höhenfaktor, Grundhöhe am Hang, Stockwerke) und ein fester Zufall. */
import type { CityBox } from './cityGenerator';
import type { HeightFn } from './terrain3d';

/** Häuser etwas höher als im Schrägbild – als Modell wirkt das stimmiger. */
export const HOUSE_SCALE = 1.7;

/** Kleiner Zufall, aber jedes Mal gleich (Fenster sollen nicht bei jedem Laden anders leuchten). */
export const hash = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Grundhöhe eines Hauses am Hang: oberste Ecke (das Haus soll nicht im Hang versinken), Wände reichen bis unter die tiefste. */
export function footing(box: CityBox, hf: HeightFn): { top: number; low: number } {
  const cos = Math.cos(box.ang);
  const sin = Math.sin(box.ang);
  let top = -Infinity;
  let low = Infinity;
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = box.cx + ((u * box.w) / 2) * cos - ((v * box.d) / 2) * sin;
    const y = box.cy + ((u * box.w) / 2) * sin + ((v * box.d) / 2) * cos;
    const h = hf(x, y);
    top = Math.max(top, h);
    low = Math.min(low, h);
  }
  return { top, low };
}

/** Stockwerke eines Hauses (wie bei den Fenstern): Anzahl und Höhe je Geschoss. */
export function storeys(H: number): { rows: number; cellH: number } {
  const rows = Math.max(1, Math.min(4, Math.floor(H / 5)));
  return { rows, cellH: (H - 0.8) / rows };
}
