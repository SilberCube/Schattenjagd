/**
 * Spielfiguren der Modellstadt als kleine Holzfiguren – jede mit eigenem Hut und eigener
 * Kleidung, damit man sie auch ohne Farbe unterscheidet:
 *   Detektiv 1: Trenchcoat mit Gürtel, Fedora mit hellem Hutband
 *   Detektiv 2: zweireihiger Mantel mit Knöpfen, runde Melone
 *   Detektiv 3: Pelerine (Schulterumhang), Schiebermütze mit Schirm
 *   Detektiv 4: langer Gehrock, hoher Zylinder mit Band
 *   Detektiv 5: kurze Jacke mit Schal, schräge Baskenmütze
 *   Schatten:   bodenlanger Mantel, hochgeschlagener Kragen, dunkelroter Schal vor dem Gesicht,
 *               sehr breite, hängende Krempe tief ins Gesicht gezogen
 * Höhe wie die bisherigen Spielbauern (≈ 33–38 Einheiten), damit Plakette, Schilder und
 * Kamera passen. Vorne ist +z (dort steht die Kamera meist). Reine Gestalt – am Spiel ändert sich nichts.
 */
import * as THREE from 'three';

export interface FigurePart {
  geo: THREE.BufferGeometry;
  /** `body`: Spielerfarbe · `hat`: dunklerer Ton · `accent`: heller Ton (Hutband, Schal, Knöpfe) */
  part: 'body' | 'hat' | 'accent';
}

/** Segmente ringsum – fein genug, dass auch aus der Nähe keine Kanten zu sehen sind */
const ROUND = 72;

const lathe = (pts: [number, number][], segments = ROUND) =>
  new THREE.LatheGeometry(
    pts.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );

const at = <T extends THREE.BufferGeometry>(g: T, x: number, y: number, z: number): T => {
  g.translate(x, y, z);
  return g;
};

/** Kopf in Spielerfarbe (Holzkugel) */
const head = (y: number, r = 4.6) => at(new THREE.SphereGeometry(r, 48, 32), 0, y, 0);

/** Waagrechter Ring (Gürtel, Band, Schal) */
function ring(r: number, tube: number, y: number) {
  const t = new THREE.TorusGeometry(r, tube, 16, ROUND);
  t.rotateX(Math.PI / 2);
  t.translate(0, y, 0);
  return t;
}

// ---------- Mäntel ----------

function trenchcoat(): FigurePart[] {
  const coat = lathe([
    [0, 0], [10, 0], [10.4, 1.6], [9.6, 3], [7.6, 3.6], [8.1, 5], [7.3, 11], [6.1, 16.5],
    [6.6, 20.2], [6.2, 21.8], [3.4, 23.2], [2.5, 24], [0, 24],
  ]);
  return [
    { geo: coat, part: 'body' },
    { geo: ring(6.55, 0.55, 13.6), part: 'hat' },
  ];
}

function doubleBreasted(): FigurePart[] {
  // gerader, etwas breiterer Mantel bis übers Knie
  const coat = lathe([
    [0, 0], [10, 0], [10.4, 1.6], [9.6, 3], [7.6, 3.6], [7.9, 5], [7.6, 9], [7.1, 15],
    [7.2, 20.4], [6.6, 22], [3.4, 23.2], [2.5, 24], [0, 24],
  ]);
  const parts: FigurePart[] = [{ geo: coat, part: 'body' }];
  // zwei Knopfreihen vorne
  for (const x of [-2, 2]) {
    for (const y of [12, 15.5, 19]) {
      const r = 7.15;
      parts.push({ geo: at(new THREE.SphereGeometry(0.8, 16, 12), x, y, Math.sqrt(r * r - x * x)), part: 'accent' });
    }
  }
  return parts;
}

function caped(): FigurePart[] {
  const coat = lathe([
    [0, 0], [10, 0], [10.4, 1.6], [9.6, 3], [7.6, 3.6], [7.8, 5], [6.9, 11], [6, 15],
    [6.3, 21], [3.4, 23.2], [2.5, 24], [0, 24],
  ]);
  // Pelerine: weiter Umhang über den Schultern bis zur Hüfte
  const cape = lathe([[2.8, 24], [5.6, 23.2], [8.4, 20.5], [10.2, 16.4], [10.4, 14.6], [9.6, 14.4]]);
  return [
    { geo: coat, part: 'body' },
    { geo: cape, part: 'hat' },
  ];
}

