/**
 * Stadtplan: Häuser mit dem Viertelcharakter der Modellstadt (houseLooks.ts). Die Generator-Häuser bleiben
 * wie sie sind (gleicher Zufall); darüber kommt je Haus eine Überzeichnung in dessen Ortskoordinaten:
 * Wandfarben wie in 3D (Putztöne, Fachwerk, Gründerzeit, Neubau mit Brüstungsbändern), Dachfarben
 * (Altstadt-Ziegel, Schiefer, andere Eindeckungen), Walmdächer und Türmchen der Villen, Trennwände der
 * Reihenhäuser, Ladeluken der Speicher.
 */
import type { CityBox } from './cityTypes';
import { hash } from './houseBase3d';
import { GZ_WALLS, INFILL, NEU_ACCENT, NEU_WALLS, OLD_ROOFS, PLASTER_3D, PLASTER_WALLS, SLATE, TILE_ALT, TIMBER, isOld, rowUnits } from './houseLooks';

type Pt = [number, number];

/** Farbe heller/dunkler (sRGB, wie shade() im Generator) */
function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + ((c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, '0');
}

const pick = (list: string[], v: number) => list[Math.floor(v * list.length)];

/** Wandfarbe wie houseWall in buildings3d.ts (ohne die Lichtanpassung); null = Generatorfarbe behalten */
function wallColor(b: CityBox, i: number, old: boolean): string | null {
  if (old) return pick(INFILL, hash(i + 29));
  if (b.look === 'neubau') return pick(NEU_WALLS, hash(i + 37));
  if (b.look === 'gruenderzeit') return tone(pick(GZ_WALLS, hash(i + 31)), 0.98 + hash(i + 33) * 0.06);
  if (PLASTER_WALLS.has(b.roof.wall)) return pick(PLASTER_3D, hash(i + 29));
  return null;
}

/** Dachfarbe wie houseRoof in buildings3d.ts; null = Generatorfarbe behalten */
function roofColor(b: CityBox, i: number, old: boolean): string | null {
  const k = 0.94 + hash(i + 17) * 0.12;
  if (b.look === 'speicher' || (b.look === 'villa' && hash(i + 47) < 0.45)) return tone(pick(SLATE, hash(i + 43)), k);
  if (old) return tone(pick(OLD_ROOFS, hash(i + 41)), k);
  if (b.roof.kind === 'pitched' && hash(i + 191) < 0.22) return tone(pick(TILE_ALT, hash(i + 193)), k);
  return null;
}

/**
 * Überzeichnung eines Hauses (Ortskoordinaten der Hausgruppe im Generator: Mitte 0,0, Breite w längs x,
 * Tiefe d längs y, Wände ragen um H in Richtung (sin ang, cos ang)). Leer, wenn sich nichts ändert.
 */
