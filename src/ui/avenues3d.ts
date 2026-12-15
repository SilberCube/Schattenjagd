/**
 * Alleebäume (Modellstadt und Stadtplan): In Villen- und Gründerzeitvierteln stehen gleich hinter dem Gehweg Bäume in
 * regelmäßigem Abstand, gleich groß gepflanzt – das gibt den Straßen ihren Viertelcharakter.
 * Frei bleiben Kreuzungen und Feldmarken (samt Haltestellen daneben), Laternen, Häuser, Wasser,
 * besondere Flächen (Parks, Märkte …) und Stellen, an denen schon ein Baum steht.
 */
import type { GameMap } from '../game';
import { geoOf } from '../game/cities';
import { inShape } from '../game/geography';
import { at, roadCurves } from './transitGeometry';
import type { CityBox, CityTree } from './cityGenerator';

/** Viertelstile mit Alleen und wie dicht dort gepflanzt wird (Abstand der Bäume) */
const AVENUE_STEP: Record<string, number> = { villen: 13, blockrand: 15 };
/** Abstand der Baumreihe von der Straßenmitte (Gehweg endet bei 6,75) */
const OFFSET = 8.8;
/** Kronengröße wie die kleineren Generator-Bäume, einheitlich wie frisch gepflanzt */
const SIZE = 2.5;

export function avenueTrees(map: GameMap, boxes: CityBox[], trees: CityTree[], avoid: [number, number, number, number][] = []): CityTree[] {
  const geo = geoOf(map);
  const curves = [...roadCurves(map).values()];
  // alle Straßen als Punktfolgen (für den Abstand zu anderen Straßen)
  const samples = curves.map(({ cv }) => Array.from({ length: 41 }, (_, i) => at(cv, i / 40)));
  const CELL = 24;
  const grid = new Map<number, { x: number; y: number; road: number }[]>();
  const key = (cx: number, cy: number) => cx * 4096 + cy;
  samples.forEach((pts, road) => {
    for (const p of pts) {
      const k = key(Math.floor(p.x / CELL), Math.floor(p.y / CELL));
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push({ x: p.x, y: p.y, road });
    }
  });
  /** Liegt der Punkt näher als `d` an einer anderen Straße als `self`? */
  const nearOtherRoad = (x: number, y: number, self: number, d: number) => {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const p of grid.get(key(cx + i, cy + j)) ?? []) if (p.road !== self && Math.hypot(p.x - x, p.y - y) < d) return true;
    return false;
  };
  const inBox = (x: number, y: number, pad: number) =>
    boxes.some((b) => {
      const dx = x - b.cx;
      const dy = y - b.cy;
      if (Math.abs(dx) > b.w + b.d + pad || Math.abs(dy) > b.w + b.d + pad) return false;
      const c = Math.cos(b.ang);
      const s = Math.sin(b.ang);
      return Math.abs(dx * c + dy * s) <= b.w / 2 + pad && Math.abs(-dx * s + dy * c) <= b.d / 2 + pad;
    });
  const placed: CityTree[] = [];
  const free = (x: number, y: number) => {
    if (map.nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 20)) return false;
    if (geo.inRiver([x, y], 4) || geo.inSea([x, y], 3)) return false;
    if (geo.zones.some((z) => inShape([x, y], z.shape, -4))) return false;
    if (avoid.some(([x0, y0, x1, y1]) => x >= x0 - 2 && x <= x1 + 2 && y >= y0 - 2 && y <= y1 + 2)) return false;
    if (inBox(x, y, 2.2)) return false;
    if (trees.some((t) => Math.abs(t.x - x) < 5 && Math.abs(t.y - y) < 5)) return false;
    return !placed.some((t) => Math.abs(t.x - x) < 6 && Math.abs(t.y - y) < 6);
  };

  curves.forEach(({ cv }, road) => {
    const pts = samples[road];
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const len = cum[cum.length - 1];
    const mid = at(cv, 0.5);
    const step = AVENUE_STEP[geo.districtAt([mid.x, mid.y]).style];
    if (!step || len < 50) return;
    // Bäume gleichmäßig über die Straße verteilt, mit Abstand zu den Enden (Kreuzungsplätze)
    const n = Math.floor((len - 24) / step);
    const start = (len - n * step) / 2;
    for (let k = 0; k <= n; k++) {
      const s = start + k * step;
      // Laternen stehen bei 34, 106, 178 … (city3d streetLamps) – dort eine Lücke lassen
      const lamp = (((s - 34) % 72) + 72) % 72;
      if (lamp < 6 || lamp > 66) continue;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < s) i++;
      const a = pts[i - 1];
      const b = pts[i];
      const f = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      for (const side of [1, -1]) {
        const x = a.x + dx * f + (-dy / l) * OFFSET * side;
        const y = a.y + dy * f + (dx / l) * OFFSET * side;
        // nur im Viertel selbst, nicht auf eine Nachbarstraße
        if (!AVENUE_STEP[geo.districtAt([x, y]).style]) continue;
        if (nearOtherRoad(x, y, road, OFFSET - 0.5) || !free(x, y)) continue;
        placed.push({ x, y, r: SIZE, kind: 'tree' });
      }
    }
  });
  return placed;
}
