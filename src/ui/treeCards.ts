/**
 * Realistische Bäume aus Laubkarten: Stamm und Äste als runde, glatte Körper, die Krone aus
 * vielen kleinen Karten mit gezeichneten Blättern (Alphatest). Die Normalen der Karten zeigen
 * von der Kronenmitte nach außen – so liegt Licht und Schatten weich über der ganzen Krone statt
 * auf einzelnen Dreiecken. Nadelbäume aus hängenden Zweig-Etagen.
 *
 * Die Blatt-, Nadel- und Rindenbilder werden einmal beim Laden auf eine Leinwand gezeichnet.
 * Je Art gibt es eine feine (nah) und eine grobe Fassung (fern), Höhen wie die alten Modelle:
 * Laubbäume ≈ 3,5, Nadelbäume ≈ 4,3 Einheiten (das Spiel skaliert mit dem Baumradius).
 */
import * as THREE from 'three';

/** Zellen im Bildatlas (je 256 × 256, nebeneinander) */
const CELL = { leaf: 0, small: 1, needle: 2, bark: 3, reed: 4, flower: 5, grass: 6, hedge: 7, wheat: 8 } as const;
const CELLS = 9;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Bildatlas ----------

function drawLeaves(g: CanvasRenderingContext2D, ox: number, count: number, len: [number, number], wid: number, seed: number) {
  const r = rng(seed);
  const S = 256;
  // dunkle zuerst, helle obenauf – gibt der Blattmasse Tiefe
  const leaves = Array.from({ length: count }, () => {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * S * 0.44;
    return { x: S / 2 + Math.cos(a) * d, y: S / 2 + Math.sin(a) * d, rot: r() * Math.PI * 2, l: len[0] + r() * (len[1] - len[0]), light: r() * 0.6 + (1 - d / (S * 0.44)) * 0.4 };
  }).sort((p, q) => p.light - q.light);
  for (const lf of leaves) {
    const h = 74 + r() * 30;
    const s = 20 + r() * 18;
    const l = 26 + lf.light * 26;
    g.save();
    g.translate(ox + lf.x, lf.y);
    g.rotate(lf.rot);
    g.fillStyle = `hsl(${h}, ${s}%, ${l}%)`;
    g.beginPath();
    g.moveTo(-lf.l / 2, 0);
    g.quadraticCurveTo(0, -wid * (lf.l / len[1]), lf.l / 2, 0);
    g.quadraticCurveTo(0, wid * (lf.l / len[1]), -lf.l / 2, 0);
    g.fill();
    // Mittelrippe und eine helle Kante oben
    g.strokeStyle = `hsla(${h}, ${s}%, ${l - 9}%, 0.7)`;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(-lf.l / 2, 0);
    g.lineTo(lf.l / 2, 0);
    g.stroke();
    g.strokeStyle = `hsla(${h - 10}, ${s + 10}%, ${l + 16}%, 0.45)`;
    g.beginPath();
    g.moveTo(-lf.l / 2.4, -wid * 0.35);
    g.quadraticCurveTo(0, -wid * 0.75, lf.l / 2.4, -wid * 0.3);
    g.stroke();
    g.restore();
  }
}

/** Dichte, randlose Blattfläche (Heckenkörper): dunkler Grund, darüber viele kleine Blätter. */
function drawLeafMat(g: CanvasRenderingContext2D, ox: number) {
  const r = rng(23);
  const S = 256;
  g.save();
  g.beginPath();
  g.rect(ox, 0, S, S);
  g.clip();
  g.fillStyle = 'hsl(88, 30%, 17%)';
  g.fillRect(ox, 0, S, S);
  for (let i = 0; i < 900; i++) {
    const light = i / 900;
    const h = 76 + r() * 26;
    const s = 22 + r() * 18;
    const l = 18 + light * 26 + r() * 6;
    const L = 9 + r() * 8;
    const w = 3.5 + r() * 1.5;
    g.save();
    g.translate(ox + r() * S, r() * S);
    g.rotate(r() * Math.PI * 2);
    g.fillStyle = `hsl(${h}, ${s}%, ${l}%)`;
    g.beginPath();
    g.moveTo(-L / 2, 0);
    g.quadraticCurveTo(0, -w, L / 2, 0);
    g.quadraticCurveTo(0, w, -L / 2, 0);
    g.fill();
    g.restore();
  }
  g.restore();
}

function drawNeedles(g: CanvasRenderingContext2D, ox: number) {
  const r = rng(77);
  const S = 256;
  // Zweig von links (Stamm) nach rechts (Spitze), mit Seitenzweigen; Nadeln quer dazu
  const twig = (x0: number, y0: number, x1: number, y1: number, nl: number, light: number) => {
    const n = Math.hypot(x1 - x0, y1 - y0);
    const dx = (x1 - x0) / n;
    const dy = (y1 - y0) / n;
    for (let t = 0; t < n; t += 1.6) {
      const k = 1 - (t / n) * 0.6;
      for (const side of [-1, 1]) {
        const px = ox + x0 + dx * t;
        const py = y0 + dy * t;
        const a = Math.atan2(dy, dx) + side * (0.9 + r() * 0.4);
        const L = nl * k * (0.75 + r() * 0.5);
        g.strokeStyle = `hsl(${128 + r() * 22}, ${28 + r() * 18}%, ${14 + light * 20 + r() * 10}%)`;
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * L, py + Math.sin(a) * L);
        g.stroke();
      }
    }
    g.strokeStyle = '#3b2c1e';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(ox + x0, y0);
    g.lineTo(ox + x1, y1);
    g.stroke();
  };
  for (let layer = 0; layer < 3; layer++) {
    const light = layer / 2;
    const y = S / 2 + (r() - 0.5) * 30;
    twig(6, y, S - 10, y + (r() - 0.5) * 20, 22 - layer * 3, light);
    for (let i = 0; i < 7; i++) {
      const x = 30 + i * 30 + r() * 10;
      const side = i % 2 ? -1 : 1;
      twig(x, y, x + 50 + r() * 30, y + side * (40 + r() * 40), 14, light);
    }
  }
}

