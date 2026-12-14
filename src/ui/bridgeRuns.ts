/**
 * Lage der Straßenbrücken über dem Fluss, ohne three.js – für die Modellstadt (bridges3d.ts)
 * und den Stadtplan (Pfeiler im TransitLayer).
 */
import { geoOf } from '../game';
import type { GameMap } from '../game';
import { at, roadCurves, tangentAt } from './transitGeometry';

/** gewünschter Abstand der Pfeiler */
export const SPAN = 11;

export interface BridgeRun {
  /** Punkt, Fahrtrichtung (Einheitsvektor) und Querrichtung bei Bruchteil f ∈ [0, 1] der Brücke */
  frame(f: number): { x: number; y: number; tx: number; ty: number; nx: number; ny: number };
  /** Länge über Wasser */
  len: number;
}

/** Brückenstücke aller Straßen: zusammenhängende Abschnitte über dem Fluss (wie roads3d). */
export function bridgeRuns(map: GameMap): BridgeRun[] {
  const geo = geoOf(map);
  const out: BridgeRun[] = [];
  for (const { cv } of roadCurves(map).values()) {
    const N = 400;
    let start = -1;
    for (let i = 0; i <= N + 1; i++) {
      const inside = i <= N && geo.inRiver(((p) => [p.x, p.y] as [number, number])(at(cv, i / N)), 2);
      if (inside && start < 0) start = i;
      if (!inside && start >= 0) {
        const t0 = start / N;
        const t1 = (i - 1) / N;
        start = -1;
        if (t1 <= t0) continue;
        const frame = (f: number) => {
          const t = t0 + (t1 - t0) * f;
          const p = at(cv, t);
          const tg = tangentAt(cv, t);
          const l = Math.hypot(tg.x, tg.y) || 1;
          return { x: p.x, y: p.y, tx: tg.x / l, ty: tg.y / l, nx: -tg.y / l, ny: tg.x / l };
        };
        let len = 0;
        let prev = at(cv, t0);
        for (let k = 1; k <= 20; k++) {
          const p = at(cv, t0 + ((t1 - t0) * k) / 20);
          len += Math.hypot(p.x - prev.x, p.y - prev.y);
          prev = p;
        }
        if (len > 8) out.push({ frame, len });
      }
    }
  }
  return out;
}

/** Laternen an beiden Brückenenden, je eine auf jedem Gehweg; bei langen Brücken auch in der Mitte. */
export function bridgeLampXY(map: GameMap): [number, number][] {
  const out: [number, number][] = [];
  for (const r of bridgeRuns(map)) {
    const fs = [Math.min(0.2, 3 / r.len), 1 - Math.min(0.2, 3 / r.len)];
    if (r.len > 70) fs.push(0.5);
    for (const f of fs) {
      const q = r.frame(f);
      for (const s of [-1, 1]) out.push([q.x + q.nx * 5.9 * s, q.y + q.ny * 5.9 * s]);
    }
  }
  return out;
}

