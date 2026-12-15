/**
 * Lage der Trockenmauern an steilen Bergstraßen ohne three.js: Abschnitte auf der Talseite gleich hinter
 * dem Gehweg. Die Modellstadt (drywalls3d.ts) mauert sie auf, der Stadtplan (cityPlanExtras.ts) zeichnet sie.
 */
import { geoOf, inWaterOf } from '../game';
import type { GameMap } from '../game';
import type { CityBox } from './cityGenerator';
import { at, roadCurves } from './transitGeometry';
import { isFlat } from './terrain3d';
import type { HeightFn } from './terrain3d';

/** wie roads3d: halbe Gesamtbreite mit Gehweg, Fahrbahnhöhe, Anhebung am Hang, Kreuzungsplätze */
export const SIDE = 6.75;
export const ROAD_Y = 0.3;
export const LIFT = 0.6;
export const PLAZA = 10;
/** ab diesem Quergefälle (Höhe je Einheit) bekommt die Talseite eine Mauer */
export const STEEP = 0.26;
export const SEG = 2.4;

export interface WallPt { x: number; z: number; y0: number; y1: number; nx: number; nz: number }


export function wallRuns(map: GameMap, hf: HeightFn, boxes: CityBox[]): WallPt[][] {
  if (isFlat(hf)) return [];
  const geo = geoOf(map);
  const runs: WallPt[][] = [];
  const nearHouse = (x: number, y: number) =>
    boxes.some((b) => Math.abs(b.cx - x) < 24 && Math.abs(b.cy - y) < 24 && Math.hypot(b.cx - x, b.cy - y) < Math.max(b.w, b.d) / 2 + 6);
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.1;
    const n = Math.max(2, Math.ceil(len / SEG));
    let run: WallPt[] = [];
    let runSide = 0;
    const flush = () => {
      if (run.length >= 3) runs.push(run);
      run = [];
    };
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const p = at(cv, t);
      const q = at(cv, Math.min(1, t + 0.01));
      const o = at(cv, Math.max(0, t - 0.01));
      const dl = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      const nx = -(q.y - o.y) / dl;
      const ny = (q.x - o.x) / dl;
      const cross = (hf(p.x + nx * 10, p.y + ny * 10) - hf(p.x - nx * 10, p.y - ny * 10)) / 20;
      // Talseite: dort, wo es tiefer liegt
      const side = cross > 0 ? -1 : 1;
      const wx = p.x + nx * side * (SIDE + 0.45);
      const wy = p.y + ny * side * (SIDE + 0.45);
      const ok =
        Math.abs(cross) >= STEEP &&
        Math.hypot(p.x - cv.a.x, p.y - cv.a.y) > PLAZA + 3 && Math.hypot(p.x - cv.b.x, p.y - cv.b.y) > PLAZA + 3 &&
        !inWaterOf(geo, [wx, wy], 2) && !nearHouse(wx, wy);
      if (!ok || (run.length && side !== runSide)) flush();
      if (!ok) continue;
      runSide = side;
      const ex = p.x + nx * side * SIDE;
      const ey = p.y + ny * side * SIDE;
      run.push({
        x: wx, z: wy,
        // Oberkante gut 0,8 über dem Gehweg, Fuß unter dem tieferen Gelände
        y1: hf(ex, ey) + LIFT + ROAD_Y + 0.85,
        y0: Math.min(hf(wx, wy), hf(ex, ey)) - 0.4,
        nx: nx * side, nz: ny * side,
      });
    }
    flush();
  }
  return runs;
}