function drawBark(g: CanvasRenderingContext2D, ox: number) {
  const r = rng(13);
  const S = 256;
  g.fillStyle = '#b3a493';
  g.fillRect(ox, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const x = ox + r() * S;
    const y = r() * S;
    const l = 14 + r() * 40;
    g.strokeStyle = r() < 0.5 ? `rgba(40,28,18,${0.3 + r() * 0.4})` : `rgba(160,140,115,${0.15 + r() * 0.25})`;
    g.lineWidth = 1 + r() * 2.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 4, y + l);
    g.stroke();
  }
}

/**
 * Schilf: schmale, leicht gebogene Halme vom unteren Rand nach oben, dazwischen einige
 * Rohrkolben. Unten dunkel und dicht, oben hell und ausgefranst.
 */
function drawReeds(g: CanvasRenderingContext2D, ox: number) {
  const r = rng(91);
  const S = 256;
  const blade = (x0: number, len: number, bend: number, w: number, color: string) => {
    const tx = x0 + bend;
    const ty = S - len;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(ox + x0 - w, S);
    g.quadraticCurveTo(ox + x0 - w * 0.6 + bend * 0.2, S - len * 0.55, ox + tx, ty);
    g.quadraticCurveTo(ox + x0 + w * 0.6 + bend * 0.2, S - len * 0.55, ox + x0 + w, S);
    g.closePath();
    g.fill();
  };
  // hinten dunkle, vorn helle Halme
  for (let i = 0; i < 120; i++) {
    const light = i / 120;
    const x = 16 + r() * (S - 32);
    const len = 110 + r() * 140;
    const h = 62 + r() * 26;
    const sat = 22 + r() * 20;
    const l = 20 + light * 24 + r() * 8;
    blade(x, len, (r() - 0.5) * 70, 1.6 + r() * 2.2, `hsl(${h}, ${sat}%, ${l}%)`);
  }
  // Rohrkolben auf geraden Stängeln
  for (let i = 0; i < 9; i++) {
    const x = 30 + r() * (S - 60);
    const top = 14 + r() * 50;
    g.strokeStyle = 'hsl(70, 25%, 30%)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(ox + x, S);
    g.lineTo(ox + x, top);
    g.stroke();
    g.fillStyle = `hsl(${22 + r() * 8}, ${40 + r() * 10}%, ${20 + r() * 8}%)`;
    g.beginPath();
    g.ellipse(ox + x, top + 20, 4.2, 15, 0, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * Blumenbeet: unten dichtes, dunkles Laub, darüber kleine Blüten in wenigen, kräftigen Farben
 * (rot, gelb, weiß, violett, rosa) – Gruppen gleicher Farbe wie in einem gepflanzten Beet.
 */
function drawFlowers(g: CanvasRenderingContext2D, ox: number) {
  const r = rng(131);
  const S = 256;
  // Laub: kurze, breite Blätter vom unteren Rand
  for (let i = 0; i < 160; i++) {
    const x = 8 + r() * (S - 16);
    const len = 50 + r() * 90;
    const w = 3 + r() * 4;
    const bend = (r() - 0.5) * 50;
    g.fillStyle = `hsl(${85 + r() * 30}, ${30 + r() * 20}%, ${18 + r() * 18}%)`;
    g.beginPath();
    g.moveTo(ox + x - w, S);
    g.quadraticCurveTo(ox + x - w + bend * 0.3, S - len * 0.6, ox + x + bend, S - len);
    g.quadraticCurveTo(ox + x + w + bend * 0.3, S - len * 0.6, ox + x + w, S);
    g.closePath();
    g.fill();
  }
  // Blüten in Farbgruppen
  const colors = [
    [355, 75, 52],
    [48, 90, 58],
    [0, 0, 94],
    [275, 45, 55],
    [330, 65, 70],
    [25, 85, 55],
  ];
  for (let grp = 0; grp < 7; grp++) {
    const [h, sat, l] = colors[Math.floor(r() * colors.length)];
    const gx = 20 + r() * (S - 40);
    const gy = S - 90 - r() * 120;
    for (let i = 0; i < 26; i++) {
      const x = gx + (r() - 0.5) * 70;
      const y = gy + (r() - 0.5) * 60;
      const rad = 3.5 + r() * 4;
      // Stängel
      g.strokeStyle = 'hsl(95, 35%, 26%)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(ox + x, y);
      g.lineTo(ox + x + (r() - 0.5) * 6, S);
      g.stroke();
      // fünf Blütenblätter und eine Mitte
      g.fillStyle = `hsl(${h + (r() - 0.5) * 10}, ${sat}%, ${l + (r() - 0.5) * 12}%)`;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + r();
        g.beginPath();
        g.ellipse(ox + x + Math.cos(a) * rad * 0.6, y + Math.sin(a) * rad * 0.6, rad * 0.6, rad * 0.38, a, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = h === 48 ? 'hsl(30, 70%, 35%)' : 'hsl(50, 85%, 55%)';
      g.beginPath();
      g.arc(ox + x, y, rad * 0.3, 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Grasbüschel: kurze, dichte Halme, einzelne Wiesenblumen (weiß, gelb) dazwischen. */
function drawGrass(g: CanvasRenderingContext2D, ox: number) {
  const r = rng(151);
  const S = 256;
  for (let i = 0; i < 220; i++) {
    const light = i / 220;
    const x = 10 + r() * (S - 20);
    const len = 70 + r() * 170;
    const w = 1.3 + r() * 2;
    const bend = (r() - 0.5) * 90;
    g.fillStyle = `hsl(${70 + r() * 28}, ${28 + r() * 22}%, ${18 + light * 26 + r() * 8}%)`;
    g.beginPath();
    g.moveTo(ox + x - w, S);
    g.quadraticCurveTo(ox + x - w * 0.5 + bend * 0.25, S - len * 0.55, ox + x + bend, S - len);
    g.quadraticCurveTo(ox + x + w * 0.5 + bend * 0.25, S - len * 0.55, ox + x + w, S);
    g.closePath();
    g.fill();
  }
  // ein paar Wiesenblumen
  for (let i = 0; i < 10; i++) {
    const x = 20 + r() * (S - 40);
    const y = S - 80 - r() * 120;
    g.fillStyle = r() < 0.5 ? 'hsl(0, 0%, 95%)' : 'hsl(50, 85%, 60%)';
    g.beginPath();
    g.arc(ox + x, y, 3 + r() * 2.5, 0, Math.PI * 2);
    g.fill();
  }
}

/** Getreide: dichte, goldene Halme mit Ähren oben, unten etwas grüner. */
function drawWheat(g: CanvasRenderingContext2D, ox: number) {
  const r = rng(181);
  const S = 256;
  for (let i = 0; i < 150; i++) {
    const light = i / 150;
    const x = 8 + r() * (S - 16);
    const len = 150 + r() * 90;
    const bend = (r() - 0.5) * 26;
    const tx = ox + x + bend;
    const ty = S - len;
    const h = 40 + r() * 8;
    // Halm
    g.strokeStyle = `hsl(${h + 12}, ${26 + r() * 14}%, ${32 + light * 22}%)`;
    g.lineWidth = 1.4 + r() * 0.8;
    g.beginPath();
    g.moveTo(ox + x, S);
    g.quadraticCurveTo(ox + x + bend * 0.2, S - len * 0.5, tx, ty);
    g.stroke();
    // Ähre: schmale Körnerreihe nach oben
    g.fillStyle = `hsl(${h}, ${34 + r() * 18}%, ${46 + light * 20}%)`;
    for (let k = 0; k < 7; k++) {
      g.beginPath();
      g.ellipse(tx + (k % 2 ? 1.6 : -1.6), ty - k * 4 - 2, 2.1, 3.2, k % 2 ? 0.35 : -0.35, 0, Math.PI * 2);
      g.fill();
    }
    // Grannen
    g.strokeStyle = `hsla(${h}, 50%, ${60 + light * 15}%, 0.7)`;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(tx, ty - 28);
    g.lineTo(tx + (r() - 0.5) * 6, ty - 40);
    g.stroke();
  }
}

let atlas: THREE.Texture | null = null;

/** Der gemeinsame Bildatlas (einmal gezeichnet). */
export function treeAtlas(maxAniso = 4): THREE.Texture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = 256 * CELLS;
  c.height = 256;
  const g = c.getContext('2d')!;
  drawLeaves(g, 256 * CELL.leaf, 230, [16, 30], 8, 1);
  drawLeaves(g, 256 * CELL.small, 360, [10, 18], 5, 2);
  drawNeedles(g, 256 * CELL.needle);
  drawBark(g, 256 * CELL.bark);
  drawReeds(g, 256 * CELL.reed);
  drawFlowers(g, 256 * CELL.flower);
  drawGrass(g, 256 * CELL.grass);
  drawLeafMat(g, 256 * CELL.hedge);
  drawWheat(g, 256 * CELL.wheat);
  // Durchsichtige Bildpunkte bekommen die Durchschnittsfarbe ihrer Zelle – sonst entsteht beim
  // Verkleinern (Mipmaps) ein dunkler Saum um jedes Blatt
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let cell = 0; cell < CELLS; cell++) {
    let r = 0, gg = 0, b = 0, n = 0;
    for (let y = 0; y < 256; y++) {
      for (let x = cell * 256; x < cell * 256 + 256; x++) {
        const o = (y * c.width + x) * 4;
        if (d[o + 3] > 200) {
          r += d[o];
          gg += d[o + 1];
          b += d[o + 2];
          n++;
        }
      }
    }
    if (!n) continue;
    for (let y = 0; y < 256; y++) {
      for (let x = cell * 256; x < cell * 256 + 256; x++) {
        const o = (y * c.width + x) * 4;
        if (d[o + 3] < 128) {
          d[o] = r / n;
          d[o + 1] = gg / n;
          d[o + 2] = b / n;
        }
      }
    }
  }
  const t = new THREE.DataTexture(d, c.width, c.height, THREE.RGBAFormat);
  t.needsUpdate = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  atlas = t;
  return t;
}

// ---------- Geometrie ----------

class Geo {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  vert(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: THREE.Color) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const cellU = (cell: number, u: number) => (cell + 0.02 + u * 0.96) / CELLS;
const cellV = (v: number) => 0.02 + v * 0.96;

/** Runder, sich verjüngender Ast/Stamm von a nach b (Rinde aus dem Atlas, glatte Normalen). */
function limb(G: Geo, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides: number, col: THREE.Color) {
  const d = b.clone().sub(a);
  const len = d.length();
  d.normalize();
  const ref = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const s = new THREE.Vector3().crossVectors(d, ref).normalize();
  const t = new THREE.Vector3().crossVectors(s, d).normalize();
  const base = G.pos.length / 3;
  const dark = col.clone().multiplyScalar(0.7);
  for (let ring = 0; ring < 2; ring++) {
    const c = ring ? b : a;
    const r = ring ? r1 : r0;
    for (let i = 0; i <= sides; i++) {
      const ang = (i / sides) * Math.PI * 2;
      const n = s.clone().multiplyScalar(Math.cos(ang)).add(t.clone().multiplyScalar(Math.sin(ang)));
      G.vert(c.clone().add(n.clone().multiplyScalar(r)), n, cellU(CELL.bark, i / sides), cellV(ring ? Math.min(1, len / 1.5) : 0), ring ? col : dark);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < sides; i++) G.idx.push(base + i, base + i + 1, base + row + i + 1, base + i, base + row + i + 1, base + row + i);
}

interface CardOpts {
  cell: number;
  center: THREE.Vector3;
  size: number;
  /** Normale der Karte (wohin sie schaut); zufällig, wenn nicht gesetzt */
  facing?: THREE.Vector3;
  /** Richtung der Kartenlänge (für Zweige) */
  along?: THREE.Vector3;
  aspect?: number;
  /** Mitte der Krone – die Ecken-Normalen zeigen von hier weg */
  crown: THREE.Vector3;
  color: THREE.Color;
}

function card(G: Geo, o: CardOpts, r: () => number) {
  let u: THREE.Vector3;
  let v: THREE.Vector3;
  if (o.along) {
    u = o.along.clone().normalize();
    const side = new THREE.Vector3().crossVectors(u, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    v = side.normalize().applyAxisAngle(u, (r() - 0.5) * 0.6);
  } else {
    const f = (o.facing ?? new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5)).clone().normalize();
    const ref = Math.abs(f.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    u = new THREE.Vector3().crossVectors(f, ref).normalize();
    v = new THREE.Vector3().crossVectors(f, u).normalize();
    const a = r() * Math.PI * 2;
    const cu = u.clone().multiplyScalar(Math.cos(a)).add(v.clone().multiplyScalar(Math.sin(a)));
    v = new THREE.Vector3().crossVectors(f, cu).normalize();
    u = cu;
  }
  const w = o.size * (o.aspect ?? 1);
  const h = o.size;
  const base = G.pos.length / 3;
  const corners: [number, number][] = o.along ? [[0, -0.5], [1, -0.5], [1, 0.5], [0, 0.5]] : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  const uvs: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  corners.forEach(([cu, cv], i) => {
    const p = o.center.clone().add(u.clone().multiplyScalar(cu * w)).add(v.clone().multiplyScalar(cv * h));
    // weiche Kronen-Normale: von der Kronenmitte nach außen, etwas nach oben gezogen
    const n = p.clone().sub(o.crown).normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize();
    G.vert(p, n, cellU(o.cell, uvs[i][0]), cellV(uvs[i][1]), o.color);
  });
  G.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

interface Species {
  kind: 'broad' | 'conifer' | 'pine' | 'bush';
  height: number;
  /** Krone: Mitte (Höhe), Halbachsen */
  crownY: number;
  crownR: [number, number];
  leaf: number;
  tint: string;
  bark: string;
  trunkR: number;
  /** Teilkronen (Laubbäume) */
  clusters: number;
  lean?: number;
}

const SPECIES: Record<string, Species> = {
  eiche: { kind: 'broad', height: 3.6, crownY: 2.45, crownR: [1.35, 1.0], leaf: CELL.leaf, tint: '#e6f0c8', bark: '#8a7360', trunkR: 0.16, clusters: 7 },
  linde: { kind: 'broad', height: 3.8, crownY: 2.5, crownR: [1.05, 1.25], leaf: CELL.leaf, tint: '#f2f7c8', bark: '#7d6a5a', trunkR: 0.14, clusters: 6 },
  ahorn: { kind: 'broad', height: 3.5, crownY: 2.35, crownR: [1.25, 1.05], leaf: CELL.leaf, tint: '#f4ecc0', bark: '#857565', trunkR: 0.14, clusters: 6 },
  obstbaum: { kind: 'broad', height: 2.7, crownY: 1.8, crownR: [1.1, 0.8], leaf: CELL.small, tint: '#eef6cc', bark: '#7a6450', trunkR: 0.12, clusters: 5 },
  birke: { kind: 'broad', height: 3.9, crownY: 2.7, crownR: [0.75, 1.15], leaf: CELL.small, tint: '#fbffc8', bark: '#e9e4da', trunkR: 0.09, clusters: 5 },
  fichte: { kind: 'conifer', height: 4.4, crownY: 0, crownR: [1.05, 0], leaf: CELL.needle, tint: '#c2d2c4', bark: '#6a5040', trunkR: 0.11, clusters: 0 },
  tanne: { kind: 'conifer', height: 4.2, crownY: 0, crownR: [1.2, 0], leaf: CELL.needle, tint: '#bccdbf', bark: '#6f5747', trunkR: 0.12, clusters: 0 },
  kiefer: { kind: 'pine', height: 4.3, crownY: 3.5, crownR: [1.0, 0.6], leaf: CELL.needle, tint: '#e6efd4', bark: '#9a6a48', trunkR: 0.11, clusters: 5 },
  windkiefer: { kind: 'pine', height: 3.6, crownY: 2.9, crownR: [1.2, 0.5], leaf: CELL.needle, tint: '#e0ead0', bark: '#946646', trunkR: 0.12, clusters: 4, lean: 0.35 },
  busch: { kind: 'bush', height: 1.2, crownY: 0.55, crownR: [1.0, 0.65], leaf: CELL.leaf, tint: '#e2ecc0', bark: '#6b5240', trunkR: 0, clusters: 3 },
  busch2: { kind: 'bush', height: 1.0, crownY: 0.5, crownR: [0.9, 0.55], leaf: CELL.small, tint: '#eef3c4', bark: '#6b5240', trunkR: 0, clusters: 3 },
};

export const CARD_KINDS = [...Object.keys(SPECIES), 'schilf', 'hecke', 'rebe', 'blumen', 'gras', 'korn'];

/**
 * Heckenstück: eine geschnittene Blattwand, 2 lang (x), 0,9 hoch, 0,7 breit. Die Karten liegen auf
 * der Oberfläche, ihre Normalen zeigen von der Mittelachse weg – Seiten und Krone werden wie
 * ein Körper beleuchtet. Nebeneinander gesetzt ergeben die Stücke eine durchgehende Hecke.
 */
/**
 * Heckenstück (2,2 lang). vine = Rebzeile im Weinberg: schmaler, heller, lockerer, der feste Kern
 * nur oben (unten sieht man Stämmchen und Erde), dazu ein Holzpfahl am Ende.
 */
function buildHedge(fine: boolean, vine = false): THREE.BufferGeometry {
  const G = new Geo();
  const r = rng((fine ? 611 : 612) + (vine ? 10 : 0));
  const L = 2.2;
  const H = vine ? 1.0 : 0.9;
  const W = vine ? 0.5 : 0.7;
  const tint = new THREE.Color(vine ? '#eef3b2' : '#d6e4b4');
  // Fester Heckenkörper (etwas eingerückt), damit die Hecke nicht nur aus losen Karten besteht:
  // Längsseiten, Deckel und Stirnseiten aus der dichten Blattfläche, unten dunkler
  const cw = W * (vine ? 0.3 : 0.38);
  const ch = H * (vine ? 0.82 : 0.9);
  const cl = L * 0.5;
  /** Unterkante des festen Kerns (Rebe: Laubwand beginnt erst auf Kniehöhe) */
  const c0 = vine ? H * 0.38 : 0;
  const face = (o: THREE.Vector3, du: THREE.Vector3, dv: THREE.Vector3, n: THREE.Vector3, top: boolean) => {
    const base = G.pos.length / 3;
    const uv: [number, number][] = [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ];
    for (const [u, v] of uv) {
      const p = o.clone().add(du.clone().multiplyScalar(u)).add(dv.clone().multiplyScalar(1 - v));
      const shade = top ? 1.0 : 0.55 + 0.45 * ((p.y - c0) / (ch - c0));
      G.vert(p, n, cellU(CELL.hedge, u), cellV(v), tint.clone().multiplyScalar(shade));
    }
    G.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  face(V(-cl, c0, cw), V(2 * cl, 0, 0), V(0, ch - c0, 0), V(0, 0, 1), false);
  face(V(cl, c0, -cw), V(-2 * cl, 0, 0), V(0, ch - c0, 0), V(0, 0, -1), false);
  face(V(-cl, ch, cw), V(2 * cl, 0, 0), V(0, 0, -2 * cw), V(0, 1, 0), true);
  face(V(cl, c0, cw), V(0, 0, -2 * cw), V(0, ch - c0, 0), V(1, 0, 0), false);
  face(V(-cl, c0, -cw), V(0, 0, 2 * cw), V(0, ch - c0, 0), V(-1, 0, 0), false);
  if (vine) {
    // Holzpfahl am Zeilenstück und zwei Stämmchen (Rinde aus dem Atlas, dunkel)
    const wood = new THREE.Color('#7a6a55');
    const post = (x: number, w: number, h: number) => {
      for (const [n, o, du] of [
        [V(0, 0, 1), V(x - w, 0, w), V(2 * w, 0, 0)],
        [V(0, 0, -1), V(x + w, 0, -w), V(-2 * w, 0, 0)],
        [V(1, 0, 0), V(x + w, 0, w), V(0, 0, -2 * w)],
        [V(-1, 0, 0), V(x - w, 0, -w), V(0, 0, 2 * w)],
      ] as const) {
        const base = G.pos.length / 3;
        for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 0]] as const) {
          const q = o.clone().add(du.clone().multiplyScalar(u)).add(V(0, h * (1 - v), 0));
          G.vert(q, n, cellU(CELL.bark, u * 0.2), cellV(v), wood.clone().multiplyScalar(0.7 + 0.3 * (1 - v)));
        }
        G.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };
    post(-L * 0.48, 0.05, H * 1.12);
    if (fine) {
      post(-L * 0.18, 0.035, c0 + 0.05);
      post(L * 0.22, 0.035, c0 + 0.05);
    }
  }
  const n = (fine ? 40 : 20) * (vine ? 0.6 : 1);
  for (let i = 0; i < n; i++) {
    // Seite wählen: links, rechts (je 35 %) oder oben (30 %)
    const t = r();
    const x = (r() - 0.5) * L;
    let p: THREE.Vector3;
    if (t < 0.7) {
      const side = t < 0.35 ? -1 : 1;
      p = new THREE.Vector3(x, (vine ? c0 : 0.12) + r() * (H - 0.2 - (vine ? c0 : 0)), side * W * 0.5);
    } else {
      p = new THREE.Vector3(x, H, (r() - 0.5) * W * 0.9);
    }
    const crown = new THREE.Vector3(x, Math.min(p.y, H * 0.55), 0);
    const facing = p.clone().sub(crown).normalize().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(0.8));
    const up = THREE.MathUtils.clamp(p.y / H, 0, 1);
    card(G, { cell: CELL.small, center: p, size: fine ? 0.62 : 0.9, facing, crown, color: tint.clone().multiplyScalar((0.6 + 0.45 * up) * (0.92 + r() * 0.16)) }, r);
  }
  return G.build();
}

/**
 * Schilfbüschel: mehrere senkrechte, über Kreuz gestellte Karten um die Mitte, etwa 1,2 hoch.
 * Normalen zeigen überwiegend nach oben – so wird der Büschel gleichmäßig hell wie Gras.
 */
function buildReed(fine: boolean): THREE.BufferGeometry {
  const G = new Geo();
  const r = rng(fine ? 501 : 502);
  const cards = fine ? 4 : 2;
  const tint = new THREE.Color('#eef2cc');
  for (let k = 0; k < cards; k++) {
    const a = (k / cards) * Math.PI + (r() - 0.5) * 0.5;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const off = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).multiplyScalar(0.35);
    const w = 1.0 + r() * 0.35;
    const h = 1.05 + r() * 0.3;
    // leicht nach außen geneigt, wie ein Büschel auseinanderfällt
    const lean = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).multiplyScalar(0.25);
    const base = G.pos.length / 3;
    const corners: [number, number, number, number][] = [
      [-0.5, 0, 0, 1],
      [0.5, 0, 1, 1],
      [0.5, 1, 1, 0],
      [-0.5, 1, 0, 0],
    ];
    for (const [cu, cv, u, v] of corners) {
      const p = off.clone().add(dir.clone().multiplyScalar(cu * w)).add(lean.clone().multiplyScalar(cv));
      p.y = cv * h - 0.05;
      const n = new THREE.Vector3(dir.z * 0.3, 1, -dir.x * 0.3).normalize();
      G.vert(p, n, cellU(CELL.reed, u), cellV(v), tint.clone().multiplyScalar(0.62 + 0.42 * cv));
    }
    G.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return G.build();
}

/**
 * Niedriger Büschel (Gras, Blumen): über Kreuz gestellte Karten wie beim Schilf, aber breiter als
 * hoch. Höhe `h`, Breite `w` (Modell-Einheiten), Normalen nach oben – wird hell wie die Wiese.
 */
function buildTuft(cell: number, fine: boolean, h: number, w: number, tintHex: string, seed: number): THREE.BufferGeometry {
  const G = new Geo();
  const r = rng(seed);
  const cards = fine ? 3 : 2;
  const tint = new THREE.Color(tintHex);
  for (let k = 0; k < cards; k++) {
    const a = (k / cards) * Math.PI + (r() - 0.5) * 0.5;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const off = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).multiplyScalar(w * 0.25);
    const cw = w * (0.85 + r() * 0.3);
    const ch = h * (0.85 + r() * 0.3);
    const lean = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).multiplyScalar(h * 0.3);
    const base = G.pos.length / 3;
    const corners: [number, number, number, number][] = [
      [-0.5, 0, 0, 1],
      [0.5, 0, 1, 1],
      [0.5, 1, 1, 0],
      [-0.5, 1, 0, 0],
    ];
    for (const [cu, cv, u, v] of corners) {
      const p = off.clone().add(dir.clone().multiplyScalar(cu * cw)).add(lean.clone().multiplyScalar(cv));
      p.y = cv * ch - 0.04;
      const n = new THREE.Vector3(dir.z * 0.25, 1, -dir.x * 0.25).normalize();
      G.vert(p, n, cellU(cell, u), cellV(v), tint.clone().multiplyScalar(0.7 + 0.35 * cv));
    }
    G.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return G.build();
}

/**
 * Feine und grobe Fassung entstehen aus derselben Zufallsfolge: die grobe behält nur jede
 * zweite bzw. vierte Laubkarte (dafür größer) an genau derselben Stelle. So sieht der Baum beim
 * Wechsel nah/fern gleich aus, statt sich komplett zu verändern.
 */
function buildTree(name: string, sp: Species, fine: boolean): THREE.BufferGeometry {
  const G = new Geo();
  // nicht übernommene Karten landen hier (sie verbrauchen trotzdem ihre Zufallszahlen)
  const skip = new Geo();
  const r = rng([...name].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) + 1);
  const bark = new THREE.Color(sp.bark);
  const tint = new THREE.Color(sp.tint);
  const sides = fine ? 7 : 4;
  const shade = (p: THREE.Vector3, crown: THREE.Vector3, ry: number) => {
    // unten und innen dunkler (Eigenschatten der Krone), oben hell
    const up = THREE.MathUtils.clamp((p.y - (crown.y - ry)) / (2 * ry), 0, 1);
    return tint.clone().multiplyScalar(0.62 + 0.45 * up);
  };

  if (sp.kind === 'conifer') {
    limb(G, new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, sp.height, 0), sp.trunkR, 0.02, sides, bark);
    const tiers = 11;
    const crown = new THREE.Vector3(0, sp.height * 0.45, 0);
    for (let k = 0; k < tiers; k++) {
      const t = k / tiers;
      const y = 0.55 + t * (sp.height - 0.75);
      const R = sp.crownR[0] * (1 - t) ** 0.95 + 0.12;
      const n = 7;
      for (let i = 0; i < n; i++) {
        const keep = fine || (i + k) % 2 === 0;
        const grow = fine ? 1 : 1.25;
        const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2 + r() * 0.4;
        const dir = new THREE.Vector3(Math.cos(a), -0.35 - r() * 0.2, Math.sin(a));
        const len = R * (0.9 + r() * 0.25);
        const c = tint.clone().multiplyScalar(0.48 + 0.6 * t + r() * 0.12);
        card(keep ? G : skip, { cell: sp.leaf, center: new THREE.Vector3(0, y, 0), along: dir.clone().normalize().multiplyScalar(len), size: len * 0.85 * grow, aspect: len / (len * 0.85), crown, color: c }, r);
      }
    }
    // Spitze
    card(G, { cell: sp.leaf, center: new THREE.Vector3(0, sp.height - 0.5, 0), along: new THREE.Vector3(0, 0.7, 0), size: 0.35, aspect: 2, crown, color: tint.clone().multiplyScalar(1.05) }, r);
    return G.build();
  }

  const lean = sp.lean ?? 0;
  const crown = new THREE.Vector3(lean * 1.2, sp.crownY, 0);
  if (sp.kind !== 'bush') {
    // Stamm leicht gebogen, dazu Hauptäste zu den Teilkronen
    const mid = new THREE.Vector3(lean * 0.4 + (r() - 0.5) * 0.08, sp.crownY * 0.6, (r() - 0.5) * 0.08);
    const top = new THREE.Vector3(crown.x, sp.crownY + sp.crownR[1] * 0.3, 0);
    limb(G, new THREE.Vector3(0, -0.2, 0), mid, sp.trunkR, sp.trunkR * 0.8, sides, bark);
    limb(G, mid, top, sp.trunkR * 0.8, sp.trunkR * 0.35, sides, bark);
    if (sp.bark === '#e9e4da') {
      // Birke: dunkle Querstreifen als kleine Ringe
      for (let i = 0; i < (fine ? 5 : 0); i++) {
        const y = 0.3 + i * 0.4;
        limb(G, new THREE.Vector3(0, y, 0), new THREE.Vector3(0, y + 0.06, 0), sp.trunkR * 1.06, sp.trunkR * 1.05, sides, new THREE.Color('#3a3430'));
      }
    }
  }
  const ry = sp.crownR[1];
  // Teilkronen gleichmäßig um die Mitte, etwas zufällig
  const blobs: { c: THREE.Vector3; r: number }[] = [{ c: crown.clone(), r: Math.min(sp.crownR[0], ry) * 0.75 }];
  for (let i = 0; i < sp.clusters; i++) {
    const a = (i / sp.clusters) * Math.PI * 2 + r() * 0.6;
    const up = (r() - 0.35) * ry * 0.9;
    const d = sp.crownR[0] * (0.45 + r() * 0.25);
    blobs.push({ c: crown.clone().add(new THREE.Vector3(Math.cos(a) * d, up, Math.sin(a) * d)), r: sp.crownR[0] * (0.45 + r() * 0.2) });
  }
  if (sp.kind !== 'bush') {
    for (const b of blobs.slice(1)) {
      const from = new THREE.Vector3(crown.x * 0.7, sp.crownY - ry * 0.35 + r() * 0.3, 0);
      limb(G, from, b.c.clone().lerp(from, 0.35), sp.trunkR * 0.45, sp.trunkR * 0.15, fine ? 5 : 3, bark);
    }
  }
  const perBlob = sp.kind === 'pine' ? 12 : 14;
  const size = fine ? 0.95 : 1.75;
  for (const b of blobs) {
    for (let i = 0; i < perBlob; i++) {
      const keep = fine || i % 4 === 0;
      // Punkt eher außen in der Teilkrone (innen sieht man ohnehin nichts)
      const dir = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).normalize();
      const p = b.c.clone().add(dir.multiplyScalar(b.r * (0.45 + 0.55 * Math.sqrt(r()))));
      const facing = p.clone().sub(crown).normalize().add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.4));
      const s = size * (sp.kind === 'pine' ? 0.9 : 1) * (0.8 + r() * 0.4) * (b.r / (sp.crownR[0] * 0.55));
      card(keep ? G : skip, { cell: sp.leaf, center: p, size: s, facing, crown, color: shade(p, crown, ry).multiplyScalar(0.92 + r() * 0.16) }, r);
    }
  }
  return G.build();
}

/** Alle Kartenbäume: `<art>_hi` und `<art>_lo`. */
export function cardTrees(): Map<string, THREE.BufferGeometry> {
  const out = new Map<string, THREE.BufferGeometry>();
  for (const [name, sp] of Object.entries(SPECIES)) {
    out.set(`${name}_hi`, buildTree(name, sp, true));
    out.set(`${name}_lo`, buildTree(name, sp, false));
  }
  out.set('hecke_hi', buildHedge(true));
  out.set('hecke_lo', buildHedge(false));
  out.set('rebe_hi', buildHedge(true, true));
  out.set('rebe_lo', buildHedge(false, true));
  out.set('schilf_hi', buildReed(true));
  out.set('schilf_lo', buildReed(false));
  out.set('blumen_hi', buildTuft(CELL.flower, true, 0.55, 1.0, '#f4f4e8', 701));
  out.set('blumen_lo', buildTuft(CELL.flower, false, 0.55, 1.0, '#f4f4e8', 702));
  out.set('gras_hi', buildTuft(CELL.grass, true, 0.6, 0.9, '#eef2cc', 801));
  out.set('gras_lo', buildTuft(CELL.grass, false, 0.6, 0.9, '#eef2cc', 802));
  out.set('korn_hi', buildTuft(CELL.wheat, true, 0.75, 1.5, '#f2ead2', 901));
  out.set('korn_lo', buildTuft(CELL.wheat, false, 0.75, 1.5, '#f2ead2', 902));
  return out;
}

/** Wind für alle Laubkarten: Zeit in s und Windrichtung (x, z) mit Stärke (y), je Bild gesetzt. */
export const cardWind = { uTime: { value: 0 }, uWind: { value: new THREE.Vector3(1, 0.6, 0) } };

/**
 * Wiegen im Wind: je höher über dem Fuß, desto weiter (Krone, Schilfspitze), dazu Böen und ein
 * leichtes Flattern der Blätter. Richtung in Modellkoordinaten zurückgedreht (Instanzen sind gedreht).
 */
const SWAY = `#include <begin_vertex>
#ifdef USE_INSTANCING
{
  vec3 ip = instanceMatrix[3].xyz;
  float ph = ip.x * 0.071 + ip.z * 0.053;
  vec3 wl = transpose(mat3(instanceMatrix)) * vec3(uWind.x, 0.0, uWind.z);
  wl.y = 0.0;
  wl = length(wl) > 1e-4 ? normalize(wl) : vec3(1.0, 0.0, 0.0);
  float hgt = max(0.0, transformed.y - 0.4);
  float gust = 0.55 + 0.45 * sin(uTime * 0.6 + ph * 0.7) * sin(uTime * 0.23 + ph);
  // dezent: rund halb so stark wie zuvor (Nutzerwunsch 2026-12-14, Wind war zu deutlich zu sehen)
  float bend = (0.012 * hgt + 0.033 * min(hgt, 2.5)) * uWind.y * gust;
  float wave = sin(uTime * 1.3 + ph) * 0.7 + sin(uTime * 2.9 + ph * 1.7) * 0.3;
  transformed.xz += wl.xz * bend * (0.6 + 0.4 * wave);
  // Blätter flattern ein wenig (nur Kronenteile, nicht der Stamm am Boden)
  float flut = sin(uTime * 5.0 + position.x * 2.3 + position.z * 1.9 + ph) * 0.022 * min(hgt, 6.0) * uWind.y;
  transformed.xz += vec2(flut, -flut * 0.6) * step(1.0, hgt);
}
#endif`;

function addSway(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }) {
  shader.uniforms.uTime = cardWind.uTime;
  shader.uniforms.uWind = cardWind.uWind;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uWind;')
    .replace('#include <begin_vertex>', SWAY);
}