function frockCoat(): FigurePart[] {
  // schlanker Gehrock, unten weit ausgestellt, heller Kragen
  const coat = lathe([
    [0, 0], [10, 0], [10.4, 1.6], [9.6, 3], [8.2, 3.6], [8.6, 5], [6.6, 11], [5.6, 16],
    [6.1, 20.6], [5.6, 22.2], [3.6, 23], [3.2, 24.4], [0, 24.4],
  ]);
  return [
    { geo: coat, part: 'body' },
    { geo: ring(5.75, 0.55, 21.3), part: 'accent' },
  ];
}

function jacketScarf(): FigurePart[] {
  // kurze Jacke, darunter schmale Hose (Stufe bei der Hüfte)
  const coat = lathe([
    [0, 0], [10, 0], [10.4, 1.6], [9.6, 3], [7.6, 3.6], [6.6, 5], [5.4, 10.6], [7, 11.4],
    [6.6, 16], [6.8, 20.4], [6.2, 22], [3.4, 23.2], [2.5, 24], [0, 24],
  ]);
  // dicker Schal um den Hals, ein Ende hängt vorne herab
  const end = at(new THREE.BoxGeometry(2.2, 8, 0.9), 1.8, 18.8, 7);
  return [
    { geo: coat, part: 'body' },
    { geo: ring(3.6, 1.3, 23.4), part: 'accent' },
    { geo: end, part: 'accent' },
  ];
}

// ---------- Hüte ----------

function fedora(y: number): FigurePart[] {
  const brim = at(new THREE.CylinderGeometry(7.4, 7.4, 0.9, ROUND), 0, y, 0);
  const crown = lathe([[0, 0], [4.5, 0], [4.36, 3.5], [3.8, 4.4], [1.6, 3.9], [0, 4.05]], ROUND);
  crown.translate(0, y + 0.4, 0);
  const band = at(new THREE.CylinderGeometry(4.62, 4.62, 1.3, ROUND, 1, true), 0, y + 1.2, 0);
  return [
    { geo: brim, part: 'hat' },
    { geo: crown, part: 'hat' },
    { geo: band, part: 'accent' },
  ];
}

function bowler(y: number): FigurePart[] {
  // runde Kuppel, schmale nach oben gerollte Krempe
  const crown = lathe([[0, 0], [4.8, 0], [4.9, 1.6], [4.5, 3.6], [3.2, 5.1], [0, 5.6]], ROUND);
  crown.translate(0, y, 0);
  const brim = at(new THREE.CylinderGeometry(6, 6, 0.6, ROUND), 0, y, 0);
  return [
    { geo: crown, part: 'hat' },
    { geo: brim, part: 'hat' },
    { geo: ring(6, 0.5, y + 0.35), part: 'hat' },
  ];
}

