/**
 * Geländehöhen der Modellstadt (Karteneinheiten über dem Wasserspiegel).
 * Nebelhafen ist flach; die Nebelinsel hat sanfte Hügel mit Burgruine, die Felsenburg einen
 * richtigen Berg (Höhen aus derselben Funktion wie die Höhenlinien im Stadtbild).
 * Wasser liegt immer auf Höhe 0.
 */
import { felsenHeight } from '../game/city/felsenburg';
import { geoOf } from '../game';
import type { GameMap } from '../game';

export type HeightFn = (x: number, y: number) => number;

const flat: HeightFn = () => 0;

const smooth = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
const bump = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));

/** Höhe des Berges der Felsenburg (Gipfel ≈ 230). */
const FELSEN_SCALE = 230;

/** Nebelinsel: steigt von der Küste an, Kuppe mit der Burgruine, flacher Rücken zum Ostkap. */
function nebelinselHeight(x: number, y: number): number {
  // Abstand zur Küste über die Grund-Ellipse der Insel (0 = Mitte, 1 = Küste)
  const nx = (x - 600) / 455;
  const ny = (y - 410) / 300;
  const a = Math.atan2(ny, nx);
  const f = 1 + 0.1 * Math.sin(3 * a + 0.7) + 0.06 * Math.sin(5 * a + 2.1) + 0.04 * Math.sin(8 * a + 0.3);
  const r = Math.hypot(nx, ny) / f;
  const inland = smooth((1 - r) / 0.22);
  let h = 10 * inland;
  h += 46 * bump(x, y, 590, 215, 150, 110); // Burgruine
  h += 20 * bump(x, y, 330, 380, 160, 120); // Hochmoor
  h += 18 * bump(x, y, 900, 300, 190, 120); // Rücken zum Ostkap
  h += 3 * Math.sin(x / 70 + y / 90);
  return Math.max(0, 1.6 * h * inland);
}

/** Höhenfunktion der Karte; Wasser (Meer, See, Fluss) bleibt auf 0. */
export function heightOf(map: GameMap): HeightFn {
  const geo = geoOf(map);
  if (geo.id === 'nebelinsel') {
    return (x, y) => (geo.inSea([x, y]) ? 0 : nebelinselHeight(x, y));
  }
  if (geo.id === 'felsenburg') {
    const base = felsenHeight([760, 905]) * FELSEN_SCALE;
    return (x, y) => (geo.inSea([x, y]) ? 0 : Math.max(0, felsenHeight([x, y]) * FELSEN_SCALE - base + 2));
  }
  return flat;
}

/** Ist die Karte flach? (Dann sparen wir uns das Unterteilen des Bodens.) */
export function isFlat(h: HeightFn): boolean {
  return h === flat;
}