/**
 * Jahreszeit der Laubkarten: uAutumn 0 = Sommer, 1 = voller Herbst. Laubbäume färben sich je Baum
 * verschieden gelb, orange oder rot (manche bleiben länger grün), Hecken bräunlich, Gras strohig;
 * Nadelbäume, Rinde, Schilf und Blumen bleiben, wie sie sind.
 */
export const cardSeason = { uAutumn: { value: 0 }, uSpring: { value: 0 } };

const AUTUMN_VERT = `#include <begin_vertex>
#ifdef USE_INSTANCING
vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
#else
vSeed = 0.5;
#endif`;

const AUTUMN_FRAG = `#include <map_fragment>
if (uSpring > 0.001) {
  float cellS = floor(vMapUv.x * ${CELLS.toFixed(1)});
  float lumS = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  // frisches Hellgrün überall im Laub, Hecken und Gras
  if (cellS < 1.5 || abs(cellS - 6.0) < 0.5 || abs(cellS - 7.0) < 0.5)
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.82, 0.3) * lumS * 2.0, uSpring * 0.35);
  // Blüte: kleinblättrige Bäume und Büsche (Obstbäume) zur Hälfte weiß bis rosa, manche Büsche gelb
  if (abs(cellS - 1.0) < 0.5 && vSeed < 0.55) {
    vec3 bloom = fract(vSeed * 13.7) < 0.2 ? vec3(0.98, 0.86, 0.25) : mix(vec3(1.0, 0.98, 0.96), vec3(0.98, 0.72, 0.8), fract(vSeed * 5.3));
    diffuseColor.rgb = mix(diffuseColor.rgb, bloom * clamp(lumS * 2.4, 0.6, 1.05), uSpring * 0.8);
  }
}
if (uAutumn > 0.001) {
  float cell = floor(vMapUv.x * ${CELLS.toFixed(1)});
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  if (cell < 1.5) {
    // Laub: Farbe je Baum, Stärke je Baum (ein Teil bleibt noch grünlich)
    vec3 yellow = vec3(0.95, 0.72, 0.16);
    vec3 orange = vec3(0.92, 0.45, 0.1);
    vec3 red = vec3(0.72, 0.17, 0.09);
    vec3 tone = vSeed < 0.4 ? yellow : vSeed < 0.78 ? orange : red;
    float k = uAutumn * smoothstep(0.0, 0.25, fract(vSeed * 7.31) + 0.1);
    diffuseColor.rgb = mix(diffuseColor.rgb, tone * lum * 2.3, k * 0.9);
  } else if (abs(cell - 7.0) < 0.5) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.2) * lum * 2.1, uAutumn * 0.55);
  } else if (abs(cell - 6.0) < 0.5) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.66, 0.36) * lum * 1.9, uAutumn * 0.6);
  }
}`;

