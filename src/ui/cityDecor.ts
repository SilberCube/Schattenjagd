/** Beschriftungen des Stadtplans je Stadt (rein optisch, keine Spielregeln). */
import { geoOf, shapeBounds, shapeCenter } from '../game';
import type { CityGeo, GameMap } from '../game';

export interface Label {
  text: string;
  x: number;
  y: number;
  size: number;
  rotate?: number;
  kind: 'district' | 'water' | 'park' | 'landmark';
}

const labelCache = new Map<string, Label[]>();

/** Viertel, Gewässer und Wahrzeichen einer Stadt. */
export function cityLabels(geo: CityGeo): Label[] {
  const hit = labelCache.get(geo.id);
  if (hit) return hit;
  const labels: Label[] = [
    ...geo.districts.map((d): Label => ({
      text: d.name.toUpperCase(),
      x: d.cx,
      y: d.cy,
      size: d.name.length > 12 ? 11 : 14,
      kind: 'district',
    })),
    ...geo.waterLabels.map((w): Label => ({ ...w, kind: 'water' })),
    ...geo.zones.map((z): Label => {
      const b = shapeBounds(z.shape);
      const [cx] = shapeCenter(z.shape);
      const green = ['park', 'friedhof', 'burg', 'moor', 'ruine'].includes(z.kind);
      return { text: z.name, x: cx, y: b.maxY - (green ? 9 : -9), size: 8.5, kind: green ? 'park' : 'landmark' };
    }),
  ];
  labelCache.set(geo.id, labels);
  return labels;
}

/**
 * Straßennamen auf längeren Straßen, gleichmäßig über die Stadt verteilt.
 * Liefert [Feld A, Feld B, Name].
 */
export function streetNames(map: GameMap): [number, number, string][] {
  const geo = geoOf(map);
  const names = geo.streetNames;
  const labels = cityLabels(geo);
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const cands = map.edges
    .filter((e) => e.transport === 'rad')
    .map((e) => {
      const a = pos.get(e.a)!;
      const b = pos.get(e.b)!;
      return { e, len: Math.hypot(b.x - a.x, b.y - a.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    })
    .filter((c) => c.len > 78)
    .sort((x, y) => y.len - x.len);
  const chosen: typeof cands = [];
  for (const c of cands) {
    if (chosen.length >= names.length) break;
    if (chosen.some((o) => Math.hypot(o.mx - c.mx, o.my - c.my) < 120)) continue;
    if (labels.some((l) => Math.hypot(l.x - c.mx, l.y - c.my) < 40)) continue;
    chosen.push(c);
  }
  return chosen.map((c, i) => [c.e.a, c.e.b, names[i]]);
}
