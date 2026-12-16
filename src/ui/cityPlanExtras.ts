/** Stadtplan: Zusatzteile wie in der Modellstadt (Brunnen, Spielplätze, Gärten, Ufer, Tonnen). */
import { geoOf, inShape, shapeBounds } from '../game';
import type { GameMap } from '../game';
import { parkFountains, parkPlaygrounds, pavilionLamps, pavilions } from './parkSpots';
import { streetLampXY } from './streetSpots';
import { bridgeLampXY } from './bridgeRuns';
import { landmarkClears, placesFor } from './landmarkPlaces';
import { gardenFurniture, vegetableBeds } from './gardenSpots';
import { buoys, coastJetties, lakeBenches, lakeBoathouses, lakeJetties, streamFootbridges } from './shoreSpots';
import { benches, containers, garages, graves, marketCafes, quayside, stalls, type Rect, type Spot } from './propSpots';
import { bikeRacks, catenary, metroEntrances, studentBikeRacks, studentCafes, tramShelters, uniBikeRacks } from './streetSpots';
import { grazing, grazingClears, plazaLife, shelterWaiting } from './lifeSpots';
import { avenueTrees } from './avenues3d';
import { placeFurniture, type Piece } from './furnitureSpots';
import { yardPlan, type Stain, type YardQuad } from './industrySpots';
import { assignLooks } from './houseLooks';
import { wallRuns, type WallPt } from './dryWallSpots';
import { houseOverlay } from './cityPlanHouses';
import type { CityBox } from './cityTypes';
import { boxTouches } from './propSpots';
import type { CityTree } from './cityTypes';
import { heightOf } from './terrain3d';
import { cascadeHash, cascadePlan } from './cascadeSpots';
import { cliffs } from './propSpots';
import { STREAM_HALF } from '../game/city/felsenburg';
import { COLORS, type CityParts } from './cityTypes';


/**
 * Dinge, die in der Modellstadt stehen und im Stadtplan genauso erscheinen sollen (Musikpavillon,
 * Springbrunnen, Spielplatz in den Parks). Ohne Zufall – die Lagen kommen aus parkSpots.ts, wie in 3D.
 */
export function planExtras(map: GameMap, parts?: CityParts): { items: { y: number; svg: string }[]; hide: Rect[]; hideTouch: Rect[]; restyle: Map<CityBox, string> } {
  const f = (n: number) => n.toFixed(1);
  const deg = (r: number) => f((-r * 180) / Math.PI);
  const out: { y: number; svg: string }[] = [];
  const octagon = (r: number) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map((k) => `${f(Math.cos((k + 0.5) * 0.785) * r)},${f(Math.sin((k + 0.5) * 0.785) * r)}`).join(' ');
  for (const p of pavilions(map)) {
    out.push({
      y: p.y + 9,
      svg:
        `<g transform="translate(${f(p.x)} ${f(p.y)})">` +
        `<circle r="17.5" fill="${COLORS.park}"/>` +
        `<ellipse cx="2.2" cy="2.6" rx="12.5" ry="11.5" fill="rgba(40,35,25,0.18)"/>` +
        `<circle r="14" fill="none" stroke="${COLORS.path}" stroke-width="3"/>` +
        `<circle r="11" fill="#e2d8bf" stroke="#a99c7c" stroke-width="0.8"/>` +
        `<g transform="rotate(${deg(p.rot)})"><rect x="-3" y="9" width="6" height="5" fill="#d6cbae" stroke="#a99c7c" stroke-width="0.5"/></g>` +
        `<polygon points="${octagon(8.6)}" fill="#5f8f7a" stroke="#3d6555" stroke-width="0.8"/>` +
        `<path d="M0 0 L${f(Math.cos(3.53) * 8.6)} ${f(Math.sin(3.53) * 8.6)} L${f(Math.cos(4.32) * 8.6)} ${f(Math.sin(4.32) * 8.6)} Z M0 0 L${f(Math.cos(4.32) * 8.6)} ${f(Math.sin(4.32) * 8.6)} L${f(Math.cos(5.1) * 8.6)} ${f(Math.sin(5.1) * 8.6)} Z" fill="#7fb09a"/>` +
        `<circle r="1.6" fill="#d9b44a" stroke="#8a6d1c" stroke-width="0.5"/></g>`,
    });
  }
  // Werft (Nebelhafen, wie werft_helling in landmarks3d.ts): Betonplatte 52 × 20, Rumpf längs, Bug nach Osten,
  // gelber Portalkran quer darüber, Stahlstapel an beiden Enden
  if (geoOf(map).id === 'nebelhafen') {
    const hull = (k: number) => `-19,${f(-4.5 * 0.9 * k)} -14,${f(-4.5 * k)} 11,${f(-4.5 * k)} 15,${f(-4.5 * 0.88 * k)} 18,${f(-4.5 * 0.6 * k)} 20,${f(-4.5 * 0.32 * k)} 21.3,0 20,${f(4.5 * 0.32 * k)} 18,${f(4.5 * 0.6 * k)} 15,${f(4.5 * 0.88 * k)} 11,${f(4.5 * k)} -14,${f(4.5 * k)} -19,${f(4.5 * 0.9 * k)}`;
    out.push({
      y: 781,
      svg:
        `<g transform="translate(1222 770)">` +
        `<rect x="-27" y="-11" width="54" height="22" fill="${COLORS.ground}"/>` +
        `<rect x="-26" y="-10" width="52" height="20" fill="#c9c4b8" stroke="#9d978a" stroke-width="0.7"/>` +
        `<line x1="-25.5" y1="-7.2" x2="25.5" y2="-7.2" stroke="#7d776c" stroke-width="0.5"/><line x1="-25.5" y1="7.2" x2="25.5" y2="7.2" stroke="#7d776c" stroke-width="0.5"/>` +
        // Stahlplatten (rostig/grau) und Profilträger an den Enden
        `<rect x="-25" y="-6" width="2.6" height="3.2" fill="#9a5b3a"/><rect x="-25" y="-1.6" width="2.6" height="3.2" fill="#7c7f84"/><rect x="-25" y="2.8" width="2.6" height="3.2" fill="#9a5b3a"/>` +
        `<rect x="23" y="-7.5" width="2.2" height="3" fill="#7c7f84"/><rect x="23" y="4.5" width="2.2" height="3" fill="#9a5b3a"/>` +
        // Rumpf: Schatten, rote Unterseite (Südseite sichtbar), graue Bordwand, weißer Streifen, Deck
        `<polygon points="${hull(1)}" fill="rgba(40,35,25,0.22)" transform="translate(1.8 2.4)"/>` +
        `<polygon points="${hull(1)}" fill="#c2301f" transform="translate(0 1.4)"/>` +
        `<polygon points="${hull(1)}" fill="#3f5566" stroke="#2b3b47" stroke-width="0.5"/>` +
        `<polygon points="${hull(0.8)}" fill="none" stroke="#f1ece0" stroke-width="0.8"/>` +
        `<polygon points="${hull(0.62)}" fill="#8c969c"/>` +
        // Gerüste an beiden Seiten
        `<line x1="-17" y1="-5.6" x2="12" y2="-5.6" stroke="#b07a45" stroke-width="0.9" stroke-dasharray="1.6 0.8"/>` +
        `<line x1="-17" y1="5.6" x2="12" y2="5.6" stroke="#b07a45" stroke-width="0.9" stroke-dasharray="1.6 0.8"/>` +
        // Portalkran: Träger quer, Fahrwerke auf den Schienen, Laufkatze mit Rumpfsektion, Führerhaus
        `<rect x="2.2" y="-11.6" width="5.2" height="2.2" fill="#c98f0c"/><rect x="2.2" y="9.4" width="5.2" height="2.2" fill="#c98f0c"/>` +
        `<rect x="3.6" y="-11.6" width="2.4" height="23.2" fill="#f2b512" stroke="#a87a08" stroke-width="0.5"/>` +
        `<rect x="2.3" y="-3" width="5" height="6" fill="#a8483a" stroke="#6e2d24" stroke-width="0.5"/>` +
        `<rect x="6" y="7.4" width="2.2" height="2" fill="#3c4a55"/>` +
        `</g>`,
    });
  }
  for (const w of parkFountains(map)) {
    out.push({
      y: w.y + 6,
      svg:
        `<g transform="translate(${f(w.x)} ${f(w.y)})">` +
        `<circle r="12" fill="${COLORS.park}"/><circle r="9" fill="${COLORS.path}"/>` +
        `<circle r="6.4" fill="#cfc6ae" stroke="#9a9078" stroke-width="0.8"/>` +
        `<circle r="5" fill="${COLORS.water}"/>` +
        `<circle r="3.2" fill="none" stroke="#bfe3f5" stroke-width="0.8"/>` +
        `<circle r="1.4" fill="#e9f6fc"/></g>`,
    });
  }
  for (const s of parkPlaygrounds(map)) {
    out.push({
      y: s.y + 10,
      svg:
        `<g transform="translate(${f(s.x)} ${f(s.y)}) rotate(${deg(s.rot)})">` +
        `<rect x="-17" y="-13" width="34" height="26" rx="7" fill="${COLORS.park}"/>` +
        `<rect x="-13.5" y="-9.5" width="27" height="19" rx="2" fill="#ecdca8" stroke="#c9b37a" stroke-width="0.8"/>` +
        // Schaukelgerüst mit zwei Sitzen
        `<rect x="-11" y="-7" width="10" height="1.4" fill="#8a5a33"/>` +
        `<rect x="-11.5" y="-8" width="1.4" height="3.4" fill="#6f4628"/><rect x="-2.4" y="-8" width="1.4" height="3.4" fill="#6f4628"/>` +
        `<rect x="-8.6" y="-4.6" width="2" height="1.2" fill="#c0392b"/><rect x="-5.2" y="-4.6" width="2" height="1.2" fill="#2e86c1"/>` +
        // Rutsche mit Podest
        `<rect x="4" y="-7.5" width="4.5" height="4.5" fill="#b07a45" stroke="#6f4628" stroke-width="0.5"/>` +
        `<rect x="5.1" y="-3" width="2.3" height="8" fill="#e0b13a" stroke="#9a7520" stroke-width="0.4"/>` +
        // Wippe, Sandkiste, Bank zur Straße
        `<rect x="-10" y="2" width="9" height="1.3" fill="#2e8b57" transform="rotate(-8 -5.5 2.6)"/>` +
        `<rect x="2" y="1" width="6" height="5" fill="#f3e6bb" stroke="#a9895a" stroke-width="0.7"/>` +
        `<rect x="-4" y="7" width="8" height="1.6" fill="#7a5230"/></g>`,
    });
  }
  if (!parts) return { items: out, hide: [], hideTouch: [], restyle: new Map() };
  const scene = modelSpots(map, parts);
  out.push(...shoreExtras(scene.spots), ...gardenExtras(scene.spots), ...streetExtras(scene.spots), ...scene.cows.map(cowSvg));
  for (const z of geoOf(map).zones) if (z.kind === 'friedhof') out.push(...graves(z).map(graveSvg));
  out.push(...scene.walls.map(dryWallSvg));
  out.push(...scene.avenue.map(avenueTreeSvg), ...scene.furniture.map(furnitureSvg), ...yardSvg(scene.yards.quads, scene.yards.stains));
  // Straßenlaternen wie lamps3d.ts: am Straßenrand, um die Musikpavillons und an den Brückenenden
  for (const [x, y] of [...streetLampXY(map), ...pavilionLamps(map), ...bridgeLampXY(map)]) out.push(lampSvg(x, y));
  out.push(...klammExtras(map));
  out.push(...scene.people.map(personSvg), ...scene.birds.map(pigeonSvg));
  return { items: out, hide: scene.hide, hideTouch: scene.hideTouch, restyle: scene.restyle };
}

