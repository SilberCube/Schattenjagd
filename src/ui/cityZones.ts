/** Stadtplan: besondere Zonen und Wahrzeichen (aus generateCitySvg ausgelagert, gleicher Zufall in gleicher Reihenfolge). */
import { PARK_LAKE, inShape, shapeBounds, shapeCenter } from '../game';
import type { CityGeo, Pt, Zone } from '../game';

import { COLORS, shade, type Roof } from './cityTypes';

/** Was drawZone aus generateCitySvg braucht: Zufall, Zeichenhelfer und die Ausgabelisten. */
export interface ZoneCtx {
  geo: CityGeo;
  rng: () => number;
  rand: (a: number, b: number) => number;
  pick: <T>(arr: T[]) => T;
  f: (n: number) => string;
  rect: (x: number, y: number, w: number, h: number, fill: string, extra?: string) => string;
  polygon: (p: Pt[], fill: string, extra?: string) => string;
  ellipse: (cx: number, cy: number, rx: number, ry: number, fill: string, extra?: string) => string;
  lighthouse: (lx: number, ly: number) => string;
  tree: (x: number, y: number, r: number) => string;
  box: (x: number, y: number, w: number, h: number, H: number, roof: Roof, ox?: number, oy?: number) => string;
  tall: { y: number; svg: string }[];
  flat: string[];
  /** Stadtplan (nicht 3D-Boden): Kleinteile, die cityPlanExtras.ts wie die Modellstadt setzt, hier weglassen */
  plan?: boolean;
}

