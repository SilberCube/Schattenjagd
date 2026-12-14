/**
 * Plätze in den Parks (Musikpavillon, Springbrunnen, Spielplatz) – ohne three.js, damit der
 * 2D-Stadtplan sie genauso zeichnen kann wie die Modellstadt (landmarks3d.ts setzt dort die Modelle).
 */
import { PARK_LAKE, geoOf, inShape, inWaterOf, shapeBounds, shapeCenter } from '../game';
import type { GameMap } from '../game';
import { at, curveOf, roadCurves } from './transitGeometry';
import { heightOf } from './terrain3d';
/**
 * Musikpavillon je Park: eine freie Wiesenstelle möglichst nahe der Parkmitte – weit genug weg von
 * Feldern, Straßen, Wasser und (Stadtpark) Parksee und Glashaus. Die Treppe zeigt zur nächsten Straße.
 * Außerdem vier Laternen auf den Diagonalen (siehe pavilionLamps).
 */
const pavilionCache = new WeakMap<GameMap, { x: number; y: number; rot: number }[]>();

export function pavilions(map: GameMap): { x: number; y: number; rot: number }[] {
  const hit = pavilionCache.get(map);
  if (hit) return hit;
  const geo = geoOf(map);
  const parks = geo.zones.filter((z) => z.kind === 'park');
  if (!parks.length) return [];
  const road: [number, number][] = [];
  for (const { cv } of roadCurves(map).values()) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 4));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      road.push([p.x, p.y]);
    }
  }
  // auch Metro-, Fähr- und sonstige Verbindungen (als Strecke zwischen den Feldern) freihalten
  const nodeAt = new Map(map.nodes.map((n) => [n.id, n]));
  const lines: [number, number][] = [];
  for (const e of map.edges) {
    if (!nodeAt.has(e.a) || !nodeAt.has(e.b)) continue;
    // gebogen wie im Spiel gezeichnet (Metro-/Seilbahnbögen weichen weit von der Geraden ab)
    const cv = curveOf(e, nodeAt, map);
    const n = Math.max(4, Math.ceil((Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.3) / 4));
    for (let k = 0; k <= n; k++) {
      const p = at(cv, k / n);
      lines.push([p.x, p.y]);
    }
  }
  const hf = heightOf(map);
  const out: { x: number; y: number; rot: number }[] = [];
  const fountains: { x: number; y: number }[] = [];
  const playgrounds: { x: number; y: number; rot: number; lift: number }[] = [];
  for (const z of parks) {
    const [cx, cy] = shapeCenter(z.shape);
    const b = shapeBounds(z.shape);
    // Kandidaten nach Abstand zur Parkmitte; der erste, der alle Prüfungen besteht, gewinnt
    const cand: [number, number, number][] = [];
    for (let x = b.minX; x <= b.maxX; x += 4) for (let y = b.minY; y <= b.maxY; y += 4) cand.push([x, y, Math.hypot(x - cx, y - cy)]);
    cand.sort((p, q) => p[2] - q[2]);
    const close = (pts: [number, number][], x: number, y: number, r: number) =>
      pts.some(([px, py]) => Math.abs(px - x) < r && Math.abs(py - y) < r && Math.hypot(px - x, py - y) < r);
    /** Erster Kandidat mit Radius r ganz im Park und Abstand `gap` zu Feldern, Straßen, Linien, Wasser */
    let lift = 0;
    const find = (r: number, gap: number, avoid: [number, number][], level = Infinity) => {
      for (const [x, y] of cand) {
        if (!inShape([x, y], z.shape) || [0, 1, 2, 3, 4, 5, 6, 7].some((k) => !inShape([x + Math.cos(k * 0.785) * r, y + Math.sin(k * 0.785) * r], z.shape))) continue;
        // level: größter erlaubter Höhenunterschied auf dem Kreis (flache Fläche ohne Sockel)
        if (level < Infinity) {
          const hs = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => hf(x + Math.cos(k * 0.785) * r, y + Math.sin(k * 0.785) * r));
          if (Math.max(...hs) - Math.min(...hs) > level) continue;
          lift = Math.max(0, Math.max(...hs) - hf(x, y));
        }
        if (map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < gap + 8)) continue;
        if (z.id === 'stadtpark') {
          if (((x - PARK_LAKE.cx) / (PARK_LAKE.rx + gap + 2)) ** 2 + ((y - PARK_LAKE.cy) / (PARK_LAKE.ry + gap + 2)) ** 2 < 1) continue;
          if (Math.hypot(x - 690, y - 132) < gap + 16) continue;
        }
        if (close(avoid, x, y, 48)) continue;
        if (close(road, x, y, gap) || close(lines, x, y, gap + 4)) continue;
        if (inWaterOf(geo, [x, y], gap + 2)) continue;
        return [x, y] as [number, number];
      }
      return null;
    };
    /** Drehung, mit der die Vorderseite eines Modells (Treppe, Bank) zur nächsten Straße zeigt */
    const towardRoad = (x: number, y: number) => {
      let near = Infinity;
      let rx = x;
      let ry = y + 1;
      for (const [px, py] of road) {
        const d = Math.hypot(px - x, py - y);
        if (d < near) {
          near = d;
          rx = px;
          ry = py;
        }
      }
      return Math.atan2(rx - x, ry - y);
    };
    // Pavillon (Sockel + Beete + Laternen ~ Radius 18)
    const pav = find(22, 24, []);
    if (pav) out.push({ x: pav[0], y: pav[1], rot: towardRoad(pav[0], pav[1]) });
    // Springbrunnen (Becken Radius 6) an einer zweiten freien Stelle, weit genug vom Pavillon
    const well = find(12, 16, pav ? [pav] : []);
    if (well) fountains.push({ x: well[0], y: well[1] });
    // Spielplatz (Sandfläche 27 × 19, Bank zur nächsten Straße) an einer dritten freien, flachen Stelle
    const play = find(17, 14, [pav, well].filter((p): p is [number, number] => !!p), 5);
    // am Hang auf eine Terrasse mit Stützmauer gehoben, bergseitig bündig
    if (play) playgrounds.push({ x: play[0], y: play[1], rot: towardRoad(play[0], play[1]), lift });
  }
  pavilionCache.set(map, out);
  fountainCache.set(map, fountains);
  playgroundCache.set(map, playgrounds);
  return out;
}

const fountainCache = new WeakMap<GameMap, { x: number; y: number }[]>();

/** Springbrunnen in den Parks (an einer zweiten freien Wiesenstelle, nicht am Pavillon) */
export function parkFountains(map: GameMap): { x: number; y: number }[] {
  pavilions(map);
  return fountainCache.get(map) ?? [];
}

const playgroundCache = new WeakMap<GameMap, { x: number; y: number; rot: number; lift: number }[]>();

/** Spielplätze in den Parks (dritte freie Wiesenstelle, Bank zur nächsten Straße) */
export function parkPlaygrounds(map: GameMap): { x: number; y: number; rot: number; lift: number }[] {
  pavilions(map);
  return playgroundCache.get(map) ?? [];
}

/** Vier Parklaternen auf den Diagonalen um jeden Musikpavillon (Kartenkoordinaten) */
export function pavilionLamps(map: GameMap): [number, number][] {
  return pavilions(map).flatMap((p) =>
    [1, 3, 5, 7].map((k): [number, number] => {
      // Diagonalen zur Treppenrichtung (Treppe zeigt nach (sin rot, cos rot))
      const a = Math.PI / 2 - p.rot + (k * Math.PI) / 4;
      return [p.x + Math.cos(a) * 17, p.y + Math.sin(a) * 17];
    }),
  );
}