/**
 * Alle Kleinteile der Modellstadt, in derselben Reihenfolge und mit denselben Häusern/Bäumen wie
 * buildProps in props3d.ts (Häuser und Bäume unter Wahrzeichen zählen nicht, Parks sind gelichtet).
 * hide: Flächen, in denen die Modellstadt Häuser wegräumt (Mitte darin: Marktstände, Cafés); hideTouch: schon
 * eine berührte Ecke genügt (Metro-Abgänge, Wartehäuschen, Parkbrunnen – treeClears in props3d.ts).
 */
function modelSpots(map: GameMap, parts: CityParts): { spots: Spot[]; hide: Rect[]; hideTouch: Rect[]; cows: ReturnType<typeof grazing>; avenue: CityTree[]; furniture: Piece[]; yards: ReturnType<typeof yardPlan>; restyle: Map<CityBox, string>; walls: WallPt[][]; people: { x: number; y: number; yaw: number }[]; birds: { x: number; y: number; yaw: number }[] } {
  const geo = geoOf(map);
  const marks = placesFor(map).flatMap((p) => (p.clear ? [p.clear] : []));
  const free = (x: number, y: number) => !marks.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const parks = geo.zones.filter((z) => z.kind === 'park');
  const boxes = parts.boxes.filter((b) => free(b.cx, b.cy));
  const trees = parts.trees.filter((t) => {
    if (!free(t.x, t.y)) return false;
    if (!parks.some((z) => inShape([t.x, t.y], z.shape))) return true;
    const h = Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453;
    return h - Math.floor(h) > 0.5;
  });
  const lawns = (parts.lawns ?? []).filter((l) => free(l.x, l.y));
  const hf = heightOf(map);
  const spots: Spot[] = [];
  const clears: Rect[] = [];
  spots.push(...containers(map, boxes).spots);
  const metro = metroEntrances(map);
  spots.push(...metro.spots);
  spots.push(...bikeRacks(map, metro.spots));
  const uniRacks = uniBikeRacks(map);
  spots.push(...uniRacks);
  const studentRacks = studentBikeRacks(map, boxes, spots);
  spots.push(...studentRacks);
  const shelters = tramShelters(map, metro.spots, boxes);
  spots.push(...shelters.spots);
  spots.push(...catenary(map, hf).spots);
  spots.push(...buoys(map));
  spots.push(...quayside(map, boxes, hf, trees));
  const jetties = lakeJetties(map, boxes, hf, trees);
  spots.push(...jetties);
  const boathouses = lakeBoathouses(map, boxes, hf, trees, jetties);
  spots.push(...boathouses);
  spots.push(...lakeBenches(map, boxes, trees, [...jetties, ...boathouses]));
  spots.push(...streamFootbridges(map, boxes, hf, trees));
  spots.push(...coastJetties(map, boxes, hf, trees));
  const uniCafes = studentCafes(map, boxes, spots, lawns);
  spots.push(...uniCafes);
  for (const z of geo.zones) {
    if (z.kind === 'park') spots.push(...benches(z, trees));
    else if (z.kind === 'markt') clears.push(...stalls(z).clears);
  }
  const gone = [...clears, ...metro.clears, ...shelters.clears];
  const garage = garages(map, boxes.filter((b) => !gone.some(([x0, y0, x1, y1]) => b.cx >= x0 && b.cx <= x1 && b.cy >= y0 && b.cy <= y1)), hf, trees);
  spots.push(...garage.spots);
  const beds = vegetableBeds(map, lawns, boxes, hf);
  spots.push(...beds.spots);
  const garden = gardenFurniture(map, lawns, boxes, hf, beds.spots);
  spots.push(...garden.spots);
  const fountains = geo.zones.filter((z) => z.kind === 'markt').map((z) => {
    const b = shapeBounds(z.shape);
    return { x: b.maxX - 14, y: b.maxY - 12 };
  });
  const cafeBlocked = [...landmarkClears(map), ...clears];
  for (const z of geo.zones) {
    if (z.kind !== 'markt') continue;
    const cafe = marketCafes(map, z, boxes, cafeBlocked, fountains);
    spots.push(...cafe.spots);
    clears.push(...cafe.clears);
  }
  // Platzleben (Gruppen, Tauben) und Wartende an den Tram-Häuschen wie props3d.ts
  const plaza = plazaLife(map, boxes, clears, fountains);
  const people = [...plaza.people, ...shelterWaiting(shelters.spots)];
  const touch: Rect[] = [...metro.clears, ...shelters.clears, ...parkFountains(map).map((w): Rect => [w.x - 9, w.y - 9, w.x + 9, w.y + 9])];
  const herd = grazing(map, trees, boxes);
  // Weiter wie city3d.ts nach buildProps: Häuser und Pflanzen räumen, dann Alleebäume und Straßenmöbel
  const propClears = [...clears, ...touch];
  const replaced = containers(map, boxes).replaced;
  const inRect = (rs: Rect[], x: number, y: number) => rs.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const left = boxes.filter((b) => !inRect(propClears, b.cx, b.cy) && !replaced.has(b) && !boxTouches(touch, b));
  const plantClears: Rect[] = [
    ...touch,
    ...grazingClears(herd),
    ...garage.clears,
    ...beds.clears,
    ...garden.clears,
    ...uniRacks.map((r): Rect => [r.x - 7, r.y - 4, r.x + 7, r.y + 4]),
    ...studentRacks.map((r): Rect => [r.x - 4.5, r.y - 4.5, r.x + 4.5, r.y + 4.5]),
    ...uniCafes.map((c): Rect => [c.x - 6.5, c.y - 6.5, c.x + 6.5, c.y + 6.5]),
    ...parkPlaygrounds(map).map((p): Rect => [p.x - 19, p.y - 19, p.x + 19, p.y + 19]),
  ];
  const plants = trees.filter((t) => !inRect(plantClears, t.x, t.y));
  const avenue = avenueTrees(map, left, plants, plantClears);
  plants.push(...avenue);
  // Industriehöfe: Laderampen, Ladegleise, Güterwagen (industrySpots.ts)
  const yards = yardPlan(map, left, hf, plantClears);
  plantClears.push(...yards.clears);
  const furniture = placeFurniture(map, left, plants.filter((t) => !inRect(yards.clears, t.x, t.y)), [...plantClears, ...propClears, ...touch]);
  // Viertelcharakter der Häuser wie city3d.ts (dieselbe Liste, dieselben Indizes)
  const oldTown = assignLooks(map, left);
  const restyle = new Map<CityBox, string>();
  left.forEach((b, i) => {
    const svg = houseOverlay(b, i, oldTown);
    if (svg) restyle.set(b, svg);
  });
  return { spots, hide: propClears, hideTouch: touch, cows: herd, avenue, furniture, yards, restyle, walls: wallRuns(map, hf, boxes), people, birds: plaza.birds };
}

