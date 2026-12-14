/**
 * Lagen der Wahrzeichen (reine Daten, ohne three.js): von landmarks3d.ts für die Modellstadt und vom
 * Stadtplan (cityGenerator über shoreSpots.ts) genutzt, damit beide dieselben Plätze kennen.
 */
import { PARK_LAKE, coastX, geoOf, shapeBounds, shapeCenter } from '../game';
import type { GameMap, Zone } from '../game';
import { ferryRoute, resample } from './waterway';
import { parkPlaygrounds, pavilions } from './parkSpots';

export interface Placement {
  model: string;
  /** Kartenkoordinaten der Modellmitte */
  x: number;
  y: number;
  /** Drehung gegen den Uhrzeigersinn von oben (0 = Modell-Osten zeigt nach Osten) */
  rot: number;
  /** Rechteck [x0, y0, x1, y1]: Häuser und Bäume des Generators, deren Mitte hier liegt, entfallen */
  clear?: [number, number, number, number];
  /** Weitere vom Modell belegte Flächen (z. B. Stege ins Wasser): räumen nichts, halten aber Kulissen fern */
  taken?: [number, number, number, number][];
  /** Vergrößerung (Standard 1) */
  scale?: number;
  /** Höher setzen als das Gelände in der Modellmitte (Modelle am Hang, deren Fundament in den Hang reicht) */
  lift?: number;
  /** Schwimmt auf dem Wasser (schaukelt leicht) */
  float?: boolean;
  /** Rauch aus dieser Stelle (Modellkoordinaten, y nach oben) */
  smoke?: [number, number, number];
  /** Bewegliches Teil (eigenes Modell), sitzt an `at` (Modellkoordinaten, y nach oben) und dreht sich */
  spin?: { model: string; at: [number, number, number]; axis: 'x' | 'y' | 'z'; speed: number; gondolas?: boolean };
  /** Wehende Fahnen: obere Mastecke in Modellkoordinaten (y nach oben), Tuchlänge, Farbe, ggf. eigener Mast */
  flags?: { at: [number, number, number]; size: number; color: string; pole?: boolean | number }[];
  /** Modellteile mit diesem Materialnamen ausblenden (z. B. die starre Fahne, wenn eine wehende kommt) */
  hide?: string;
}

/** Bootsverleih am Nordufer des Parksees (Nebelhafen): Steg-Ursprung an der Uferlinie, Steg läuft 18 nach Süden */
export const PARK_JETTY = { x: PARK_LAKE.cx, y: PARK_LAKE.cy - PARK_LAKE.ry };

/** Riesenrad: Radius bis zur Gondelaufhängung, Zahl der Gondeln (wie im Blender-Skript) */
export const WHEEL_R = 22;
export const GONDOLAS = 12;

/** So viel höher als das Gelände in der Zonenmitte steht das Bergkloster (Felsenburg) */
export const KLOSTER_LIFT = 2;

/** Lage der Holzstege des Fischerhafens (Modell-x, wie in tools/blender/wahrzeichen3.py) */
const FISCHER_STEGE = [-53, 6, 51];