function flatCap(y: number): FigurePart[] {
  // flache, nach vorn gezogene Mütze mit Schirm
  const cap = new THREE.SphereGeometry(5.3, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.scale(1, 0.55, 1.12);
  cap.translate(0, y - 0.6, 0.5);
  const peak = new THREE.CylinderGeometry(4.6, 4.6, 0.5, ROUND, 1, false, -Math.PI / 2, Math.PI);
  peak.scale(1, 1, 0.75);
  peak.translate(0, y - 0.4, 3.4);
  const button = at(new THREE.SphereGeometry(0.8, 16, 12), 0, y + 2.3, 0.6);
  return [
    { geo: cap, part: 'hat' },
    { geo: peak, part: 'hat' },
    { geo: button, part: 'accent' },
  ];
}

function topHat(y: number): FigurePart[] {
  const brim = lathe([[4.2, 0.7], [6.6, 0.9], [6.9, 1.4], [6.9, 0.8], [6.4, 0], [4.2, 0]], ROUND);
  brim.translate(0, y, 0);
  const crown = at(new THREE.CylinderGeometry(4.5, 4.1, 7.4, ROUND), 0, y + 4.3, 0);
  const band = at(new THREE.CylinderGeometry(4.2, 4.17, 1.4, ROUND, 1, true), 0, y + 1.5, 0);
  return [
    { geo: brim, part: 'hat' },
    { geo: crown, part: 'hat' },
    { geo: band, part: 'accent' },
  ];
}

function beret(y: number): FigurePart[] {
  const cap = new THREE.SphereGeometry(5.9, 48, 24);
  cap.scale(1, 0.34, 1);
  cap.rotateZ(0.28);
  cap.translate(0.9, y + 0.2, 0);
  const stem = at(new THREE.CylinderGeometry(0.35, 0.5, 1.4, 16), 0.4, y + 2.1, 0);
  return [
    { geo: cap, part: 'hat' },
    { geo: stem, part: 'hat' },
  ];
}

// ---------- Figuren ----------

function detectives(): FigurePart[][] {
  const H = 27.4;
  return [
    [...trenchcoat(), { geo: head(H), part: 'body' }, ...fedora(30.3)],
    [...doubleBreasted(), { geo: head(H), part: 'body' }, ...bowler(29.6)],
    [...caped(), { geo: head(H), part: 'body' }, ...flatCap(31)],
    [...frockCoat(), { geo: head(H + 0.3, 4.4), part: 'body' }, ...topHat(30.6)],
    [...jacketScarf(), { geo: head(H), part: 'body' }, ...beret(31.2)],
  ];
}

function schatten(): FigurePart[] {
  // Langer Mantel bis zum Boden, schmale Schultern
  const coat = lathe([
    [0, 0], [10, 0], [10.4, 1.6], [9.4, 3], [8.8, 3.4], [7.6, 9], [6.2, 15.5], [5.6, 19.6],
    [6.1, 21.4], [4.2, 22.8], [0, 23],
  ]);
  // Hochgeschlagener Kragen: offener Trichter um den Hals (Material beidseitig, innen sichtbar)
  const collar = lathe([[4.4, 22], [5.4, 24.6], [6, 27.2]], ROUND);
  // dunkelroter Schal über dem Kragen, bis unter die Nase gezogen
  const scarf = lathe([[4.6, 22.4], [6.4, 23.6], [6.9, 25.2], [6.5, 26.6], [4.9, 27.4]], ROUND);
  // sehr breite, nach außen hängende Krempe, tief ins Gesicht gezogen
  const brim = lathe([[3.9, 0.5], [7, 0.25], [9.4, -0.8], [10.6, -2.1], [10.3, -2.5], [8.9, -1.3], [6.6, -0.45], [3.9, -0.2]], ROUND);
  const crown = lathe([[0, 0], [4.4, 0], [4.3, 2.4], [3.6, 3], [1.4, 2.4], [0, 2.6]], ROUND);
  crown.translate(0, 0.3, 0);
  for (const g of [brim, crown]) {
    g.rotateX(0.16);
    g.translate(0, 29.6, 0.3);
  }
  return [
    { geo: coat, part: 'body' },
    { geo: collar, part: 'body' },
    { geo: head(26.9, 4.3), part: 'body' },
    { geo: scarf, part: 'accent' },
    { geo: brim, part: 'hat' },
    { geo: crown, part: 'hat' },
  ];
}

/** Teile aller Figuren – einmal gebaut, von allen Figuren geteilt. */
export function figureGeometries(): { detectives: FigurePart[][]; schatten: FigurePart[] } {
  return { detectives: detectives(), schatten: schatten() };
}

/** Teile für die Figur mit dieser Spielernummer (0 = Schatten). */
export function figureFor(figures: ReturnType<typeof figureGeometries>, index: number): FigurePart[] {
  return index === 0 ? figures.schatten : figures.detectives[(index - 1) % figures.detectives.length];
}

/** Hutfarbe: dunklerer Ton der Spielerfarbe (Schatten fast schwarz). */
export function hatColor(color: string, schatten: boolean): THREE.Color {
  return schatten ? new THREE.Color('#121318') : new THREE.Color(color).multiplyScalar(0.42);
}

/** Zierfarbe (Hutband, Schal, Knöpfe): heller Ton der Spielerfarbe, beim Schatten Dunkelrot. */
export function accentColor(color: string, schatten: boolean): THREE.Color {
  return schatten ? new THREE.Color('#b3202c') : new THREE.Color(color).lerp(new THREE.Color('#f3ead8'), 0.62);
}