function addAutumn(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) {
  shader.uniforms.uAutumn = cardSeason.uAutumn;
  shader.uniforms.uSpring = cardSeason.uSpring;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSeed;').replace('#include <begin_vertex>', AUTUMN_VERT);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uAutumn;\nuniform float uSpring;\nvarying float vSeed;')
    .replace('#include <map_fragment>', AUTUMN_FRAG);
}

/** Material für alle Kartenbäume (Blätter mit Alphatest, beidseitig) und dazu der Schattenwurf. */
export function cardMaterials(maxAniso = 4): { material: THREE.MeshLambertMaterial; depth: THREE.MeshDepthMaterial } {
  const map = treeAtlas(maxAniso);
  const material = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  // Rückseiten nicht umdrehen: die Kronen-Normale gilt für beide Seiten einer Karte
  material.onBeforeCompile = (shader) => {
    addSway(shader);
    addAutumn(shader);
    // Der Baustein steht hier noch als #include im Shader – erst einsetzen, dann ersetzen
    // (sonst greift die Ersetzung ins Leere und Rückseiten werden dunkel wie von unten beleuchtet)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'),
    );
  };
  material.customProgramCacheKey = () => 'tree-cards';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
  // der Schatten wiegt mit
  depth.onBeforeCompile = (shader) => addSway(shader);
  depth.customProgramCacheKey = () => 'tree-cards-depth';
  return { material, depth };
}