/** Wahrzeichen, die zu einer Zonenart gehören – auf jeder Karte, die so eine Zone hat. */
function zonePlaces(z: Zone): Placement[] {
  const [cx, cy] = shapeCenter(z.shape);
  const b = shapeBounds(z.shape);
  const bounds: [number, number, number, number] = [b.minX, b.minY, b.maxX, b.maxY];
  switch (z.kind) {
    case 'bahnhof':
      // zwei Fahnen auf kurzen Masten an den Ecken des Mittelrisalits (Blender: x ±11, Y1 + 0,8, Oberkante 21; at = Mastspitze)
      return [{
        model: 'bahnhof', x: cx, y: cy, rot: 0, clear: bounds,
        flags: [-11, 11].map((x, k) => ({ at: [x, 29, -23.8] as [number, number, number], size: 5, color: ['#2f5d8a', '#c8372c'][k], pole: 8 })),
      }];
    case 'uni':
      return [{ model: 'uni', x: cx, y: cy, rot: 0, clear: bounds }];
    case 'stadion':
      return [{
        model: 'stadion', x: cx, y: cy, rot: 0, clear: bounds,
        flags: [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy], k) => ({
          at: [sx * (b.maxX - cx) * 0.97, 20, sy * (b.maxY - cy) * 0.97] as [number, number, number],
          size: 6,
          color: ['#c8372c', '#f2efe6', '#2f5d8a', '#e3b23c'][k],
          pole: true,
        })),
      }];
    case 'rennbahn':
      // Zäune folgen der Bahn im Stadtplan; Tribüne außen an der Nordgeraden ersetzt den Klotz
      return [{ model: 'rennbahn', x: cx, y: cy, rot: 0, clear: [cx - 36, b.minY - 10, cx + 36, b.minY + 13] }];
    case 'muehle':
      return [{ model: 'muehle', x: cx, y: cy, rot: 0, clear: [cx - 12, cy - 12, cx + 12, cy + 12], spin: { model: 'muehle_fluegel', at: [-5.6, 20.2, 0], axis: 'x', speed: 0.45 } }];
    case 'burg': {
      // Mauerring wie im Stadtplan: Mitte leicht nordwestlich der Zonenmitte
      const x = cx - 6;
      const y = cy - 12;
      return [{ model: 'burg', x, y, rot: 0, scale: 1.3, clear: [x - 45, y - 32, x + 45, y + 32], hide: 'fahne', flags: [{ at: [0, 34.8, -2], size: 6, color: '#c8372c' }] }];
    }
    case 'ruine':
      return [{ model: 'ruine', x: cx, y: cy, rot: 0, clear: [cx - 36, cy - 26, cx + 36, cy + 26] }];
    case 'kloster':
      // am Hang: angehoben, damit der Berg nicht durch den Klostergarten ragt (Fundament im Modell)
      return [{ model: 'kloster', x: cx, y: cy, rot: 0, clear: bounds, lift: KLOSTER_LIFT }];
    case 'strandbad':
      // wehende Fahne am Mast neben dem Badehaus (Blender: bx1 + 3, by0, 10,8)
      return [{ model: 'strandbad', x: cx, y: cy, rot: 0, clear: bounds, hide: 'fahne', flags: [{ at: [-28.5, 10.8, -16], size: 4, color: '#c8372c' }] }];
    case 'fischerhafen':
      return [
        {
          model: 'fischerhafen',
          x: cx,
          y: cy,
          rot: 0,
          clear: bounds,
          // drei Holzstege (6 breit, bis 28 über die Kaimauer hinaus)
          taken: FISCHER_STEGE.map((sx): [number, number, number, number] => [cx + sx - 4, b.maxY - 3, cx + sx + 4, b.maxY + 31]),
        },
        { model: 'kutter_blau', x: cx + 30, y: b.maxY + 16, rot: Math.PI / 2 + 0.1, float: true },
      ];
    case 'friedhof':
      return [{ model: 'kapelle', x: cx, y: cy, rot: 0, clear: [cx - 9, cy - 14, cx + 9, cy + 8] }];
    case 'kirmes': {
      const wx = cx - 18;
      const wy = cy - 6;
      return [
        { model: 'riesenrad_gestell', x: wx, y: wy, rot: 0, clear: [wx - 14, wy - 10, wx + 14, wy + 10], spin: { model: 'riesenrad_rad', at: [0, 30, 0], axis: 'z', speed: 0.06, gondolas: true } },
        { model: 'karussell', x: cx + 28, y: cy + 14, rot: 0, clear: [cx + 17, cy + 3, cx + 39, cy + 25], spin: { model: '', at: [0, 0, 0], axis: 'y', speed: 0.5 } },
      ];
    }
    default:
      return [];
  }
}

/** Wunschplätze für Ruderboote auf dem Klarsee (Felsenburg): Kartenkoordinaten und Drehung */
const KLARSEE_BOATS: [number, number, number][] = [
  [330, 905, 0.4], [345, 925, 2.6], [610, 845, 1.1], [700, 900, -0.5], [905, 860, 2.0],
  [1000, 930, 0.2], [1290, 905, -1.2], [1310, 925, 1.9], [470, 960, 2.9],
];
const BOAT_COLORS = ['ruderboot_gruen', 'ruderboot_weiss', 'ruderboot_blau'];

/**
 * Ruderboote auf dem Klarsee: zwei liegen am Strandbad-Steg, ein paar treiben draußen.
 * Wer der Fähre im Weg wäre oder zu nah am Ufer läge, entfällt.
 */
export function lakeBoats(map: GameMap): Placement[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg') return [];
  // Fährwege übers Wasser (wie die Boote sie fahren)
  const ferry = map.edges.filter((e) => e.transport === 'faehre').flatMap((e) => resample(ferryRoute(map, e).water, 6));
  const free = (x: number, y: number) =>
    geo.inSea([x, y], -7) && ferry.every((q) => Math.hypot(q.x - x, q.y - y) > 26) && map.nodes.every((n) => Math.hypot(n.x - x, n.y - y) > 22);
  const out: Placement[] = [];
  // am Steg des Strandbads (der Steg läuft von der Zonenmitte nach Süden ins Wasser)
  const bad = geo.zones.find((z) => z.kind === 'strandbad');
  if (bad) {
    const [cx] = shapeCenter(bad.shape);
    const b = shapeBounds(bad.shape);
    for (const [dx, k] of [[7, 0], [-7, 1]] as const) {
      const x = cx + dx;
      const y = b.maxY + 23 - k * 4;
      if (geo.inSea([x, y], -3)) out.push({ model: BOAT_COLORS[k], x, y, rot: -Math.PI / 2 + (k ? 0.06 : -0.05), float: true });
    }
  }
  KLARSEE_BOATS.forEach(([x, y, rot], i) => {
    if (free(x, y)) out.push({ model: BOAT_COLORS[(i + 2) % 3], x, y, rot, float: true });
  });
  return out;
}

