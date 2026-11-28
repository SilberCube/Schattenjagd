/** Beschriftungen des Stadtplans Nebelhafen (rein optisch, keine Spielregeln). */
import { DISTRICTS, ZONES, coastX, riverCenterY, shapeBounds, shapeCenter } from '../game';
import type { GameMap } from '../game';

export interface Label {
  text: string;
  x: number;
  y: number;
  size: number;
  rotate?: number;
  kind: 'district' | 'water' | 'park' | 'landmark';
}

const riverAngle = (x: number) => (Math.atan(((riverCenterY(x + 5) - riverCenterY(x - 5)) / 10)) * 180) / Math.PI;

export const LABELS: Label[] = [
  ...DISTRICTS.map((d): Label => ({
    text: d.name.toUpperCase(),
    x: d.cx,
    y: d.cy,
    size: d.name.length > 12 ? 11 : 14,
    kind: 'district',
  })),
  ...[260, 720, 1180].map((x): Label => ({ text: 'Nebel', x, y: riverCenterY(x) + 1, size: 15, kind: 'water', rotate: riverAngle(x) })),
  { text: 'Nebelbucht', x: coastX(330) + 55, y: 330, size: 15, kind: 'water', rotate: 90 },
  ...ZONES.map((z): Label => {
    const b = shapeBounds(z.shape);
    const [cx] = shapeCenter(z.shape);
    const park = z.kind === 'park' || z.kind === 'friedhof' || z.kind === 'burg';
    return { text: z.name, x: cx, y: b.maxY - (park ? 9 : -9), size: 8.5, kind: park ? 'park' : 'landmark' };
  }),
];

const NAMES = [
  'Lindenallee', 'Rosenweg', 'Schmiedgasse', 'Am Deich', 'Kanalstraße', 'Brückenstraße', 'Werftstraße', 'Hafenstraße',
  'Mühlenweg', 'Südring', 'Nordring', 'Gartenweg', 'Parkallee', 'Burgstraße', 'Domgasse', 'Fischmarkt', 'Uferweg',
  'Kastanienallee', 'Glockengasse', 'Laternenweg', 'Schifferstraße', 'Ankerplatz', 'Turmstraße', 'Bahnhofstraße',
  'Rennbahnweg', 'Seilergasse', 'Nebelweg', 'Leuchtturmweg', 'Weberstraße', 'Hopfengasse', 'Ulmenweg', 'Salzstraße',
  'Kirschweg', 'Hafentor', 'Krähenweg', 'Möwenstraße', 'Brunnenstraße', 'Ostwall', 'Westwall', 'Unigasse',
];

/**
 * Straßennamen auf längeren Straßen, gleichmäßig über die Stadt verteilt.
 * Liefert [Feld A, Feld B, Name].
 */
export function streetNames(map: GameMap): [number, number, string][] {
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
    if (chosen.length >= NAMES.length) break;
    if (chosen.some((o) => Math.hypot(o.mx - c.mx, o.my - c.my) < 120)) continue;
    if (LABELS.some((l) => Math.hypot(l.x - c.mx, l.y - c.my) < 40)) continue;
    chosen.push(c);
  }
  return chosen.map((c, i) => [c.e.a, c.e.b, NAMES[i]]);
}