/**
 * Gemüsebeete und Gartenmöbel auf Gartenrasen – dieselben Plätze wie in der Modellstadt (gardenSpots.ts).
 * Ortskoordinaten wie im Modell: x längs (Hausrichtung), +y nach vorn.
 */
function gardenExtras(spots: Spot[]): { y: number; svg: string }[] {
  const f = (n: number) => n.toFixed(2);
  const beds = { spots: spots.filter((s) => s.kind === 'gemuesebeet') };
  const garden = { spots: spots.filter((s) => s.kind.startsWith('gartengarnitur') || s.kind.startsWith('liegestuehle')) };
  const out: { y: number; svg: string }[] = [];
  const g = (x: number, y: number, rot: number, k: number, body: string) =>
    `<g transform="translate(${f(x)} ${f(y)}) rotate(${f((-rot * 180) / Math.PI)}) scale(${f(k)})">${body}</g>`;
  const shadow = (w: number, h: number) => `<rect x="${f(-w / 2 + 0.5)}" y="${f(-h / 2 + 0.6)}" width="${f(w)}" height="${f(h)}" fill="rgba(40,35,25,0.2)"/>`;
  for (const s of beds.spots) {
    // Holzrahmen 7 × 4,4 (Modellmaß) mit dunkler Erde und drei Reihen Gemüse
    const rows = [-1.2, 0, 1.2].map((v, i) => `<path d="M-2.8 ${v}H2.8" stroke="${i === 1 ? '#c9893a' : '#5f8f3e'}" stroke-width="0.75" stroke-dasharray="0.8 0.45"/>`).join('');
    out.push({ y: s.y, svg: g(s.x, s.y, s.rot, s.scale ?? 1, shadow(7, 4.4) + '<rect x="-3.5" y="-2.2" width="7" height="4.4" fill="#6b4f36" stroke="#9a7450" stroke-width="0.5"/>' + rows) });
  }
  for (const s of garden.spots) {
    let body: string;
    if (s.kind.startsWith('gartengarnitur')) {
      // Tisch mit zwei Bänken, darüber der Sonnenschirm (Achtel in zwei Tönen)
      const [a, b] = s.kind.endsWith('gruen') ? ['#3f7d4f', '#e8e2cf'] : ['#b8453a', '#e8e2cf'];
      const wedges = [0, 1, 2, 3, 4, 5, 6, 7]
        .map((k) => {
          const w0 = (k * Math.PI) / 4, w1 = ((k + 1) * Math.PI) / 4;
          return `<path d="M0 0L${f(Math.cos(w0) * 2.3)} ${f(Math.sin(w0) * 2.3)}L${f(Math.cos(w1) * 2.3)} ${f(Math.sin(w1) * 2.3)}Z" fill="${k % 2 ? a : b}"/>`;
        })
        .join('');
      body =
        shadow(4.6, 4.6) +
        '<rect x="-1.8" y="-2.2" width="3.6" height="0.7" fill="#8a6440"/><rect x="-1.8" y="1.5" width="3.6" height="0.7" fill="#8a6440"/>' +
        '<rect x="-1.8" y="-1.1" width="3.6" height="2.2" fill="#a7825a" stroke="#6e5234" stroke-width="0.25"/>' +
        `<g transform="translate(0.4 -0.3)">${wedges}<circle r="2.3" fill="none" stroke="rgba(60,45,30,0.5)" stroke-width="0.2"/></g>`;
    } else {
      // zwei Liegen mit Beistelltisch
      const c = s.kind.endsWith('blau') ? '#4a78a8' : '#d9b44a';
      const lounger = (x: number) => `<rect x="${x}" y="-2" width="1.3" height="4" fill="${c}" stroke="#efe9db" stroke-width="0.25"/><rect x="${x}" y="-2" width="1.3" height="1.1" fill="rgba(255,255,255,0.35)"/>`;
      body = shadow(4.4, 4.2) + lounger(-2.1) + lounger(0.8) + '<circle cx="0" cy="0.6" r="0.5" fill="#e8e2cf" stroke="#8a7f6c" stroke-width="0.2"/>';
    }
    out.push({ y: s.y, svg: g(s.x, s.y, s.rot, s.scale ?? 1, body) });
  }
  return out;
}

