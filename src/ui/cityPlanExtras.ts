/** Stadtplan: Zusatzteile wie in der Modellstadt (Brunnen, Spielplätze, Gärten, Ufer, Tonnen). */
import { geoOf, inShape } from '../game';
import type { GameMap } from '../game';
import { parkFountains, parkPlaygrounds, pavilions } from './parkSpots';
import { placesFor } from './landmarkPlaces';
import { gardenFurniture, vegetableBeds } from './gardenSpots';
import { buoys, coastJetties, lakeBenches, lakeBoathouses, lakeJetties, streamFootbridges } from './shoreSpots';
import { heightOf } from './terrain3d';
import { COLORS, type CityParts } from './cityTypes';


/**
 * Dinge, die in der Modellstadt stehen und im Stadtplan genauso erscheinen sollen (Musikpavillon,
 * Springbrunnen, Spielplatz in den Parks). Ohne Zufall – die Lagen kommen aus parkSpots.ts, wie in 3D.
 */
export function planExtras(map: GameMap, parts?: CityParts): { y: number; svg: string }[] {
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
  if (parts) out.push(...shoreExtras(map, parts), ...gardenExtras(map, parts));
  return out;
}

/**
 * Gemüsebeete und Gartenmöbel auf Gartenrasen – dieselben Plätze wie in der Modellstadt (gardenSpots.ts).
 * Ortskoordinaten wie im Modell: x längs (Hausrichtung), +y nach vorn.
 */
function gardenExtras(map: GameMap, parts: CityParts): { y: number; svg: string }[] {
  const lawns = parts.lawns ?? [];
  if (!lawns.length) return [];
  const f = (n: number) => n.toFixed(2);
  const hf = heightOf(map);
  const beds = vegetableBeds(map, lawns, parts.boxes, hf);
  const garden = gardenFurniture(map, lawns, parts.boxes, hf, beds.spots);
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

function shoreExtras(map: GameMap, parts: CityParts): { y: number; svg: string }[] {
  const geo = geoOf(map);
  if (geo.id !== 'felsenburg' && geo.id !== 'nebelinsel') return buoys(map).map(buoySvg);
  const f = (n: number) => n.toFixed(1);
  const deg = (r: number) => f((-r * 180) / Math.PI);
  const clears = placesFor(map).flatMap((p) => (p.clear ? [p.clear] : []));
  const free = (x: number, y: number) => !clears.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const parks = geo.zones.filter((z) => z.kind === 'park');
  const boxes = parts.boxes.filter((b) => free(b.cx, b.cy));
  const trees = parts.trees.filter((t) => {
    if (!free(t.x, t.y)) return false;
    if (!parks.some((z) => inShape([t.x, t.y], z.shape))) return true;
    const h = Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453;
    return h - Math.floor(h) > 0.5;
  });
  const hf = heightOf(map);
  const jetties = lakeJetties(map, boxes, hf, trees);
  const boathouses = lakeBoathouses(map, boxes, hf, trees, jetties);
  const benches = lakeBenches(map, boxes, trees, [...jetties, ...boathouses]);
  const spots = [...jetties, ...boathouses, ...benches, ...coastJetties(map, boxes, hf, trees), ...streamFootbridges(map, boxes, hf, trees), ...buoys(map)];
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