/** Wahrzeichen und besondere Zonen (Parks, Plätze, Häfen, Friedhöfe …) in den Stadtplan zeichnen. */
export function drawZone(c: ZoneCtx, z: Zone) {
  const { geo, rng, rand, pick, f, rect, polygon, ellipse, lighthouse, tree, box, tall, flat } = c;
  const plan = !!c.plan;
  const b = shapeBounds(z.shape);
  const [cx, cy] = shapeCenter(z.shape);
  const shapeSvg = (fill: string, extra = '') =>
    z.shape.type === 'ellipse' ? ellipse(z.shape.cx, z.shape.cy, z.shape.rx, z.shape.ry, fill, extra) : polygon(z.shape.points, fill, extra);
  const scatterTrees = (count: number, avoid: (p: Pt) => boolean) => {
    for (let i = 0; i < count; i++) {
      const p: Pt = [rand(b.minX + 3, b.maxX - 3), rand(b.minY + 3, b.maxY - 3)];
      if (!inShape(p, z.shape) || avoid(p)) continue;
      tall.push({ y: p[1], svg: tree(p[0], p[1], rand(2.6, 4.6)) });
    }
  };

  // Nur Stadtplan: Klotz wie box(), aber ohne Zufall und ohne Eintrag in die Hausliste (3D bleibt unberührt)
  const pbox = (x: number, y: number, w: number, h: number, H: number, roof: string, wall: string, pitched = true) => {
    let s = rect(x + 1.6, y + H * 0.9 + 1.2, w, h, 'rgba(40,35,25,0.18)');
    s += polygon([[x, y + h], [x + w, y + h], [x + w, y + h + H], [x, y + h + H]], wall);
    if (pitched && w >= h) s += rect(x, y, w, h / 2, shade(roof, 1.14)) + rect(x, y + h / 2, w, h / 2, roof);
    else if (pitched) s += rect(x, y, w / 2, h, shade(roof, 1.14)) + rect(x + w / 2, y, w / 2, h, roof);
    else s += rect(x, y, w, h, roof);
    return s + rect(x, y, w, h, 'none', ` stroke="${shade(roof, 0.7)}" stroke-width="0.6"`);
  };
  const umbrella = (x: number, y: number, col: string) =>
    `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x)}" y2="${f(y - 5)}" stroke="#6b5440" stroke-width="0.7"/>` +
    `<circle cx="${f(x)}" cy="${f(y - 5)}" r="3.4" fill="${col}"/><circle cx="${f(x)}" cy="${f(y - 5)}" r="3.4" fill="none" stroke="#fff" stroke-width="1.3" stroke-dasharray="1.8 1.8"/>`;

  switch (z.kind) {
    case 'park': {
      flat.push(shapeSvg(COLORS.park, ` stroke="${COLORS.parkEdge}" stroke-width="1.6" stroke-linejoin="round"`));
      const lake = z.id === 'stadtpark' ? PARK_LAKE : null;
      // geschwungene Wege
      if (z.shape.type === 'poly') {
        const ps = z.shape.points;
        for (let i = 0; i < ps.length; i += 2) {
          const a = ps[i];
          const c = ps[(i + Math.floor(ps.length / 2)) % ps.length];
          const ctrl: Pt = [cx + rand(-30, 30), cy + rand(-30, 30)];
          flat.push(`<path d="M${f(a[0])} ${f(a[1])} Q${f(ctrl[0])} ${f(ctrl[1])} ${f(c[0])} ${f(c[1])}" fill="none" stroke="${COLORS.path}" stroke-width="2.2"/>`);
        }
      }
      if (lake) {
        flat.push(ellipse(lake.cx, lake.cy, lake.rx + 3, lake.ry + 3, '#d8cfae'));
        flat.push(ellipse(lake.cx, lake.cy, lake.rx, lake.ry, COLORS.water, ` stroke="${COLORS.waterEdge}" stroke-width="1.2"`));
        flat.push(ellipse(lake.cx + 14, lake.cy - 4, 11, 6, COLORS.park));
        tall.push({ y: lake.cy - 4, svg: tree(lake.cx + 14, lake.cy - 6, 3.8) });
        for (let i = 0; i < 6; i++) {
          flat.push(`<path d="M${f(lake.cx - 40 + i * 12)} ${f(lake.cy + 12 - (i % 2) * 18)} q3 -1.6 6 0" fill="none" stroke="${COLORS.ripple}" stroke-width="1"/>`);
        }
        // Ruderboot und Glashaus
        flat.push(`<g transform="translate(${lake.cx - 22} ${lake.cy + 6}) rotate(-15)"><ellipse rx="6" ry="2.4" fill="#8a5a33"/><ellipse rx="4" ry="1.4" fill="#c59a6a"/></g>`);
        const gx = 690;
        const gy = 132;
        tall.push({
          y: gy,
          svg:
            ellipse(gx + 2, gy + 9, 20, 9, 'rgba(40,35,25,0.2)') +
            ellipse(gx, gy + 6, 19, 8.5, '#9fc6c8') +
            rect(gx - 19, gy - 2, 38, 8, '#bcdcdd') +
            ellipse(gx, gy - 2, 19, 8.5, '#d8eeee', ' stroke="#7aa6a8" stroke-width="0.8"') +
            ellipse(gx, gy - 7, 9, 5, '#e9f6f6', ' stroke="#7aa6a8" stroke-width="0.8"') +
            `<line x1="${gx - 19}" y1="${gy - 2}" x2="${gx + 19}" y2="${gy - 2}" stroke="#7aa6a8" stroke-width="0.5"/>`,
        });
      }
      const area = (b.maxX - b.minX) * (b.maxY - b.minY);
      scatterTrees(Math.round(area / 60), (p) =>
        lake ? ((p[0] - lake.cx) / (lake.rx + 6)) ** 2 + ((p[1] - lake.cy) / (lake.ry + 6)) ** 2 < 1 || Math.hypot(p[0] - 690, p[1] - 132) < 26 : false,
      );
      break;
    }
    case 'burg': {
      if (z.shape.type !== 'ellipse') break;
      const { rx, ry } = z.shape;
      // Burghügel: grün in der Stadt, auf dem Berggipfel kahler Fels mit Almrasen
      const hill = geo.elevation ? ['#c9c1aa', '#a39a82', '#d6cfba', '#cfd9a8'] : ['#8fc463', '#6a9c45', '#9ccd6e', '#a9d67b'];
      flat.push(ellipse(cx + 3, cy + 5, rx, ry, 'rgba(40,60,20,0.25)'));
      flat.push(ellipse(cx, cy, rx, ry, hill[0], ` stroke="${hill[1]}" stroke-width="1.4"`));
      flat.push(ellipse(cx - 4, cy - 5, rx * 0.75, ry * 0.72, hill[2]));
      flat.push(ellipse(cx - 7, cy - 9, rx * 0.5, ry * 0.47, hill[3]));
      // Serpentinenweg
      flat.push(`<path d="M${f(cx + rx - 4)} ${f(cy + 18)} Q${f(cx + 20)} ${f(cy + 30)} ${f(cx + 6)} ${f(cy + 14)} Q${f(cx - 14)} ${f(cy + 2)} ${f(cx + 8)} ${f(cy - 2)}" fill="none" stroke="${COLORS.path}" stroke-width="2.2"/>`);
      // Felsen und Bäume am Hang
      for (let i = 0; i < 26; i++) {
        const a = rand(0, Math.PI * 2);
        const r = rand(0.62, 0.92);
        const p: Pt = [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r];
        const svg = i % 4 === 0 ? ellipse(p[0], p[1], 3.4, 2.4, '#b9b3a2', ' stroke="#8c8676" stroke-width="0.6"') : tree(p[0], p[1], rand(2.6, 3.8));
        // wie in 3D (landmarkPlaces: clear um die Burg) – im Plan dort keine Bäume/Felsen
        if (c.plan && Math.abs(p[0] - (cx - 6)) < 45 && Math.abs(p[1] - (cy - 12)) < 32) continue;
        tall.push({ y: p[1], svg });
      }
      // Burg: Mauerring mit Türmen, Bergfried
      const bx = cx - 6;
      const by = cy - 12;
      const ring: Pt[] = [];
      for (let i = 0; i < 6; i++) ring.push([bx + Math.cos((i / 6) * Math.PI * 2) * 30, by + Math.sin((i / 6) * Math.PI * 2) * 20]);
      let s = polygon(ring.map(([x, y]) => [x + 2, y + 9] as Pt), 'rgba(40,35,25,0.22)');
      s += polygon(ring.map(([x, y]) => [x, y + 7] as Pt), '#a99d82');
      s += polygon(ring, '#d2c7a8', ' stroke="#8f8468" stroke-width="1.2"');
      s += polygon(ring.map(([x, y]) => [bx + (x - bx) * 0.82, by + (y - by) * 0.82] as Pt), '#c8bc9b');
      s += box(bx - 9, by - 9, 18, 14, 20, { kind: 'flat', color: '#9b9078', wall: '#d9cfb3' });
      s += box(bx + 4, by + 2, 16, 8, 9, { kind: 'pitched', color: '#6f8496', wall: '#d9cfb3' });
      for (const [x, y] of ring) {
        s += rect(x - 4, y - 8, 8, 10, '#c4b896') + ellipse(x, y + 2, 4, 2, '#b3a786') + ellipse(x, y - 8, 4.4, 2.4, '#7d6f57');
        s += `<path d="M${f(x - 4.6)} ${f(y - 8)} L${f(x)} ${f(y - 16)} L${f(x + 4.6)} ${f(y - 8)} Z" fill="#6f8496"/>`;
      }
      s += `<line x1="${bx}" y1="${by - 29}" x2="${bx}" y2="${by - 40}" stroke="#5c4f38" stroke-width="0.9"/><path d="M${bx} ${by - 40} l9 2.5 l-9 2.5 z" fill="#d23b2f"/>`;
      if (c.plan) {
        // wie das Blender-Modell (wahrzeichen3.py burg, in 3D 1,3-fach): Kapelle mit Dachreiter im Westen, Brunnen im Hof, Torhaus im Süden
        s += pbox(bx - 24, by - 2, 10, 8, 8, '#6f8496', '#d9cfb3');
        s += `<path d="M${f(bx - 17)} ${f(by + 2)} L${f(bx - 16)} ${f(by - 6)} L${f(bx - 15)} ${f(by + 2)} Z" fill="#5d6f80"/>`;
        s += ellipse(bx - 4, by + 12, 1.8, 1.2, '#8f8468') + ellipse(bx - 4, by + 11.6, 1.1, 0.7, '#5e8fb0');
        s += pbox(bx - 4.5, by + 14.8, 9, 5, 10, '#9b9078', '#d2c7a8', false) + rect(bx - 1.8, by + 26, 3.6, 4.6, '#4d4436');
        s = `<g transform="translate(${f(bx)} ${f(by)}) scale(1.3) translate(${f(-bx)} ${f(-by)})">${s}</g>`;
      }
      tall.push({ y: by + (c.plan ? 26 : 20), svg: s });
      break;
    }
    case 'rennbahn': {
      if (z.shape.type !== 'ellipse') break;
      const { rx, ry } = z.shape;
      flat.push(ellipse(cx, cy, rx, ry, '#8fca61', ' stroke="#6aa847" stroke-width="1.2"'));
      flat.push(ellipse(cx, cy, rx - 9, ry - 9, 'none', ' stroke="#c98b55" stroke-width="10"'));
      flat.push(ellipse(cx, cy, rx - 3.5, ry - 3.5, 'none', ' stroke="#fff" stroke-width="0.9"'));
      flat.push(ellipse(cx, cy, rx - 14.5, ry - 14.5, 'none', ' stroke="#fff" stroke-width="0.9"'));
      flat.push(ellipse(cx, cy, rx - 15, ry - 15, '#9ad46c'));
      flat.push(ellipse(cx + 18, cy + 2, 12, 6, COLORS.water, ` stroke="${COLORS.waterEdge}" stroke-width="0.8"`));
      flat.push(`<line x1="${f(cx - 6)}" y1="${f(cy + ry - 14)}" x2="${f(cx - 6)}" y2="${f(cy + ry - 4)}" stroke="#fff" stroke-width="1.6"/>`);
      tall.push({ y: cy - ry + 6, svg: box(cx - 34, cy - ry + 4, 68, 8, 8, { kind: 'flat', color: '#8aa0b2', wall: '#e9e2d0' }) });
      for (const k of [-1, 0, 1]) {
        const hx = cx - 30 + k * 7;
        flat.push(ellipse(hx, cy + ry - 9.5 - Math.abs(k) * 0.5, 2.2, 1.3, ['#5b3a24', '#2b2b2b', '#8b5a2b'][k + 1]));
      }
      break;
    }
    case 'friedhof': {
      flat.push(shapeSvg('#8fc06c', ' stroke="#5e9a42" stroke-width="1.4"'));
      for (let y = b.minY + 7; y < b.maxY - 5; y += 5) {
        for (let x = b.minX + 7; x < b.maxX - 5; x += 4) {
          // im Stadtplan zeichnet cityPlanExtras.ts die Gräber der Modellstadt (Zufall läuft gleich weiter)
          if (inShape([x, y], z.shape) && rng() < 0.75 && Math.hypot(x - cx, y - cy) > 14 && !c.plan) flat.push(rect(x, y, 1.6, 2.4, '#b9b7ad'));
        }
      }
      if (z.shape.type === 'poly') {
        const ps = z.shape.points;
        for (let i = 0; i < ps.length; i++) {
          const [ax, ay] = ps[i];
          const [qx, qy] = ps[(i + 1) % ps.length];
          for (let t = 0.08; t < 1; t += 0.14) tall.push({ y: ay + (qy - ay) * t, svg: tree(ax + (qx - ax) * t, ay + (qy - ay) * t, 3) });
        }
      }
      const chapel: Roof = { kind: 'pitched', color: '#6f8496', wall: '#dccfb5' };
      tall.push({ y: cy, svg: box(cx - 3, cy - 9, 6, 15, 7, chapel) + box(cx - 8, cy - 4, 16, 5, 7, chapel) });
      break;
    }
    case 'kirmes': {
      flat.push(shapeSvg('#e9d9a8', ' stroke="#cbb77f" stroke-width="1.2"'));
      // Riesenrad
      const wx = cx - 18;
      const wy = cy - 6;
      const R = 22;
      let s = `<line x1="${wx - 12}" y1="${wy + R + 8}" x2="${wx}" y2="${wy}" stroke="#7a7f86" stroke-width="2"/><line x1="${wx + 12}" y1="${wy + R + 8}" x2="${wx}" y2="${wy}" stroke="#7a7f86" stroke-width="2"/>`;
      s += `<circle cx="${wx}" cy="${wy}" r="${R}" fill="none" stroke="#e4e7ea" stroke-width="2.4"/><circle cx="${wx}" cy="${wy}" r="${R}" fill="none" stroke="#9aa1a8" stroke-width="0.8"/>`;
      const gondola = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#9b59b6', '#e67e22'];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const gx = wx + Math.cos(a) * R;
        const gy = wy + Math.sin(a) * R;
        s += `<line x1="${wx}" y1="${wy}" x2="${f(gx)}" y2="${f(gy)}" stroke="#b7bdc3" stroke-width="0.7"/>`;
        s += rect(gx - 2.4, gy, 4.8, 4, gondola[i % gondola.length], ' stroke="#444" stroke-width="0.4"');
      }
      s += `<circle cx="${wx}" cy="${wy}" r="2.6" fill="#7a7f86"/>`;
      tall.push({ y: wy + R, svg: s });
      // Karussell
      const kx = cx + 28;
      const ky = cy + 14;
      let k = ellipse(kx + 1.5, ky + 6, 12, 5, 'rgba(40,35,25,0.2)') + rect(kx - 11, ky - 1, 22, 6, '#f3e6c8') + ellipse(kx, ky + 5, 11, 4.4, '#e8d6ad');
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2;
        const a1 = ((i + 1) / 8) * Math.PI * 2;
        k += `<path d="M${kx} ${ky - 4} L${f(kx + Math.cos(a0) * 12)} ${f(ky - 1 + Math.sin(a0) * 5)} L${f(kx + Math.cos(a1) * 12)} ${f(ky - 1 + Math.sin(a1) * 5)} Z" fill="${i % 2 ? '#fff' : '#d8383b'}"/>`;
      }
      tall.push({ y: ky + 5, svg: k });
      // Zelte und Buden
      for (let i = 0; i < 5; i++) {
        const tx = cx + rand(-40, 45);
        const ty = cy + rand(8, 34);
        if (!inShape([tx, ty], z.shape, 0) || Math.hypot(tx - wx, ty - wy) < 30 || Math.hypot(tx - kx, ty - ky) < 16) continue;
        const c = pick(['#d8383b', '#2e86c1', '#27ae60', '#f39c12']);
        tall.push({
          y: ty,
          svg: box(tx - 5, ty - 3, 10, 6, 3.5, { kind: 'flat', color: c, wall: '#f4efe2' }) +
            `<path d="M${f(tx - 5)} ${f(ty - 3)} h10" stroke="#fff" stroke-width="1.4" stroke-dasharray="1.6 1.6"/>`,
        });
      }
      break;
    }
    case 'hafen': {
      flat.push(shapeSvg('#c9c7bf', ' stroke="#a3a097" stroke-width="1"'));
      const cols = ['#c0392b', '#2e86c1', '#27ae60', '#d68910', '#7d3c98', '#839192', '#16a085'];
      for (let y = b.minY + 4; y < b.maxY - 6; y += 5.4) {
        for (let x = b.minX + 4; x < b.maxX - 30; x += 13) {
          if (rng() < 0.82) {
            const c = pick(cols);
            tall.push({ y, svg: box(x, y, 11, 3.4, 1.8, { kind: 'flat', color: c, wall: shade(c, 0.8) }) });
          }
        }
      }
      // Kaikante mit Kränen zum Meer
      for (let y = b.minY + 14; y < b.maxY; y += 34) {
        const x = b.maxX - 12;
        tall.push({
          y: y + 30,
          svg:
            `<g stroke="#b9861a" stroke-width="1.6" fill="none"><line x1="${x - 5}" y1="${y + 8}" x2="${x - 5}" y2="${y - 18}"/><line x1="${x + 5}" y1="${y + 8}" x2="${x + 5}" y2="${y - 18}"/>` +
            `<line x1="${x - 12}" y1="${y - 18}" x2="${x + 30}" y2="${y - 18}"/><line x1="${x - 5}" y1="${y - 10}" x2="${x + 5}" y2="${y - 10}"/></g>` +
            rect(x - 7, y - 22, 14, 5, '#f0bf3a', ' stroke="#b9861a" stroke-width="0.8"'),
        });
      }
      break;
    }
    case 'bahnhof': {
      flat.push(shapeSvg(COLORS.pavement));
      let s = box(b.minX + 4, b.minY + 18, b.maxX - b.minX - 8, b.maxY - b.minY - 22, 9, { kind: 'flat', color: '#c6d6e0', wall: '#c9b48f' });
      for (let x = b.minX + 9; x < b.maxX - 6; x += 6) {
        s += `<line x1="${x}" y1="${b.minY + 19}" x2="${x}" y2="${b.maxY - 5}" stroke="#9fb4c2" stroke-width="1.2"/>`;
      }
      s += box(b.minX + 2, b.minY + 6, b.maxX - b.minX - 4, 12, 13, { kind: 'pitched', color: '#7d8b97', wall: '#dcc9a3' });
      const mx = (b.minX + b.maxX) / 2;
      s += box(mx - 5, b.minY - 2, 10, 9, 22, { kind: 'flat', color: '#7d8b97', wall: '#dcc9a3' });
      s += `<circle cx="${mx}" cy="${b.minY + 14}" r="2.6" fill="#fff" stroke="#555" stroke-width="0.6"/>`;
      tall.push({ y: b.minY + 24, svg: s });
      break;
    }
    case 'markt': {
      flat.push(shapeSvg(COLORS.pavement, ' stroke="#c9c1ae" stroke-width="1"'));
      for (let x = b.minX + 4; x < b.maxX; x += 5) flat.push(`<line x1="${x}" y1="${b.minY}" x2="${x}" y2="${b.maxY}" stroke="#d6cfbf" stroke-width="0.5"/>`);
      // Dom
      const stone = '#dccfb5';
      const slate: Roof = { kind: 'pitched', color: '#6f8496', wall: stone };
      const dx = b.minX + 10;
      const dy = b.minY + 6;
      tall.push({
        y: dy + 14,
        svg:
          box(dx + 20, dy, 10, 26, 12, slate) +
          box(dx, dy + 8, 42, 11, 12, slate) +
          `<circle cx="${dx + 44}" cy="${dy + 13.5}" r="6.5" fill="#62778a" stroke="#4d5f70" stroke-width="0.8"/>` +
          box(dx - 6, dy + 7, 9, 9, 26, { kind: 'flat', color: '#62778a', wall: stone }) +
          `<path d="M${dx - 6} ${dy + 7} L${dx - 1.5} ${dy + 1} L${dx + 3} ${dy + 7} Z" fill="#53687a"/>`,
      });
      // Brunnen und Marktstände
      flat.push(`<circle cx="${b.maxX - 14}" cy="${b.maxY - 12}" r="5.5" fill="${COLORS.water}" stroke="#9b9585" stroke-width="1.4"/>`);
      for (let i = 0; i < 4; i++) {
        const sx = b.minX + 8 + i * 12;
        const sy = b.maxY - 14;
        tall.push({ y: sy, svg: box(sx, sy, 9, 6, 3, { kind: 'flat', color: i % 2 ? '#d8383b' : '#2e86c1', wall: '#f4efe2' }) + `<path d="M${sx} ${sy} h9" stroke="#fff" stroke-width="1.2" stroke-dasharray="1.5 1.5"/>` });
      }
      break;
    }
    case 'stadion': {
      if (z.shape.type !== 'ellipse') break;
      const { rx, ry } = z.shape;
      const H = 7;
      tall.push({
        y: cy,
        svg:
          ellipse(cx + 2, cy + H + 2, rx, ry, 'rgba(40,35,25,0.2)') +
          ellipse(cx, cy + H, rx, ry, '#9a9ea3') +
          rect(cx - rx, cy, rx * 2, H, '#9a9ea3') +
          ellipse(cx, cy, rx, ry, '#d9dcdf', ' stroke="#8d9297" stroke-width="0.8"') +
          ellipse(cx, cy, rx - 6, ry - 6, '#c65f45') +
          ellipse(cx, cy, rx - 11, ry - 11, '#5fb43a') +
          `<rect x="${f(cx - rx + 16)}" y="${f(cy - ry + 14)}" width="${f(2 * rx - 32)}" height="${f(2 * ry - 28)}" fill="none" stroke="#fff" stroke-width="0.8"/>` +
          `<line x1="${f(cx)}" y1="${f(cy - ry + 14)}" x2="${f(cx)}" y2="${f(cy + ry - 14)}" stroke="#fff" stroke-width="0.8"/>` +
          `<circle cx="${f(cx)}" cy="${f(cy)}" r="4" fill="none" stroke="#fff" stroke-width="0.8"/>`,
      });
      break;
    }
    case 'uni': {
      flat.push(shapeSvg('#a6d17d', ' stroke="#7fb05a" stroke-width="1"'));
      const roof: Roof = { kind: 'pitched', color: '#b8573c', wall: '#efe0c0' };
      const w = b.maxX - b.minX;
      let s = box(b.minX + 6, b.minY + 4, w - 12, 12, 11, roof);
      s += box(b.minX + 6, b.minY + 16, 12, 30, 10, roof);
      s += box(b.maxX - 18, b.minY + 16, 12, 30, 10, roof);
      const mx = (b.minX + b.maxX) / 2;
      s += ellipse(mx, b.minY + 4, 8, 5, '#6d8f8f', ' stroke="#4f6e6e" stroke-width="0.8"') + ellipse(mx - 2, b.minY + 2.5, 3.5, 2, '#8fb1b1');
      const trees = tree(mx - 10, b.minY + 34, 3.4) + tree(mx + 10, b.minY + 38, 3.6) + tree(mx, b.minY + 46, 3);
      if (plan) {
        // wie das Modell (wahrzeichen2.py uni): Ehrenhof aus Kies vor dem Säulenportikus, Mittelweg zum offenen Südrand, keine Hofbäume
        flat.push(rect(mx - 23, cy - 9.5, 46, 8.7, '#d6c9a8', ' stroke="#b9ab88" stroke-width="0.5"') + rect(mx - 3.4, cy - 0.8, 6.8, b.maxY - cy + 0.8, '#d6c9a8', ' stroke="#b9ab88" stroke-width="0.5"'));
        s += pbox(mx - 9, cy - 15, 18, 5.5, 8, '#e3d8bd', '#f4efe2', false);
        for (let x = mx - 7.5; x <= mx + 7.6; x += 3) s += `<line x1="${f(x)}" y1="${f(cy - 9.5)}" x2="${f(x)}" y2="${f(cy - 1.5)}" stroke="#fff" stroke-width="1.1"/>`;
        s += `<path d="M${f(mx - 9)} ${f(cy - 15)} L${mx} ${f(cy - 19)} L${f(mx + 9)} ${f(cy - 15)} Z" fill="#efe6d0" stroke="#bfb49a" stroke-width="0.5"/>`;
      }
      tall.push({ y: b.minY + 20, svg: s });
      if (!plan) tall.push({ y: b.minY + 40, svg: trees });
      break;
    }
    case 'muehle': {
      flat.push(shapeSvg('#a3d27f'));
      for (let i = 0; i < 5; i++) flat.push(`<path d="M${f(b.minX + 6)} ${f(b.minY + 12 + i * 9)} h${f(b.maxX - b.minX - 12)}" stroke="#c6dc8f" stroke-width="3"/>`);
      let s = ellipse(cx + 2, cy + 6, 9, 4, 'rgba(40,35,25,0.2)') + rect(cx - 7, cy - 14, 14, 18, '#efe3c6') + ellipse(cx, cy + 4, 7, 3, '#e2d4b2') + ellipse(cx, cy - 14, 7, 3, '#7d6047');
      s += `<path d="M${cx - 7} ${cy - 14} L${cx} ${cy - 24} L${cx + 7} ${cy - 14} Z" fill="#8c6a4e"/>`;
      if (plan) {
        // wie das Modell (wahrzeichen2.py muehle): Galerie mit Geländer auf halber Höhe, Steert nach Osten
        s += ellipse(cx, cy - 3.5, 9.4, 3.4, '#8a6a4c', ' stroke="#5c4632" stroke-width="0.5"') + rect(cx - 6.4, cy - 5.6, 12.8, 2.4, '#efe3c6');
        s += `<path d="M${f(cx - 9.4)} ${f(cy - 4.8)} a9.4 3.4 0 0 0 18.8 0" fill="none" stroke="#5c4632" stroke-width="0.5" stroke-dasharray="0.6 0.9"/>`;
        s += `<line x1="${f(cx + 4)}" y1="${f(cy - 15)}" x2="${f(cx + 11)}" y2="${f(cy + 0.5)}" stroke="#6b5440" stroke-width="0.8"/>`;
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.35;
        const ex = cx + Math.cos(a) * 22;
        const ey = cy - 18 + Math.sin(a) * 22;
        s += `<line x1="${cx}" y1="${cy - 18}" x2="${f(ex)}" y2="${f(ey)}" stroke="#6b5440" stroke-width="1.4"/>`;
        const px = -Math.sin(a) * 3.5;
        const py = Math.cos(a) * 3.5;
        s += polygon([[cx + Math.cos(a) * 7, cy - 18 + Math.sin(a) * 7], [ex, ey], [ex + px, ey + py], [cx + Math.cos(a) * 7 + px, cy - 18 + Math.sin(a) * 7 + py]], '#f6f1e4', ' stroke="#8b7a62" stroke-width="0.5"');
      }
      s += `<circle cx="${cx}" cy="${cy - 18}" r="2" fill="#5c4632"/>`;
      tall.push({ y: cy + 4, svg: s });
      break;
    }
    case 'moor': {
      flat.push(shapeSvg('#a3ad7c', ' stroke="#7f8a5a" stroke-width="1.4" stroke-linejoin="round"'));
      // Tümpel, Heidekraut und ein Bohlenweg
      for (let i = 0; i < 40; i++) {
        const p: Pt = [rand(b.minX + 8, b.maxX - 8), rand(b.minY + 8, b.maxY - 8)];
        if (!inShape(p, z.shape, -6)) continue;
        if (i % 3 === 0) flat.push(ellipse(p[0], p[1], rand(5, 11), rand(3, 5), '#6f8f8c', ' stroke="#58716b" stroke-width="0.6"'));
        else flat.push(ellipse(p[0], p[1], rand(4, 8), rand(2.5, 4), pick(['#b08aa6', '#8e9a62', '#c2a6b8'])));
      }
      flat.push(`<path d="M${f(b.minX + 10)} ${f(cy + 14)} Q${f(cx)} ${f(cy - 18)} ${f(b.maxX - 12)} ${f(cy + 6)}" fill="none" stroke="#8a6a46" stroke-width="3" stroke-dasharray="2 1.2"/>`);
      for (let i = 0; i < 70; i++) {
        const p: Pt = [rand(b.minX + 4, b.maxX - 4), rand(b.minY + 4, b.maxY - 4)];
        if (!inShape(p, z.shape, -3)) continue;
        tall.push({
          y: p[1],
          svg: [-1.6, 0, 1.6].map((o) => `<line x1="${f(p[0] + o)}" y1="${f(p[1])}" x2="${f(p[0] + o * 1.8)}" y2="${f(p[1] - 5)}" stroke="#5f6b34" stroke-width="0.8"/>`).join(''),
        });
      }
      break;
    }
    case 'ruine': {
      if (z.shape.type !== 'ellipse') break;
      const { rx, ry } = z.shape;
      flat.push(ellipse(cx + 3, cy + 5, rx, ry, 'rgba(40,60,20,0.25)'));
      flat.push(ellipse(cx, cy, rx, ry, '#8fc463', ' stroke="#6a9c45" stroke-width="1.4"'));
      flat.push(ellipse(cx - 4, cy - 4, rx * 0.72, ry * 0.7, '#9ccd6e'));
      // Mauerreste: Ring mit Lücken, ein halber Turm
      const stone = '#c9c0a8';
      let s = '';
      for (let i = 0; i < 8; i++) {
        if (i === 2 || i === 5) continue;
        const a0 = (i / 8) * Math.PI * 2;
        const a1 = ((i + 0.8) / 8) * Math.PI * 2;
        const p0: Pt = [cx + Math.cos(a0) * rx * 0.55, cy + Math.sin(a0) * ry * 0.55];
        const p1: Pt = [cx + Math.cos(a1) * rx * 0.55, cy + Math.sin(a1) * ry * 0.55];
        const hr = rand(2, 5);
        // Stadtplan: Mauerhöhen wie im Blender-Modell (wahrzeichen3.py ruine)
        const h = c.plan ? [4.2, 6.5, 0, 3.1, 7.4, 0, 5.2, 2.8][i] * 0.8 : hr;
        s += polygon([p0, p1, [p1[0], p1[1] - h], [p0[0], p0[1] - h]], shade(stone, 0.85));
        s += `<line x1="${f(p0[0])}" y1="${f(p0[1] - h)}" x2="${f(p1[0])}" y2="${f(p1[1] - h)}" stroke="${stone}" stroke-width="2.4"/>`;
      }
      s += box(cx - 6, cy - 10, 12, 10, 14, { kind: 'flat', color: '#b3aa92', wall: stone });
      s += `<path d="M${f(cx - 6)} ${f(cy - 10)} l4 -3 l3 2 l5 -2 v3 z" fill="#ece6d4"/>`;
      if (c.plan) {
        // Torbogen mit Kellereingang im Westen wie im Modell
        const gx = cx - rx * 0.55;
        s += pbox(gx - 1.5, cy - 4.5, 3, 9, 8, '#b3aa92', shade(stone, 0.85), false) + `<path d="M${f(gx - 1.5)} ${f(cy + 12.5)} v-2.6 a1.5 1.5 0 0 1 3 0 v2.6 z" fill="#4d4436"/>`;
      }
      for (let i = 0; i < 9; i++) {
        const a = rand(0, Math.PI * 2);
        const p: Pt = [cx + Math.cos(a) * rx * rand(0.7, 0.9), cy + Math.sin(a) * ry * rand(0.7, 0.9)];
        tall.push({ y: p[1], svg: i % 3 === 0 ? ellipse(p[0], p[1], 3, 2, '#b9b3a2', ' stroke="#8c8676" stroke-width="0.6"') : tree(p[0], p[1], rand(2.6, 3.6)) });
      }
      tall.push({ y: cy + 4, svg: s });
      break;
    }
    case 'leuchtturm': {
      flat.push(shapeSvg('#bdb6a4', ' stroke="#8f8a7a" stroke-width="1.2"'));
      flat.push(ellipse(cx - 6, cy + 6, 9, 5, '#cfc8b4'));
      tall.push({ y: cy + 12, svg: lighthouse(cx + 2, cy + 6) + box(cx - 18, cy + 2, 10, 7, 5, { kind: 'pitched', color: '#bd553a', wall: '#f4ead6' }) });
      break;
    }
    case 'fischerhafen': {
      flat.push(shapeSvg(COLORS.pavement, ' stroke="#bdb39c" stroke-width="1"'));
      for (let x = b.minX + 4; x < b.maxX; x += 6) flat.push(`<line x1="${x}" y1="${b.minY}" x2="${x}" y2="${b.maxY}" stroke="#d6cfbf" stroke-width="0.5"/>`);
      // Holzstege in die Bucht
      for (const x of [b.minX + 22, cx + 6, b.maxX - 24]) {
        flat.push(rect(x - 3, b.maxY - 2, 6, 30, '#9a7048', ' stroke="#6f4e30" stroke-width="0.6"'));
        for (let y = b.maxY + 2; y < b.maxY + 28; y += 3) flat.push(`<line x1="${x - 3}" y1="${y}" x2="${x + 3}" y2="${y}" stroke="#7d5a38" stroke-width="0.5"/>`);
      }
      // Fischerhütten, Kisten und Netze
      for (let i = 0; i < 4; i++) {
        const hx = b.minX + 8 + i * 34;
        const hut = box(hx, b.minY + 3, 14, 9, 6, { kind: 'pitched', color: pick(['#2e6f9e', '#bd553a', '#3f8f5b']), wall: '#efe5cf' });
        // Stadtplan: Dachfarben und Netzgestelle wie im Modell (wahrzeichen3.py fischerhafen)
        if (!plan) tall.push({ y: b.minY + 10, svg: hut });
        else {
          const nx = hx + 19;
          tall.push({
            y: b.minY + 10,
            svg: pbox(hx, b.minY + 3, 14, 9, 6, ['#2e6f9e', '#bd553a', '#3f8f5b', '#2e6f9e'][i], '#efe5cf') +
              `<path d="M${f(nx - 3.5)} ${f(cy - 6)} v-3.4 h7 v3.4" fill="none" stroke="#6f4e30" stroke-width="0.6"/>` +
              rect(nx - 3.2, cy - 9.2, 6.4, 2.4, 'rgba(107,124,134,0.55)', ' stroke="#6b7c86" stroke-width="0.3" stroke-dasharray="0.6 0.6"'),
          });
        }
      }
      for (let i = 0; i < 6; i++) {
        const kx = rand(b.minX + 6, b.maxX - 10);
        const crate = box(kx, b.maxY - 10, 5, 4, 2.5, { kind: 'flat', color: '#b98a52', wall: '#9a7048' });
        if (!plan) tall.push({ y: b.maxY - 6, svg: crate });
      }
      if (plan) {
        // Kisten mit Fass an festen Stellen und Räucherkate mit Schornstein im Osten
        for (const [x, y] of [[-60, -12], [-44, -10], [-30, -14], [-12, -11], [14, -13], [28, -9], [44, -12], [62, -10]] as Pt[]) {
          tall.push({ y: cy - y + 1, svg: pbox(cx + x - 1.3, cy - y - 2.3, 2.6, 1.8, 2.2, '#b98a52', '#9a7048', false) + ellipse(cx + x + 3.2, cy - y - 1.4, 0.8, 0.6, '#7d5a38') });
        }
        tall.push({ y: cy + 6, svg: pbox(cx + 54, cy - 2, 10, 8, 4.5, '#a89060', '#8a6a4c') + rect(cx + 61, cy - 3, 1.8, 4.4, '#7d6a58') });
      }
      flat.push(`<path d="M${f(cx - 20)} ${f(cy + 4)} q8 6 16 0 q8 -6 16 0" fill="none" stroke="#6b7c86" stroke-width="1" stroke-dasharray="1 1.2"/>`);
      break;
    }
    case 'fels': {
      if (z.shape.type !== 'poly') break;
      const ps = z.shape.points;
      // Felswand: Schatten, Gestein, Abbruchkante mit Schraffur
      flat.push(polygon(ps.map(([x, y]) => [x + 3, y + 6] as Pt), 'rgba(50,40,25,0.25)'));
      flat.push(polygon(ps, '#b3a991', ' stroke="#7d7461" stroke-width="1.3" stroke-linejoin="round"'));
      const [a, c] = [ps[0], ps[1]];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      for (let t = 0.02; t < 1; t += 3.6 / len) {
        const x = a[0] + (c[0] - a[0]) * t;
        const y = a[1] + (c[1] - a[1]) * t;
        flat.push(`<line x1="${f(x)}" y1="${f(y + 1)}" x2="${f(x + rand(-1, 1))}" y2="${f(y + rand(7, 13))}" stroke="#625a4b" stroke-width="1.2"/>`);
      }
      flat.push(`<path d="M${f(a[0])} ${f(a[1])} L${f(c[0])} ${f(c[1])}" stroke="#5f584a" stroke-width="2" stroke-linecap="round"/>`);
      for (let i = 0; i < 14; i++) {
        const p: Pt = [rand(b.minX - 10, b.maxX + 10), rand(b.minY - 12, b.maxY + 12)];
        if (inShape(p, z.shape, 1)) continue;
        tall.push({ y: p[1], svg: i % 2 ? ellipse(p[0], p[1], rand(2, 4), rand(1.5, 2.6), '#b9b3a2', ' stroke="#8c8676" stroke-width="0.6"') : tree(p[0], p[1], rand(2.4, 3.4)) });
      }
      break;
    }
    case 'kloster': {
      flat.push(shapeSvg('#cfe1ad', ' stroke="#a7c487" stroke-width="1"'));
      const stone = '#e6dcc4';
      const roof: Roof = { kind: 'pitched', color: '#8c5a3f', wall: stone };
      const x0 = b.minX + 10;
      const y0 = b.minY + 8;
      const w = b.maxX - b.minX - 20;
      const h = b.maxY - b.minY - 22;
      // Kreuzgang um einen Kräutergarten, Kirche mit Turm an der Nordseite
      flat.push(rect(x0 + 10, y0 + 12, w - 20, h - 16, '#9fcf74'));
      flat.push(`<path d="M${f(x0 + 10 + (w - 20) / 2)} ${f(y0 + 12)} v${f(h - 16)} M${f(x0 + 10)} ${f(y0 + 12 + (h - 16) / 2)} h${f(w - 20)}" stroke="${COLORS.path}" stroke-width="1.6"/>`);
      if (plan) {
        // Kräutergarten wie im Modell: Pflanzreihen (grün, dunkelgrün, Lavendel) in vier Beeten, Brunnen in der Mitte
        const gcx = x0 + 10 + (w - 20) / 2;
        const gcy = y0 + 12 + (h - 16) / 2;
        const gx0 = x0 + 11;
        const gx1 = x0 + w - 11;
        const gy0 = y0 + 13;
        const gy1 = y0 + h - 5;
        for (let y = gy0 + 1; y < gy1 - 0.5; y += 2) {
          if (Math.abs(y - gcy) < 1.6) continue;
          const col = ['#7fb35a', '#5f9444', '#9b86c4'][Math.round((y - gy0) / 2) % 3];
          flat.push(`<path d="M${f(gx0)} ${f(y)} H${f(gcx - 1.6)} M${f(gcx + 1.6)} ${f(y)} H${f(gx1)}" stroke="${col}" stroke-width="1"/>`);
        }
        flat.push(ellipse(gcx, gcy, 2.6, 1.9, stone, ' stroke="#b9ad92" stroke-width="0.5"') + ellipse(gcx, gcy, 1.4, 1, '#5e8fb0'));
      }
      let s = box(x0, y0, w, 10, 10, roof);
      s += box(x0 + w - 12, y0 - 6, 10, 10, 26, { kind: 'flat', color: '#6f5643', wall: stone });
      s += `<path d="M${f(x0 + w - 12)} ${f(y0 - 6)} L${f(x0 + w - 7)} ${f(y0 - 14)} L${f(x0 + w - 2)} ${f(y0 - 6)} Z" fill="#5d4637"/>`;
      tall.push({ y: y0 + 6, svg: s });
      tall.push({ y: y0 + h, svg: box(x0, y0 + 10, 8, h - 4, 7, roof) + box(x0 + w - 8, y0 + 10, 8, h - 4, 7, roof) + box(x0, y0 + h + 2, w, 8, 7, roof) });
      break;
    }
    case 'strandbad': {
      flat.push(shapeSvg('#efdfae', ' stroke="#d6c088" stroke-width="1"'));
      // Steg in den See und Badehaus
      flat.push(rect(cx - 3, b.maxY - 4, 6, 34, '#9a7048', ' stroke="#6f4e30" stroke-width="0.6"'));
      tall.push({ y: b.minY + 10, svg: box(b.minX + 6, b.minY + 2, 26, 9, 6, { kind: 'flat', color: '#2e86c1', wall: '#f4f1ea' }) + `<path d="M${b.minX + 6} ${b.minY + 2} h26" stroke="#fff" stroke-width="1.4" stroke-dasharray="2 2"/>` });
      // Sonnenschirme und Handtücher
      for (let i = 0; i < 9; i++) {
        const p: Pt = [rand(b.minX + 38, b.maxX - 8), rand(b.minY + 8, b.maxY - 6)];
        const c = pick(['#d8383b', '#f1c40f', '#2e86c1', '#27ae60', '#e67e22']);
        if (plan) continue; // Stadtplan: feste Plätze wie im Modell (unten)
        if (i % 2) flat.push(rect(p[0] - 3, p[1] - 1.5, 6, 3, c));
        else {
          tall.push({
            y: p[1],
            svg:
              `<line x1="${f(p[0])}" y1="${f(p[1])}" x2="${f(p[0])}" y2="${f(p[1] - 6)}" stroke="#6b5440" stroke-width="0.7"/>` +
              `<circle cx="${f(p[0])}" cy="${f(p[1] - 6)}" r="5" fill="${c}"/><circle cx="${f(p[0])}" cy="${f(p[1] - 6)}" r="5" fill="none" stroke="#fff" stroke-width="1.6" stroke-dasharray="2.6 2.6"/>`,
          });
        }
      }
      // Bademeister-Turm
      tall.push({ y: b.maxY, svg: `<path d="M${f(b.maxX - 16)} ${f(b.maxY - 2)} l3 -12 l3 12" fill="none" stroke="#8a5a33" stroke-width="1"/>` + rect(b.maxX - 17, b.maxY - 18, 8, 6, '#d8383b') });
      if (plan) {
        // Schirme mit Liege und Strandkörbe an denselben Stellen wie im Modell (wahrzeichen3.py strandbad; Modell-y nach Norden)
        const cols = ['#d8383b', '#f1c40f', '#2e86c1', '#27ae60', '#d8383b', '#f1c40f', '#2e86c1'];
        ([[-18, 10], [-6, 14], [8, 8], [20, 14], [32, 6], [-12, -4], [14, -6]] as Pt[]).forEach(([x, y], i) => {
          flat.push(rect(cx + x + 2.5, cy - y - 1.4, 1.4, 3.8, '#fbf8f0', ' stroke="#c9bfa8" stroke-width="0.3"'));
          tall.push({ y: cy - y, svg: umbrella(cx + x, cy - y, cols[i]) });
        });
        for (const [x, y, col] of [[-26, 2, '#2e86c1'], [-22, -8, '#d8383b'], [26, -12, '#27ae60']] as [number, number, string][]) {
          tall.push({ y: cy - y + 1, svg: rect(cx + x - 1.3, cy - y - 2.4, 2.6, 3.4, col) + rect(cx + x - 1.1, cy - y - 0.4, 2.2, 1.4, '#efe3c6') });
        }
      }
      break;
    }
  }
}