/**
 * Badestege und Bootshäuser am Klarsee, Fischerstege mit Ruderbooten und Bootshäuser an der Küste
 * der Nebelinsel – dieselben Plätze wie in der Modellstadt (shoreSpots.ts). Wie in city3d.ts zählen
 * Häuser und Bäume unter Wahrzeichen nicht, Parks sind dort gelichtet.
 */
/** Fahrwasser-Tonne wie in der Modellstadt: rot links, grün rechts, mit hellem Band und leichtem Wasserring */
function buoySvg(s: { kind: string; x: number; y: number }): { y: number; svg: string } {
  const c = s.kind === 'boje_rot' ? ['#b8453a', '#7a2a22'] : ['#3f7d4f', '#264f31'];
  return {
    y: s.y,
    svg:
      `<g transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})">` +
      '<circle r="4.2" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="0.6"/>' +
      '<ellipse cx="1" cy="1.3" rx="2.3" ry="2" fill="rgba(20,40,60,0.3)"/>' +
      `<circle r="2.2" fill="${c[0]}" stroke="${c[1]}" stroke-width="0.5"/>` +
      '<circle r="1.25" fill="none" stroke="#efe9db" stroke-width="0.55"/>' +
      `<circle r="0.5" fill="${c[1]}"/></g>`,
  };
}

function shoreExtras(spots: Spot[]): { y: number; svg: string }[] {
  const f = (n: number) => n.toFixed(1);
  const deg = (r: number) => f((-r * 180) / Math.PI);
  const out: { y: number; svg: string }[] = [];
  // Ortskoordinaten wie im Modell: +y zeigt vom Ufer ins Wasser, x quer dazu
  const g = (x: number, y: number, rot: number, body: string) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${deg(rot)})">${body}</g>`;
  const planks = (len: number, hw: number, fill: string, line: string) =>
    `<rect x="${f(-hw - 0.4)}" y="0" width="${f(hw * 2 + 0.8)}" height="${f(len + 0.6)}" fill="rgba(20,40,60,0.25)" transform="translate(0.8 1)"/>` +
    `<rect x="${f(-hw)}" y="0" width="${f(hw * 2)}" height="${f(len)}" fill="${fill}" stroke="${line}" stroke-width="0.4"/>` +
    `<path d="${Array.from({ length: Math.floor(len / 1.6) }, (_, k) => `M${f(-hw)} ${f(1.6 * (k + 1))}h${f(hw * 2)}`).join('')}" stroke="${line}" stroke-width="0.25"/>`;
  const BOATS: Record<string, string> = { ruderboot_kai_gruen: '#3f7a4f', ruderboot_kai_blau: '#3c6a94', ruderboot_kai_rot: '#a8483a' };
  for (const s of spots) {
    if (s.kind === 'badesteg') {
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, planks(17, 1.4, '#b08d5e', '#6e5234') + '<rect x="1.4" y="16" width="0.9" height="0.5" fill="#c9ccd0"/>') });
    } else if (s.kind === 'fischersteg') {
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, planks(15, 1.1, '#968d7f', '#5c5348') + '<circle cx="-1.2" cy="15" r="0.45" fill="#4e463c"/><circle cx="1.2" cy="15" r="0.45" fill="#4e463c"/>') });
    } else if (s.kind === 'bootshaus') {
      // Satteldach längs zum Wasser: zwei Dachhälften, weiße Giebelkante zum Wasser, Laufsteg rechts
      out.push({
        y: s.y + 4,
        svg: g(s.x, s.y, s.rot,
          '<rect x="-3" y="-1.4" width="7.4" height="10" fill="rgba(20,40,60,0.28)" transform="translate(1 1.2)"/>' +
          '<rect x="2.6" y="-0.6" width="1.2" height="8.4" fill="#a98657" stroke="#6e5234" stroke-width="0.3"/>' +
          '<rect x="-3" y="-1.4" width="3" height="9.8" fill="#6b645e"/><rect x="0" y="-1.4" width="3" height="9.8" fill="#57514c"/>' +
          '<line x1="0" y1="-1.4" x2="0" y2="8.4" stroke="#3f3a36" stroke-width="0.4"/>' +
          '<rect x="-3" y="8" width="6" height="0.7" fill="#b5503b" stroke="#ece6da" stroke-width="0.3"/>'),
      });
    } else if (s.kind === 'fussbruecke') {
      // Holzbrücke über den Wildbach: 32 lang längs x, Querbohlen, Geländer, Steinwiderlager an den Enden
      out.push({
        y: s.y + 2,
        svg: g(s.x, s.y, s.rot,
          '<rect x="-15.5" y="-0.6" width="32" height="2.8" fill="rgba(20,40,60,0.25)"/>' +
          '<rect x="-17" y="-1.6" width="2.4" height="3.2" fill="#9d978a" stroke="#6f6a60" stroke-width="0.3"/><rect x="14.6" y="-1.6" width="2.4" height="3.2" fill="#9d978a" stroke="#6f6a60" stroke-width="0.3"/>' +
          '<rect x="-15" y="-0.95" width="30" height="1.9" fill="#a98657"/>' +
          `<path d="${Array.from({ length: 18 }, (_, k) => `M${f(-15 + (k + 1) * 1.6)} -0.95v1.9`).join('')}" stroke="#6e5234" stroke-width="0.2"/>` +
          '<path d="M-15 -1.05H15M-15 1.05H15" stroke="#5e4630" stroke-width="0.45"/>'),
      });
    } else if (s.kind === 'bank') {
      // Uferbank mit Lehne zum Land, Blick aufs Wasser (+y)
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, '<rect x="-2.1" y="-0.6" width="4.6" height="1.7" fill="rgba(40,35,25,0.25)"/><rect x="-2.2" y="-0.9" width="4.4" height="0.45" fill="#6e5234"/><rect x="-2.2" y="-0.4" width="4.4" height="1.1" fill="#a7825a" stroke="#6e5234" stroke-width="0.25"/><rect x="-2.3" y="-0.95" width="0.4" height="1.7" fill="#3d3a36"/><rect x="1.9" y="-0.95" width="0.4" height="1.7" fill="#3d3a36"/>') });
    } else if (s.kind === 'boje_rot' || s.kind === 'boje_gruen') {
      out.push(buoySvg(s));
    } else if (BOATS[s.kind]) {
      out.push({ y: s.y, svg: g(s.x, s.y, s.rot, `<path d="M-2.8 -0.9 L1.6 -0.92 Q3 -0.4 3 0 Q3 0.4 1.6 0.92 L-2.8 0.9 Z" fill="${BOATS[s.kind]}" stroke="#efe9db" stroke-width="0.35"/><rect x="-2" y="-0.6" width="3.4" height="1.2" fill="#b08a5c"/><rect x="-0.9" y="-0.7" width="0.5" height="1.4" fill="#8a6440"/>`) });
    }
  }
  return out;
}