/** Alle schwimmenden Boote einer Karte (für die Prüfung, dass keins an Land liegt). */
export function floatingPlaces(map: GameMap): Placement[] {
  return placesFor(map).filter((p) => p.float);
}

/** Flächen, die Wahrzeichen belegen (für Kulisse, die dort nicht stehen darf). */
export function landmarkClears(map: GameMap): [number, number, number, number][] {
  return placesFor(map).flatMap((p) => [...(p.clear ? [p.clear] : []), ...(p.taken ?? [])]);
}

export { parkFountains, parkPlaygrounds, pavilionLamps, pavilions } from './parkSpots';

export function placesFor(map: GameMap): Placement[] {
  const geo = geoOf(map);
  const zones = [...geo.zones.flatMap(zonePlaces), ...lakeBoats(map), ...pavilions(map).map((p): Placement => ({ model: 'pavillon', x: p.x, y: p.y, rot: p.rot, clear: [p.x - 15, p.y - 15, p.x + 15, p.y + 15] })),
    ...parkPlaygrounds(map).map((p): Placement => ({ model: 'spielplatz', x: p.x, y: p.y, rot: p.rot, lift: p.lift, clear: [p.x - 15, p.y - 15, p.x + 15, p.y + 15] })),
  ];
  if (geo.id !== 'nebelhafen') return zones;
  const out: Placement[] = [
    ...zones,
    // Dom ersetzt die Klötze am Westrand des Marktplatzes, Rathaus steht an der Ostseite
    { model: 'dom', x: 543, y: 379.5, rot: 0, clear: [510, 362, 576, 397] },
    // Rathaus mit Stadtfahne auf dem Treppengiebel zum Markt
    { model: 'rathaus', x: 574, y: 377, rot: 0, clear: [562, 364, 587, 391], flags: [{ at: [-10.35, 33, 0], size: 4, color: '#2f5d8a', pole: 5.9 }] },
    // Bootsverleih: Steg mit Kassenhäuschen, Boote am Steg und draußen auf dem See
    { model: 'bootssteg', x: PARK_JETTY.x, y: PARK_JETTY.y, rot: 0, clear: [PARK_JETTY.x - 6, PARK_JETTY.y - 9, PARK_JETTY.x + 9, PARK_JETTY.y] },
    { model: 'ruderboot_gruen', x: PARK_JETTY.x - 3.4, y: PARK_JETTY.y + 9, rot: -Math.PI / 2 + 0.05, float: true },
    { model: 'ruderboot_weiss', x: PARK_JETTY.x + 3.4, y: PARK_JETTY.y + 7, rot: -Math.PI / 2 - 0.04, float: true },
    { model: 'ruderboot_blau', x: PARK_JETTY.x - 1.5, y: PARK_JETTY.y + 21.5, rot: Math.PI + 0.06, float: true },
    { model: 'ruderboot_weiss', x: PARK_LAKE.cx - 26, y: PARK_LAKE.cy + 8, rot: 0.7, float: true },
    { model: 'ruderboot_gruen', x: PARK_LAKE.cx + 24, y: PARK_LAKE.cy + 2, rot: 2.3, float: true },
    // Speicher am Westende des Containerhafens
    { model: 'speicher', x: 1276, y: 681, rot: 0, clear: [1263, 664, 1290, 699] },
    // Werft: Schiffsrumpf im Bau unter dem Portalkran, südlich des Schriftzugs (tools/blender/werft.py)
    { model: 'werft_helling', x: 1222, y: 770, rot: 0, clear: [1195, 759, 1249, 781], taken: [[1220, 758, 1228, 782]] },
    // Schiffe vor der Küste
    { model: 'dampfer', x: coastX(722) + 52, y: 722, rot: Math.PI / 2, float: true, smoke: [-4, 17.6, 0] },
    { model: 'kutter_blau', x: coastX(640) + 17, y: 640, rot: Math.PI / 2 + 0.35, float: true },
    { model: 'kutter_rot', x: coastX(808) + 15, y: 808, rot: Math.PI / 2 - 0.25, float: true },
  ];
  // Kräne an der Kaikante, die Ausleger übers Wasser
  [676, 710, 744, 778].forEach((y, i) => {
    const x = coastX(y) - 12;
    out.push({ model: 'kran', x, y, rot: [0.15, -0.1, 0.3, -0.22][i], clear: [x - 7, y - 7, x + 7, y + 7] });
  });
  return out;
}