export function houseOverlay(b: CityBox, i: number, oldTown: (i: number) => boolean): string {
  const old = isOld(b, i, oldTown);
  const wall = wallColor(b, i, old);
  const roof = roofColor(b, i, old);
  const pitched = b.roof.kind === 'pitched';
  const villa = b.look === 'villa' && pitched;
  const units = b.look === 'reihen' && pitched ? rowUnits(b) : 0;
  if (!wall && !roof && !villa && !units && b.look !== 'speicher') return '';
  const f = (n: number) => n.toFixed(1);
  const pts = (p: Pt[]) => p.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
  const { w, d: h } = b;
  const x = -w / 2;
  const y = -h / 2;
  const ox = Math.sin(b.ang);
  const oy = Math.cos(b.ang);
  const dx = b.H * ox;
  const dy = b.H * oy;
  const A: Pt = [x, y];
  const B: Pt = [x + w, y];
  const C: Pt = [x + w, y + h];
  const D: Pt = [x, y + h];
  const sh = ([px, py]: Pt, k = 1): Pt => [px + dx * k, py + dy * k];
  let s = '';
  // Wände: dieselben sichtbaren Flächen wie box() im Generator, neu gefärbt und verziert
  const faces: [Pt, Pt, number][] = [
    [D, C, oy],
    [B, C, ox],
    [A, D, -ox],
    [A, B, -oy],
  ];
  const wallHex = wall ?? b.roof.wall;
  const accent = pick(NEU_ACCENT, hash(i + 39));
  for (const [p, q, facing] of faces) {
    if (facing <= 0.2) continue;
    const base = tone(wallHex, facing > 0.7 ? 1 : 0.76);
    if (wall) s += `<polygon points="${pts([p, q, sh(q), sh(p)])}" fill="${base}"/>`;
    const lerp = (t: number, k: number): Pt => [p[0] + (q[0] - p[0]) * t + dx * k, p[1] + (q[1] - p[1]) * t + dy * k];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (old) {
      // Fachwerk: Schwelle, Rähm, Ständer und je Feld eine Strebe
      const n = Math.max(2, Math.round(len / 3));
      let d = `M${pts([lerp(0, 0.04)])}L${pts([lerp(1, 0.04)])}M${pts([lerp(0, 0.5)])}L${pts([lerp(1, 0.5)])}M${pts([lerp(0, 0.96)])}L${pts([lerp(1, 0.96)])}`;
      for (let k = 0; k <= n; k++) d += `M${pts([lerp(k / n, 0.04)])}L${pts([lerp(k / n, 0.96)])}`;
      for (let k = 0; k < n; k += 2) d += `M${pts([lerp(k / n, 0.5)])}L${pts([lerp((k + 1) / n, 0.04)])}`;
      s += `<path d="${d}" fill="none" stroke="${TIMBER}" stroke-width="0.45"/>`;
    } else if (b.look === 'neubau') {
      // Brüstungsbänder in der Akzentfarbe, Fensterbänder dunkel
      for (let k = 0.22; k < 0.95; k += 0.26) {
        s += `<polygon points="${pts([lerp(0.04, k), lerp(0.96, k), lerp(0.96, k + 0.07), lerp(0.04, k + 0.07)])}" fill="${tone(accent, facing > 0.7 ? 1 : 0.8)}"/>`;
        s += `<line x1="${f(lerp(0.06, k + 0.13)[0])}" y1="${f(lerp(0.06, k + 0.13)[1])}" x2="${f(lerp(0.94, k + 0.13)[0])}" y2="${f(lerp(0.94, k + 0.13)[1])}" stroke="#4a5560" stroke-width="0.7" stroke-dasharray="1.6 0.6"/>`;
      }
    } else if (b.look === 'gruenderzeit') {
      // Stuckgesims unter der Traufe und Quaderputz im Erdgeschoss
      s += `<path d="M${pts([lerp(0, 0.06)])}L${pts([lerp(1, 0.06)])}" stroke="${tone(wallHex, 1.12)}" stroke-width="0.8"/>`;
      s += `<path d="M${pts([lerp(0, 0.78)])}L${pts([lerp(1, 0.78)])}" stroke="${tone(wallHex, 0.82)}" stroke-width="0.35"/>`;
    } else if (b.look === 'speicher' && facing > 0.7) {
      // Ladeluken übereinander in der Mitte der Schauseite, darüber der Kranbalken
      const luke = ['#5d6e4f', '#6e5139', '#506170'][Math.floor(hash(i + 61) * 3)];
      for (const k of [0.15, 0.45]) s += `<polygon points="${pts([lerp(0.44, k), lerp(0.56, k), lerp(0.56, k + 0.2), lerp(0.44, k + 0.2)])}" fill="${luke}"/>`;
    }
    // die gestrichelte Fensterreihe des Generators wieder obenauf
    if (wall && facing > 0.5 && !old && b.look !== 'neubau' && w > 6 && b.H > 2.5 && p === D) {
      const a = sh(D, 0.45);
      const c = sh(C, 0.45);
      s += `<line x1="${f(a[0] + 1.4)}" y1="${f(a[1])}" x2="${f(c[0] - 1.4)}" y2="${f(c[1])}" stroke="${tone(wallHex, 0.55)}" stroke-width="1.2" stroke-dasharray="1.3 1.7"/>`;
    }
  }
  if (!pitched) return s;
  // Dach neu: Satteldach (zwei Hälften) oder Walmdach, dazu Trennwände der Reihenhäuser und Türmchen
  const rc = roof ?? b.roof.color;
  if (roof || villa) {
    const light = tone(rc, 1.14);
    if (villa) {
      const long = w >= h;
      const t = Math.min(w, h) / 2;
      const r1: Pt = long ? [x + t, 0] : [0, y + t];
      const r2: Pt = long ? [x + w - t, 0] : [0, y + h - t];
      s += `<polygon points="${pts(long ? [A, B, r2, r1] : [A, D, r2, r1])}" fill="${light}"/>`;
      s += `<polygon points="${pts(long ? [D, C, r2, r1] : [B, C, r2, r1])}" fill="${rc}"/>`;
      s += `<polygon points="${pts(long ? [A, D, r1] : [A, B, r1])}" fill="${tone(rc, 1.06)}"/>`;
      s += `<polygon points="${pts(long ? [B, C, r2] : [D, C, r2])}" fill="${tone(rc, 0.94)}"/>`;
      s += `<path d="M${pts([r1])}L${pts([r2])}" stroke="${tone(rc, 0.75)}" stroke-width="0.4"/>`;
    } else if (w >= h) s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h / 2)}" fill="${light}"/><rect x="${f(x)}" y="${f(y + h / 2)}" width="${f(w)}" height="${f(h / 2)}" fill="${rc}"/>`;
    else s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w / 2)}" height="${f(h)}" fill="${light}"/><rect x="${f(x + w / 2)}" y="${f(y)}" width="${f(w / 2)}" height="${f(h)}" fill="${rc}"/>`;
    s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${tone(rc, 0.7)}" stroke-width="0.6"/>`;
  }
  if (units > 1) {
    // Brandwände zwischen den Reihenhäusern quer über das Dach
    let dd = '';
    for (let k = 1; k < units; k++) dd += w >= h ? `M${f(x + (w * k) / units)} ${f(y)}V${f(y + h)}` : `M${f(x)} ${f(y + (h * k) / units)}H${f(x + w)}`;
    s += `<path d="${dd}" stroke="${tone(rc, 0.62)}" stroke-width="0.7"/>`;
  }
  if (villa && hash(i + 97) < 0.4) {
    // Türmchen an einer Ecke mit Zeltdach
    const tx = (hash(i + 98) < 0.5 ? -1 : 1) * (w / 2 - 0.9);
    const ty = (hash(i + 99) < 0.5 ? -1 : 1) * (h / 2 - 0.9);
    const r = 1.85;
    const tc = rc;
    s +=
      `<rect x="${f(tx - r + 0.8)}" y="${f(ty - r + 1)}" width="${f(2 * r)}" height="${f(2 * r)}" fill="rgba(40,35,25,0.22)"/>` +
      `<polygon points="${pts([[tx - r, ty - r], [tx + r, ty - r], [tx, ty]])}" fill="${tone(tc, 1.16)}"/>` +
      `<polygon points="${pts([[tx + r, ty - r], [tx + r, ty + r], [tx, ty]])}" fill="${tone(tc, 0.92)}"/>` +
      `<polygon points="${pts([[tx + r, ty + r], [tx - r, ty + r], [tx, ty]])}" fill="${tc}"/>` +
      `<polygon points="${pts([[tx - r, ty + r], [tx - r, ty - r], [tx, ty]])}" fill="${tone(tc, 1.05)}"/>` +
      `<circle cx="${f(tx)}" cy="${f(ty)}" r="0.3" fill="#b8963e"/>`;
  }
  return s;
}