const GARAGE_DOORS: Record<string, [string, string]> = {
  garage_hell: ['#d9d2c3', '#bdb6a8'],
  garage_holz: ['#d9d2c3', '#8a5f38'],
  garage_gruen: ['#d9d2c3', '#3f6e4f'],
};
const QUAY_CRATES = ['#a7825a', '#b58a56', '#9a7046', '#a7825a'];

/**
 * Straßen- und Kaikleinteile der Modellstadt im Stadtplan (Aufsicht, Maße wie die Blender-Modelle in
 * tools/blender/props.py): Metro-Abgänge mit U-Schild, Tram-Wartehäuschen mit H-Schild, Fahrradständer,
 * Einzelgaragen mit Zufahrt, Kistenstapel, Fässer, Netze und Poller am Kai, Cafétische mit Schirm.
 * Ortskoordinaten: +y = Vorderseite des Modells.
 */
function streetExtras(spots: Spot[]): { y: number; svg: string }[] {
  const f = (n: number) => n.toFixed(2);
  const g = (s: Spot, body: string) =>
    `<g transform="translate(${f(s.x)} ${f(s.y)}) rotate(${f((-s.rot * 180) / Math.PI)})${s.scale && s.scale !== 1 ? ` scale(${f(s.scale)})` : ''}">${body}</g>`;
  const shadow = (x: number, y: number, w: number, h: number) => `<rect x="${f(x + 0.6)}" y="${f(y + 0.8)}" width="${f(w)}" height="${f(h)}" fill="rgba(40,35,25,0.22)"/>`;
  const out: { y: number; svg: string }[] = [];
  for (const s of spots) {
    let body = '';
    if (s.kind === 'metro_eingang') {
      // Treppenschacht: Brüstung aus Granit mit Sandsteinkante, Stufen nach hinten dunkler, Einstieg vorn offen
      const steps = Array.from({ length: 6 }, (_, k) => {
        const t = k / 5;
        const c = Math.round(0x8a * (1 - t) ** 1.6 + 0x14 * t);
        return `<rect x="-2.2" y="${f(4.6 - (k + 1) * 1.53)}" width="4.4" height="1.2" fill="rgb(${c},${c - 3 < 0 ? 0 : c - 3},${Math.max(0, c - 8)})"/>`;
      }).join('');
      body =
        shadow(-2.7, -5.1, 5.4, 9.7) +
        '<rect x="-2.7" y="-5.1" width="5.4" height="9.7" fill="#cdbf9f" stroke="#8f8a82" stroke-width="0.35"/>' +
        '<rect x="-2.2" y="-4.6" width="4.4" height="9.2" fill="#14110c"/>' + steps +
        '<path d="M-2.45 4.6V-4.85H2.45V4.6" fill="none" stroke="#3a3d40" stroke-width="0.25"/>' +
        // Mast mit blauem U-Schild an der vorderen linken Ecke (in der Aufsicht als Schildfläche)
        '<rect x="-4.4" y="3.7" width="3.2" height="3.2" rx="0.4" fill="#1f5aa6" stroke="#f1ece0" stroke-width="0.35"/>' +
        '<path d="M-3.45 4.45V5.6Q-3.45 6.2 -2.8 6.2Q-2.15 6.2 -2.15 5.6V4.45" fill="none" stroke="#fff" stroke-width="0.45"/>';
      out.push({ y: s.y + 4, svg: g(s, body) });
    } else if (s.kind === 'wartehaeuschen') {
      // Flachdach mit Überstand, Glasrückwand, daneben das Haltestellenschild (grünes H auf Gelb)
      body =
        shadow(-3.6, -1.6, 7.2, 3.4) +
        '<rect x="-3.2" y="-1.3" width="6.4" height="0.3" fill="#a9c3cf"/>' +
        '<rect x="-3.6" y="-1.6" width="7.2" height="3.4" fill="#5a5f63" stroke="#3d4144" stroke-width="0.25"/>' +
        '<rect x="-3.3" y="-1.3" width="6.6" height="2.8" fill="none" stroke="#7a8086" stroke-width="0.2"/>' +
        '<rect x="-5.5" y="0.2" width="2" height="2" rx="0.3" fill="#f2c230" stroke="#8a7020" stroke-width="0.2"/>' +
        '<path d="M-5 0.6V1.8M-4 0.6V1.8M-5 1.2H-4" stroke="#2f9a55" stroke-width="0.32"/>';
      out.push({ y: s.y + 1.5, svg: g(s, body) });
    } else if (s.kind === 'fahrradstaender') {
      // vier Bügel in einer Reihe, drei Räder quer dazu
      const bars = [-1.8, -0.6, 0.6, 1.8].map((y) => `M-0.43 ${f(y)}H0.43`).join('');
      const bikes = [[1.8, '#3f86c4'], [0.6, '#d2483a'], [-1.8, '#e8e2d2']]
        .map(([y, c]) => `<path d="M-1 ${f(-(y as number) - 0.22)}H1" stroke="${c}" stroke-width="0.22"/><circle cx="-0.6" cy="${f(-(y as number) - 0.22)}" r="0.14" fill="#2a2622"/>`)
        .join('');
      body = `<path d="${bars}" stroke="#8d9196" stroke-width="0.12"/>` + bikes;
      out.push({ y: s.y, svg: g(s, body) });
    } else if (GARAGE_DOORS[s.kind]) {
      // Einzelgarage 3,4 × 6 mit Flachdach, Tor nach vorn und gepflasterter Zufahrt
      const [, door] = GARAGE_DOORS[s.kind];
      body =
        '<rect x="-1.4" y="3" width="2.8" height="3.9" fill="#b3afa6"/>' +
        '<path d="M-1.4 3.8H1.4M-1.4 4.6H1.4M-1.4 5.4H1.4M-1.4 6.2H1.4" stroke="#a09c93" stroke-width="0.15"/>' +
        shadow(-1.78, -3.08, 3.56, 6.16) +
        '<rect x="-1.78" y="-3.08" width="3.56" height="6.16" fill="#8d8a84" stroke="#6f6c67" stroke-width="0.2"/>' +
        '<rect x="-1.6" y="-2.9" width="3.2" height="5.8" fill="#77746e"/>' +
        `<rect x="-1.4" y="2.95" width="2.8" height="0.35" fill="${door}"/>`;
      out.push({ y: s.y + 3, svg: g(s, body) });
    } else if (s.kind === 'poller') {
      out.push({ y: s.y, svg: `<circle cx="${f(s.x + 0.25)}" cy="${f(s.y + 0.3)}" r="0.62" fill="rgba(40,35,25,0.25)"/><circle cx="${f(s.x)}" cy="${f(s.y)}" r="0.62" fill="#3a3d40" stroke="#1f2123" stroke-width="0.15"/>` });
    } else if (s.kind === 'kistenstapel') {
      // Palette, vier Kisten, blaue Fischkiste obenauf
      body =
        shadow(-2.7, -2.7, 5.4, 5.4) +
        '<rect x="-2.7" y="-2.7" width="5.4" height="5.4" fill="#9c7d58"/>' +
        [[-1.25, 1.25], [1.25, 1.25], [-1.25, -1.25], [1.25, -1.25]]
          .map(([x, y], k) => `<rect x="${f(x - 1.1)}" y="${f(y - 1.1)}" width="2.2" height="2.2" fill="${QUAY_CRATES[k]}" stroke="#6e5234" stroke-width="0.2"/>`)
          .join('') +
        '<rect x="0.3" y="0.8" width="1.8" height="1.2" fill="#3f74b8" stroke="#2b5288" stroke-width="0.15"/>';
      out.push({ y: s.y, svg: g(s, body) });
    } else if (s.kind === 'faesser') {
      const cask = (x: number, y: number, c: string) => `<circle cx="${x}" cy="${y}" r="0.85" fill="${c}" stroke="#4a3320" stroke-width="0.2"/><circle cx="${x}" cy="${y}" r="0.45" fill="none" stroke="#4a3320" stroke-width="0.12"/>`;
      body =
        '<ellipse cx="0.4" cy="0.3" rx="2.4" ry="2.9" fill="rgba(40,35,25,0.2)"/>' +
        cask(-1.1, -0.6, '#8d6237') + cask(1, -0.8, '#7f5832') + cask(0.1, -2.5, '#946a3c') +
        '<rect x="-0.6" y="1.3" width="1.8" height="1.1" rx="0.4" fill="#86603a" stroke="#4a3320" stroke-width="0.2" transform="rotate(-14 0.3 1.8)"/>';
      out.push({ y: s.y, svg: g(s, body) });
    } else if (s.kind === 'netzhaufen') {
      body =
        '<ellipse cx="0.4" cy="0.5" rx="3.4" ry="2.6" fill="rgba(40,35,25,0.2)"/>' +
        '<ellipse rx="3.4" ry="2.6" fill="#4f5f4a" stroke="#3d4a39" stroke-width="0.25"/><ellipse rx="1.8" ry="1.3" fill="#5d6a4c"/>' +
        [[-1.8, -0.6], [0.4, -1.2], [1.9, 0.3], [-0.6, 1], [0.9, -0.1]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="0.3" fill="#e8742c"/>`).join('') +
        '<rect x="3.2" y="0.15" width="2" height="1.3" fill="#3f74b8"/><rect x="3" y="-1.35" width="2" height="1.3" fill="#d9d4c8"/>';
      out.push({ y: s.y, svg: g(s, body) });
    } else if (s.kind === 'fahrleitungsmast') {
      // Mast neben dem Gleis, Ausleger (lokal +x) bis über die Gleismitte
      body = '<path d="M0 0H6.6" stroke="rgba(74,82,77,0.55)" stroke-width="0.2"/><circle cx="0.35" cy="0.45" r="0.5" fill="rgba(40,35,25,0.25)"/><circle r="0.45" fill="#5d6660" stroke="#3a403c" stroke-width="0.12"/>';
      out.push({ y: s.y, svg: g(s, body) });
    } else if (s.kind === 'cafetisch_rot' || s.kind === 'cafetisch_gruen') {
      // Bistrotisch unter dem Sonnenschirm (Segmente im Wechsel mit Creme), drei Stühle lugen hervor
      const c = s.kind === 'cafetisch_rot' ? '#b8453a' : '#3f7d4f';
      const wedges = [0, 1, 2, 3, 4, 5, 6, 7]
        .map((k) => {
          const a0 = (k * Math.PI) / 4, a1 = ((k + 1) * Math.PI) / 4;
          return `<path d="M0 0L${f(Math.cos(a0) * 1.7)} ${f(Math.sin(a0) * 1.7)}L${f(Math.cos(a1) * 1.7)} ${f(Math.sin(a1) * 1.7)}Z" fill="${k % 2 ? c : '#efe6cf'}"/>`;
        })
        .join('');
      const chairs = [0, 2.1, 4.2].map((a) => `<rect x="${f(Math.cos(a) * 1.9 - 0.3)}" y="${f(Math.sin(a) * 1.9 - 0.3)}" width="0.6" height="0.6" fill="#5a4a3a"/>`).join('');
      body = '<circle cx="0.5" cy="0.6" r="1.8" fill="rgba(40,35,25,0.22)"/>' + chairs + wedges + '<circle r="1.7" fill="none" stroke="rgba(60,45,30,0.45)" stroke-width="0.15"/>';
      out.push({ y: s.y, svg: g(s, body) });
    }
  }
  return out;
}

/** Kuh auf der Alm (Felsenburg) wie cowMesh in props3d.ts: Kopf nach +x, Flecken in der Instanzfarbe */
function cowSvg(c: { x: number; y: number; rot: number; color: string }): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(2);
  return {
    y: c.y,
    svg:
      `<g transform="translate(${f(c.x)} ${f(c.y)}) rotate(${f((-c.rot * 180) / Math.PI)})">` +
      '<ellipse cx="0.5" cy="0.6" rx="2.6" ry="1.1" fill="rgba(40,35,25,0.25)"/>' +
      `<ellipse rx="2.3" ry="0.95" fill="${c.color}" stroke="rgba(40,30,20,0.5)" stroke-width="0.15"/><ellipse cx="-0.2" cy="-0.25" rx="1.5" ry="0.4" fill="rgba(255,255,255,0.18)"/>` +
      `<ellipse cx="2.55" rx="0.65" ry="0.5" fill="${c.color}" stroke="rgba(40,30,20,0.5)" stroke-width="0.12"/><ellipse cx="3.05" rx="0.25" ry="0.3" fill="#e9c2b4"/>` +
      '<path d="M2.3 -0.45l-0.2 -0.35M2.3 0.45l-0.2 0.35" stroke="#d8d8e0" stroke-width="0.2"/>' +
      '<path d="M-2.3 0Q-2.7 0.1 -2.8 0.5" fill="none" stroke="#3a302a" stroke-width="0.15"/></g>',
  };
}

/** Alleebaum (nur in Villen- und Gründerzeitstraßen der Modellstadt, avenues3d.ts) – wie die Generator-Bäume */
function avenueTreeSvg(t: CityTree): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(1);
  const r = t.r;
  return {
    y: t.y,
    svg:
      `<circle cx="${f(t.x + r * 0.35)}" cy="${f(t.y + r * 0.45)}" r="${f(r)}" fill="rgba(20,50,10,0.22)"/>` +
      `<circle cx="${f(t.x)}" cy="${f(t.y)}" r="${f(r)}" fill="${COLORS.treeDark}"/>` +
      `<circle cx="${f(t.x - r * 0.28)}" cy="${f(t.y - r * 0.3)}" r="${f(r * 0.6)}" fill="${COLORS.treeLight}"/>`,
  };
}

/** Litfaßsäule, Briefkasten, Telefonzelle, Handkarren in der Aufsicht (Maße aus streetFurniture3d.ts, +y zur Straße) */
function furnitureSvg(p: Piece): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(2);
  let body = '';
  if (p.kind === 'litfass') {
    body =
      '<circle cx="0.5" cy="0.6" r="1.3" fill="rgba(40,35,25,0.25)"/>' +
      '<circle r="1.28" fill="#3f5a48" stroke="#2c4033" stroke-width="0.15"/>' +
      '<circle r="1.12" fill="none" stroke="#d8c9a0" stroke-width="0.12" stroke-dasharray="0.5 0.35"/>' +
      '<circle r="0.4" fill="#4c6b56"/><circle r="0.2" fill="#b8963e"/>';
  } else if (p.kind === 'briefkasten') {
    body = '<rect x="-0.35" y="-0.1" width="1" height="0.7" fill="rgba(40,35,25,0.25)"/><rect x="-0.45" y="-0.16" width="0.9" height="0.56" rx="0.15" fill="#e5b62c" stroke="#9a7a1c" stroke-width="0.08"/><rect x="-0.28" y="0.36" width="0.55" height="0.06" fill="#2b2a27"/>';
  } else if (p.kind === 'telefon') {
    body = '<rect x="-0.4" y="-0.4" width="1.6" height="1.6" fill="rgba(40,35,25,0.25)"/><rect x="-0.8" y="-0.8" width="1.6" height="1.6" fill="#4a4a46"/><rect x="-0.72" y="-0.72" width="1.44" height="1.44" fill="none" stroke="#e2b437" stroke-width="0.16"/><rect x="-0.5" y="0.74" width="1" height="0.08" fill="#f4f0e2"/>';
  } else {
    body =
      '<rect x="-1.1" y="-0.9" width="2.2" height="1.8" fill="rgba(40,35,25,0.2)" transform="translate(0.4 0.5)"/>' +
      '<rect x="-0.3" y="-0.83" width="1" height="0.12" fill="#5b4430"/><rect x="-0.3" y="0.71" width="1" height="0.12" fill="#5b4430"/>' +
      '<rect x="-1.1" y="-0.7" width="2.2" height="1.4" fill="#8c6a45" stroke="#5b4430" stroke-width="0.12"/>' +
      '<path d="M1.05 -0.45H2.62V0.45H1.05" fill="none" stroke="#5b4430" stroke-width="0.1"/>' +
      '<rect x="-0.85" y="-0.05" width="0.7" height="0.6" fill="#b08a5a"/><rect x="0" y="-0.53" width="0.6" height="0.55" fill="#a07b4c"/>' +
      '<circle cx="0.55" cy="0.3" r="0.38" fill="#cdbb8f"/><circle cx="-0.5" cy="0.25" r="0.26" fill="#b5452f"/>';
  }
  return { y: p.y, svg: `<g transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f((-p.rot * 180) / Math.PI)})">${body}</g>` };
}

/**
 * Industriehöfe in der Draufsicht: jeder Quader der Modellstadt (Rampe, Rolltore, Vordach, Schotterbett,
 * Schwellen, Schienen, Prellbock, Güterwagen) als Fläche, niedrige zuerst; dazu Öl- und Rostflecken.
 */
function yardSvg(quads: YardQuad[], stains: Stain[]): { y: number; svg: string }[] {
  const f = (n: number) => n.toFixed(2);
  const tint = (hex: string, k: number) => {
    const n = parseInt(hex.slice(1), 16);
    const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
    return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
  };
  const halls = new Map<YardQuad['b'], YardQuad[]>();
  for (const q of quads) {
    const list = halls.get(q.b) ?? [];
    list.push(q);
    halls.set(q.b, list);
  }
  const out: { y: number; svg: string }[] = [];
  const stainSvg = stains
    .map((s) => `<ellipse cx="${f(s.x)}" cy="${f(s.y)}" rx="${f(s.r)}" ry="${f(s.r * 0.75)}" fill="${s.kind === 'oil' ? 'rgba(30,28,26,0.28)' : 'rgba(120,60,30,0.25)'}"/>`)
    .join('');
  if (stainSvg) out.push({ y: -1, svg: stainSvg });
  for (const [b, list] of halls) {
    const c = Math.cos(b.ang);
    const s = Math.sin(b.ang);
    const w = (side: number, u: number, v: number) => `${f(b.cx + side * u * c - side * v * s)},${f(b.cy + side * u * s + side * v * c)}`;
    const svg = [...list]
      .sort((p, q) => p.y1 - q.y1)
      .map((q) => `<polygon points="${w(q.side, q.u0, q.v0)} ${w(q.side, q.u1, q.v0)} ${w(q.side, q.u1, q.v1)} ${w(q.side, q.u0, q.v1)}" fill="${tint(q.hex, q.shade * 1.08)}"/>`)
      .join('');
    out.push({ y: b.cy, svg });
  }
  return out;
}

/** Gusseiserne Laterne in der Aufsicht: Schatten des Masts, Laternenkopf mit hellem Glas */
function lampSvg(x: number, y: number): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(1);
  return {
    y,
    svg:
      `<path d="M${f(x)} ${f(y)}l1.6 2" stroke="rgba(40,35,25,0.2)" stroke-width="0.5" stroke-linecap="round"/>` +
      `<rect x="${f(x - 0.7)}" y="${f(y - 0.7)}" width="1.4" height="1.4" rx="0.25" fill="#2f3335"/>` +
      `<rect x="${f(x - 0.35)}" y="${f(y - 0.35)}" width="0.7" height="0.7" fill="#e9dca6"/>`,
  };
}

