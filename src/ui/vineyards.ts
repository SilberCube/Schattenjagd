/**
 * Weinberge (Felsenburg): ein paar Waldstücke an sonnigen Südhängen werden zu Rebzeilen – am
 * westlichen Seehang zwischen Kurpark und Klarsee und oberhalb von Adlerwand und Teufelsplatte.
 * Nur Kulisse: Häuser, Straßen, Zonen und Felder bleiben, wo sie sind; auf den Flächen entfallen
 * lediglich Bäume und Rasenflecken. Stadtplan (cityGenerator) und Modellstadt (vegetation3d)
 * nutzen dieselben Zeilen.
 */
import { pointInPolygon } from '../game';
import type { CityId, Pt } from '../game';

/** Flächen je Stadt (Kartenkoordinaten) */
export const VINEYARDS: Partial<Record<CityId, Pt[][]>> = {
  felsenburg: [
    // Seehang West: unterhalb des Kurparks bis ans Ufer
    [[296, 734], [440, 730], [520, 712], [600, 708], [612, 790], [560, 838], [420, 846], [296, 826]],
    // über der Adlerwand (Abbruchkante 640/322 – 770/292 bleibt frei)
    [[612, 252], [730, 246], [738, 282], [650, 306], [612, 298]],
    // über der Teufelsplatte (Kante 1040/438 – 1230/486)
    [[995, 404], [1145, 404], [1150, 448], [1040, 428], [995, 428]],
  ],
};

/** Abstand der Rebzeilen und der Stöcke in einer Zeile */
export const VINE_ROW = 3.4;
export const VINE_STEP = 2.2;

export function inVineyard(city: CityId, p: Pt): boolean {
  return (VINEYARDS[city] ?? []).some((poly) => pointInPolygon(p, poly));
}

export interface VineRow {
  /** Stöcke der Zeile, der Reihe nach */
  pts: Pt[];
  /** Richtung der Zeile (Winkel in der Karte, x nach rechts, y nach unten) */
  ang: number;
}

/**
 * Rebzeilen: quer zum Hang (entlang der Höhenlinie in der Mitte der Fläche), in festen Abständen.
 * ok(p) sagt, ob an einem Punkt ein Stock stehen darf (keine Straße, kein Haus …); Zeilen
 * werden an solchen Stellen unterbrochen.
 */
export function vineRows(city: CityId, elevation: ((p: Pt) => number) | undefined, ok: (p: Pt) => boolean): VineRow[] {
  const out: VineRow[] = [];
  for (const poly of VINEYARDS[city] ?? []) {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    // Hangrichtung in der Mitte → Zeilen quer dazu
    let gx = 0;
    let gy = 1;
    if (elevation) {
      gx = elevation([cx + 4, cy]) - elevation([cx - 4, cy]);
      gy = elevation([cx, cy + 4]) - elevation([cx, cy - 4]);
      const l = Math.hypot(gx, gy);
      if (l < 1e-9) {
        gx = 0;
        gy = 1;
      } else {
        gx /= l;
        gy /= l;
      }
    }
    // Zeilenrichtung (Höhenlinie) und Versatz zwischen den Zeilen (bergauf/bergab)
    const dx = -gy;
    const dy = gx;
    const ang = Math.atan2(dy, dx);
    const R = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 4;
    for (let o = -R; o <= R; o += VINE_ROW) {
      let cur: Pt[] = [];
      const flush = () => {
        if (cur.length >= 3) out.push({ pts: cur, ang });
        cur = [];
      };
      for (let s = -R; s <= R; s += VINE_STEP) {
        const p: Pt = [cx + dx * s + gx * o, cy + dy * s + gy * o];
        if (pointInPolygon(p, poly) && ok(p)) cur.push(p);
        else flush();
      }
      flush();
    }
  }
  return out;
}