const GRAVE_STONE: Record<string, string> = { grabstein_grau: '#9a968c', grabstein_hell: '#d6d2c8', grabstein_sand: '#c9bea5' };

/** Grab wie in der Modellstadt (Blender-Maße): Stein mit Sockel, Eisenkreuz oder Grabplatte mit Moosbeet */
function graveSvg(s: Spot): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(2);
  let body: string;
  if (s.kind === 'grabplatte') {
    body = '<rect x="-0.9" y="-1.6" width="1.8" height="3.2" fill="#77736b"/><rect x="-0.7" y="-1.4" width="1.4" height="2.8" fill="#7d8f5c"/><rect x="-0.7" y="-1.4" width="1.4" height="0.5" fill="#9a968c"/><rect x="-0.7" y="-0.9" width="1.4" height="0.9" fill="#8c887f"/>';
  } else if (s.kind === 'grabkreuz') {
    body = '<rect x="-0.6" y="-0.5" width="1.2" height="1" fill="#c9bea5"/><rect x="-0.15" y="-1.9" width="0.3" height="2.1" fill="#3a3d40"/><rect x="-0.65" y="-1.35" width="1.3" height="0.25" fill="#3a3d40"/>';
  } else {
    // stehender Stein: Oberkante und Schauseite (nach Süden, in der Schrägansicht darunter)
    const c = GRAVE_STONE[s.kind] ?? '#9a968c';
    body = `<rect x="-0.95" y="-0.45" width="1.9" height="0.9" fill="#77736b"/><path d="M-0.75 0.3V-1.2Q0 -1.75 0.75 -1.2V0.3Z" fill="${c}" stroke="rgba(60,55,45,0.5)" stroke-width="0.12"/>`;
  }
  return { y: s.y, svg: `<g transform="translate(${f(s.x)} ${f(s.y)}) rotate(${f((-s.rot * 180) / Math.PI)}) scale(${f(s.scale ?? 1)})"><ellipse cx="0.4" cy="0.6" rx="1" ry="0.7" fill="rgba(40,35,25,0.18)"/>${body}</g>` };
}

/** Trockenmauer auf der Talseite einer steilen Bergstraße: Steinband mit Fugen, Schatten hangabwärts */
function dryWallSvg(run: WallPt[]): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(1);
  const d = 'M' + run.map((p) => `${f(p.x)} ${f(p.z)}`).join('L');
  const sh = 'M' + run.map((p) => `${f(p.x + p.nx * 0.9)} ${f(p.z + p.nz * 0.9 + 0.5)}`).join('L');
  return {
    y: Math.max(...run.map((p) => p.z)),
    svg:
      `<path d="${sh}" fill="none" stroke="rgba(40,35,25,0.28)" stroke-width="1.6" stroke-linejoin="round"/>` +
      `<path d="${d}" fill="none" stroke="#9c9484" stroke-width="1.3" stroke-linejoin="round"/>` +
      `<path d="${d}" fill="none" stroke="#6f685c" stroke-width="1.3" stroke-dasharray="0.2 1.1"/>`,
  };
}

/**
 * Klamm wie in der Modellstadt: Felswände laufen über die Enden der Felszone hinaus, solange die
 * Geländestufe hoch genug ist (cliffs in propSpots.ts), und der Wildbach der Felsenburg hat Kaskaden
 * mit Gischt und Felsblöcken (cascadeSpots.ts).
 */
function klammExtras(map: GameMap): { y: number; svg: string }[] {
  const f = (n: number) => n.toFixed(1);
  const geo = geoOf(map);
  const hf = heightOf(map);
  const out: { y: number; svg: string }[] = [];
  for (const z of geo.zones) {
    if (z.kind !== 'fels' || z.shape.type !== 'poly') continue;
    const [a, b] = z.shape.points;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / len;
    const dy = (b[1] - a[1]) / len;
    for (const s of cliffs(z, hf, map)) {
      const t = (s.x - a[0]) * dx + (s.y - a[1]) * dy;
      if (t > 2 && t < len - 2) continue; // im Zonenbereich zeichnet drawZone die Wand schon
      const deg = f((Math.atan2(dy, dx) * 180) / Math.PI);
      const H = Math.min(13, 5 + (s.size?.[1] ?? 8) * 0.25);
      const k = cascadeHash(s.x, s.y, 3);
      out.push({
        y: s.y,
        svg:
          `<g transform="translate(${f(s.x)} ${f(s.y)}) rotate(${deg})">` +
          `<rect x="-4.6" y="0" width="9.2" height="${f(H)}" fill="#b3a991" stroke="#7d7461" stroke-width="0.6"/>` +
          `<path d="M${f(-2.4 + k)} 1 l${f(k - 0.5)} ${f(H - 2)} M${f(1.6 - k)} 1 l${f(0.5 - k)} ${f(H - 3)}" stroke="#625a4b" stroke-width="1.1"/>` +
          `<path d="M-4.6 0 H4.6" stroke="#5f584a" stroke-width="2" stroke-linecap="round"/></g>`,
      });
    }
  }
  if (geo.id !== 'felsenburg') return out;
  const plan = cascadePlan(hf);
  if (!plan) return out;
  const { pts, i0, i1, steps, rocks } = plan;
  // Gischtband längs des steilen Bachstücks, an den Stufen breite weiße Schaumkanten
  const band = pts.slice(Math.max(0, i0 - 8), Math.min(pts.length, i1 + 9));
  let svg = `<polyline points="${band.map((p) => `${f(p.x)},${f(p.y)}`).join(' ')}" fill="none" stroke="rgba(244,248,248,0.55)" stroke-width="${f(STREAM_HALF * 0.9)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="5 3"/>`;
  for (const s of steps) {
    const p = pts.reduce((best, q) => (Math.abs(q.s - s) < Math.abs(best.s - s) ? q : best), pts[0]);
    const w = STREAM_HALF * 0.9;
    svg += `<path d="M${f(p.x + p.dy * w)} ${f(p.y - p.dx * w)} L${f(p.x - p.dy * w)} ${f(p.y + p.dx * w)}" stroke="#f6fafa" stroke-width="3.2" stroke-linecap="round" opacity="0.9"/>`;
    svg += `<path d="M${f(p.x + p.dy * w * 0.7 + p.dx * 2.6)} ${f(p.y - p.dx * w * 0.7 + p.dy * 2.6)} L${f(p.x - p.dy * w * 0.7 + p.dx * 2.6)} ${f(p.y + p.dx * w * 0.7 + p.dy * 2.6)}" stroke="#ffffff" stroke-width="1.4" stroke-dasharray="1.4 1.2" opacity="0.8"/>`;
  }
  out.push({ y: -1e6, svg });
  const cols = ['#7d776c', '#6f6a61', '#8a857a', '#6e7462'];
  for (const r of rocks) {
    out.push({
      y: r.y,
      svg: `<ellipse cx="${f(r.x)}" cy="${f(r.y)}" rx="${f(r.r * 0.85)}" ry="${f(r.r * 0.6)}" transform="rotate(${f((r.rot * 180) / Math.PI)} ${f(r.x)} ${f(r.y)})" fill="${cols[Math.floor(cascadeHash(r.x, r.y, 41) * 4)]}" stroke="#6a655c" stroke-width="0.3"/>`,
    });
  }
  return out;
}

/** Passant von oben: Schatten, Mantel in Kleiderfarbe, Kopf (Farbe aus der Lage, Blick wie yaw) */
const COATS = ['#3f5a7a', '#7a3f3f', '#5d6b4a', '#8a7350', '#4a4a52', '#a0603a', '#2f6f6a'];
function personSvg(p: { x: number; y: number; yaw: number }): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(1);
  const h = Math.sin(p.x * 12.9898 + p.y * 78.233) * 43758.5453;
  const coat = COATS[Math.floor((h - Math.floor(h)) * COATS.length)];
  return {
    y: p.y,
    svg:
      `<ellipse cx="${f(p.x + 0.6)}" cy="${f(p.y + 0.5)}" rx="0.9" ry="0.5" fill="rgba(40,35,25,0.25)"/>` +
      `<rect x="${f(p.x - 0.55)}" y="${f(p.y - 2)}" width="1.1" height="2" rx="0.45" fill="${coat}"/>` +
      `<circle cx="${f(p.x)}" cy="${f(p.y - 2.3)}" r="0.5" fill="#e3c4a3"/>`,
  };
}
function pigeonSvg(b: { x: number; y: number; yaw: number }): { y: number; svg: string } {
  const f = (n: number) => n.toFixed(1);
  return { y: b.y, svg: `<ellipse cx="${f(b.x)}" cy="${f(b.y)}" rx="0.55" ry="0.32" transform="rotate(${f((-b.yaw * 180) / Math.PI)} ${f(b.x)} ${f(b.y)})" fill="#8d9096"/>` };
}
