/**
 * Fahrzeuge der Modellstadt: Tram, Metro, Fähre und Gondel – als Mitfahrgelegenheit für die
 * Figuren (sie steigen sichtbar ein) und als Hintergrundverkehr, der die Linien abfährt.
 * Dazu die Wege: wer mit welchem Ticket von wo nach wo fährt, nimmt welche Strecke.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Edge, GameMap, MapNode, MoveTicket, Transport } from '../game';
import { TRANSPORT_HEX } from './theme';
import { at, curveOf, tramTracks } from './transitGeometry';
import { ferryRouteFrom, resample } from './waterway';
import type { HeightFn } from './terrain3d';
import { buildCableways, cableLayout } from './cableway3d';
import { loadShapes } from './glbShapes';
import { railHeight } from './streetSpots';
import { softTexture, windAt } from './life3d';
import type { CableLayout } from './cableway3d';

/** Wie eine Figur unterwegs ist: zu Fuß/Rad oder in einem Fahrzeug. */
export type RideKind = 'walk' | 'tram' | 'metro' | 'faehre' | 'seilbahn';

const TRANSPORT_ORDER: Transport[] = ['rad', 'tram', 'metro', 'faehre', 'seilbahn'];

/** Wege zwischen zwei Feldern – je nach Verkehrsmittel entlang Straße, Gleis, Tunnel oder Wasser. */
export class Routes {
  private pos: Map<number, MapNode>;
  private trams = new Map<string, { a: number; pts: { x: number; y: number }[] }>();
  /** Seilbahn je Verbindung: Seilverlauf und Stützen */
  readonly cables = new Map<Edge, CableLayout>();

  constructor(
    private map: GameMap,
    /** Geländehöhe (alle Wege folgen ihr) */
    readonly h: HeightFn = () => 0,
  ) {
    this.pos = new Map(map.nodes.map((n) => [n.id, n]));
    for (const { e, pts } of tramTracks(map)) this.trams.set(`${Math.min(e.a, e.b)}-${Math.max(e.a, e.b)}`, { a: e.a, pts: dropJogs(pts) });
    for (const e of map.edges) if (e.transport === 'seilbahn') this.cables.set(e, cableLayout(e, this.pos, map, h));
  }

  private edges(from: number, to: number) {
    return this.map.edges.filter((e) => (e.a === from && e.b === to) || (e.a === to && e.b === from));
  }

  /**
   * Womit eine Figur gefahren ist. Ein Schattenticket der Detektive ist die Fähre;
   * der Schatten selbst nimmt mit seinem Schattenticket am ehesten die Fähre, sonst irgendeine Linie.
   */
  kindFor(ticket: MoveTicket | undefined, from: number, to: number): RideKind {
    const have = new Set(this.edges(from, to).map((e) => e.transport));
    const wish: Transport | undefined = ticket === 'schatten' ? 'faehre' : ticket;
    let t: Transport | undefined = wish && have.has(wish) ? wish : undefined;
    if (!t && ticket === 'schatten') t = (['faehre', 'seilbahn', 'metro', 'tram', 'rad'] as Transport[]).find((x) => have.has(x));
    if (!t) t = TRANSPORT_ORDER.find((x) => have.has(x));
    return !t || t === 'rad' ? 'walk' : t;
  }

  /** Punkte des Weges (y = Höhe im Raum, folgt dem Gelände; die Gondel hängt am Seil). */
  path(from: number, to: number, kind: RideKind): THREE.Vector3[] {
    return this.ride(from, to, kind).pts;
  }

  /**
   * Weg einer Fahrt. Bei der Fähre liegen die Anleger landeinwärts: board = Punktnummern, zwischen
   * denen das Boot fährt (davor und danach geht die Figur zu Fuß zum bzw. vom Wasser).
   */
  ride(from: number, to: number, kind: RideKind): { pts: THREE.Vector3[]; board?: [number, number] } {
    if (kind === 'faehre') {
      const e = this.edges(from, to).find((x) => x.transport === 'faehre');
      if (e) {
        const r = ferryRouteFrom(this.map, e, from);
        const v = (p: { x: number; y: number }) => new THREE.Vector3(p.x, this.h(p.x, p.y), p.y);
        const landA = resample(r.landA, 6).map(v);
        const water = resample(r.water, 6).map(v);
        const landB = resample(r.landB, 6).map(v);
        const pts = [...landA, ...water.slice(1), ...landB.slice(1)];
        return { pts, board: [landA.length - 1, landA.length - 2 + water.length] };
      }
    }
    const pts = this.flatPath(from, to, kind);
    if (kind !== 'seilbahn') for (const p of pts) p.y += this.h(p.x, p.z);
    // Tram fährt auf dem Gleisband (Schienenoberkante über dem Boden)
    if (kind === 'tram') for (const p of pts) p.y += railHeight(this.h);
    return { pts };
  }

  /** Seilbahn: Seil von Station zu Station (über die Stützen, mit Durchhang) in Fahrtrichtung. */
  cable(from: number, to: number): THREE.Vector3[] | null {
    const e = this.edges(from, to).find((x) => x.transport === 'seilbahn');
    const lay = e && this.cables.get(e);
    if (!e || !lay) return null;
    const pts = lay.pts.map((p) => p.clone());
    return e.a === from ? pts : pts.reverse();
  }

  private flatPath(from: number, to: number, kind: RideKind): THREE.Vector3[] {
    const a = this.pos.get(from);
    const b = this.pos.get(to);
    if (!a || !b) return [new THREE.Vector3(), new THREE.Vector3()];
    if (kind === 'tram') {
      const t = this.trams.get(`${Math.min(from, to)}-${Math.max(from, to)}`);
      if (t) {
        const pts = t.pts.map((p) => new THREE.Vector3(p.x, 0, p.y));
        if (t.a !== from) pts.reverse();
        return pts;
      }
    }
    if (kind === 'seilbahn') {
      // die Gondel hängt vom ersten bis zum letzten Meter am Seil (Halt auf Bahnsteighöhe)
      const c = this.cable(from, to);
      if (c) return c;
    }
    if (kind === 'metro' || kind === 'faehre') {
      const e = this.edges(from, to).find((x) => x.transport === kind);
      if (e) {
        const cv = curveOf(e, this.pos, this.map);
        const n = 40;
        const pts = Array.from({ length: n + 1 }, (_, i) => {
          const q = at(cv, e.a === from ? i / n : 1 - i / n);
          return new THREE.Vector3(q.x, 0, q.y);
        });
        return pts;
      }
    }
    return this.roadPath(from, to);
  }

  /** Weg entlang der Straßen (Rad); ohne Straße gerade Linie. */
  private roadPath(from: number, to: number): THREE.Vector3[] {
    const a = this.pos.get(from)!;
    const b = this.pos.get(to)!;
    const edges = this.edges(from, to).sort((x, y) => TRANSPORT_ORDER.indexOf(x.transport) - TRANSPORT_ORDER.indexOf(y.transport));
    const e = edges[0];
    if (!e) return [new THREE.Vector3(a.x, 0, a.y), new THREE.Vector3(b.x, 0, b.y)];
    const chain = e.via?.length ? [e.a, ...e.via, e.b] : [e.a, e.b];
    if (e.a !== from) chain.reverse();
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < chain.length - 1; k++) {
      const p0 = this.pos.get(chain[k])!;
      const p1 = this.pos.get(chain[k + 1])!;
      const road = this.map.edges.find((x) => x.transport === 'rad' && ((x.a === p0.id && x.b === p1.id) || (x.a === p1.id && x.b === p0.id)));
      const seg = road ?? (chain.length === 2 ? e : null);
      if (seg) {
        const cv = curveOf(seg, this.pos, this.map);
        const flip = seg.a !== p0.id;
        for (let s = 0; s <= 16; s++) {
          if (k > 0 && s === 0) continue;
          const q = at(cv, flip ? 1 - s / 16 : s / 16);
          pts.push(new THREE.Vector3(q.x, 0, q.y));
        }
      } else {
        if (k === 0) pts.push(new THREE.Vector3(p0.x, 0, p0.y));
        pts.push(new THREE.Vector3(p1.x, 0, p1.y));
      }
    }
    return pts;
  }

  /** Strecke einer ganzen Linie (alle Halte der Reihe nach) mit der Lage der Halte auf ihr. */
  line(stops: number[], kind: RideKind): { pts: THREE.Vector3[]; stopAt: number[] } {
    const pts: THREE.Vector3[] = [];
    const stopIdx: number[] = [0];
    for (let i = 0; i < stops.length - 1; i++) {
      const r = this.ride(stops[i], stops[i + 1], kind);
      // Hintergrund-Fähren bleiben auf dem Wasser und halten an den Anlegern
      const seg = r.board ? r.pts.slice(r.board[0], r.board[1] + 1) : r.pts;
      // doppelte Punkte (Zwischenknoten der Gleise) auslassen: Strecken ohne Länge haben keine Richtung
      for (const p of i === 0 ? seg : seg.slice(1)) if (!pts.length || p.distanceToSquared(pts[pts.length - 1]) > 1e-6) pts.push(p);
      stopIdx.push(pts.length - 1);
    }
    return { pts, stopAt: stopIdx };
  }
}

/**
 * Entfernt kleine Rückwärtshaken aus einer Gleislinie (entstehen, wo die Spur an einem Zwischenknoten
 * seitlich versetzt wird): ein kurzes Stück, das fast entgegen läuft, ließe den Wagen herumschwenken.
 */
export function dropJogs<T extends { x: number; y: number }>(pts: T[]): T[] {
  const out = pts.slice();
  for (let found = true; found; ) {
    found = false;
    for (let i = 1; i < out.length - 1; i++) {
      const ax = out[i].x - out[i - 1].x, ay = out[i].y - out[i - 1].y;
      const bx = out[i + 1].x - out[i].x, by = out[i + 1].y - out[i].y;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la < 1e-6 || lb < 1e-6 || (Math.min(la, lb) < 3 && (ax * bx + ay * by) / (la * lb) < 0.3)) {
        out.splice(i, 1);
        found = true;
        break;
      }
    }
  }
  return out;
}

// ---------- Fahrzeuge ----------

const DARK = '#3a3632';
const ROOF = '#d9d2c4';
const WHITE = '#f3eee2';

/** Gemeinsame Werkstoffe aller Fahrzeuge (Fenster leuchten nachts). */
export class VehicleKit {
  readonly glass = new THREE.MeshBasicMaterial({ color: '#3d4450' });
  readonly roof = new THREE.MeshLambertMaterial({ color: '#d9d2c4' });
  readonly dark = new THREE.MeshLambertMaterial({ color: '#3a3632' });
  readonly white = new THREE.MeshLambertMaterial({ color: '#f3eee2' });
  readonly tram = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.tram });
  readonly ferry = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.faehre });
  readonly cabin = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.seilbahn });
  /** Metro fährt unter der Stadt: halb durchsichtig, scheint durch alles hindurch */
  readonly metro = new THREE.MeshBasicMaterial({ color: TRANSPORT_HEX.metro, transparent: true, opacity: 0.88, depthTest: false, depthWrite: false });
  readonly metroGlass = new THREE.MeshBasicMaterial({ color: '#3a2466', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
  /** Blender-Modelle: Lack (in der Farbe des Verkehrsmittels), Eckfarben-Teile, Glas (leuchtet nachts) */
  private tramPaint = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.tram, vertexColors: true });
  private ferryPaint = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.faehre, vertexColors: true });
  private cabinPaint = new THREE.MeshLambertMaterial({ color: TRANSPORT_HEX.seilbahn, vertexColors: true });
  private tramParts = new THREE.MeshLambertMaterial({ vertexColors: true });
  /** Metro-Modell: durchscheinend über allem, nur die zugewandten Flächen (Kasten ist konvex) */
  private metroPaint = new THREE.MeshBasicMaterial({ color: TRANSPORT_HEX.metro, vertexColors: true, transparent: true, opacity: 0.88, depthTest: false, depthWrite: false });
  private metroPane = new THREE.MeshBasicMaterial({ color: '#c9b8ee', vertexColors: true, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false });
  private tramGlass = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  /** geladene Blender-Dateien (tram.glb, fahrzeuge.glb) */
  private shapes = new Map<string, Map<string, THREE.BufferGeometry>>();
  /** Alle Fahrzeuge mit Blender-Modell (bekommen es, sobald die Datei geladen ist) */
  private models = new Set<THREE.Group>();
  private detail = 2;
  private box = new THREE.BoxGeometry(1, 1, 1);
  /** Einfache Formen: alle undurchsichtigen Teile eines Fahrzeugs als ein Mesh (Farbe als Eckfarbe, ein Zeichenaufruf) */
  private solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private solids = new Map<string, THREE.BufferGeometry>();
  private hull: THREE.ExtrudeGeometry;
  private night = -1;
  /** Scheinwerferlicht auf dem Gleis vor der Tram (nachts) */
  private beamGeo = new THREE.PlaneGeometry(15, 8).rotateX(-Math.PI / 2);
  private beamMat = new THREE.MeshBasicMaterial({ map: beamCanvas(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  constructor() {
    for (const file of ['tram', 'fahrzeuge'])
      loadShapes(file, 0.3)
        .then((m) => {
          this.shapes.set(file, m);
          for (const g of this.models) this.fill(g);
        })
        .catch(() => {
          /* ohne Modell bleiben die einfachen Formen */
        });
    // Bootsrumpf: spitzer Bug nach +x, Heck gerade
    const s = new THREE.Shape();
    s.moveTo(-13, -4.6);
    s.lineTo(7, -4.6);
    s.quadraticCurveTo(13, -3, 15, 0);
    s.quadraticCurveTo(13, 3, 7, 4.6);
    s.lineTo(-13, 4.6);
    s.closePath();
    this.hull = new THREE.ExtrudeGeometry(s, { depth: 4, bevelEnabled: false });
    // liegend: Form in der x-z-Ebene, 4 hoch
    this.hull.rotateX(Math.PI / 2);
    this.hull.translate(0, 4, 0);
  }

  /** Nachts leuchten die Fenster warm. */
  setNight(k: number) {
    if (Math.abs(k - this.night) < 0.01) return;
    this.night = k;
    this.glass.color.set('#3d4450').lerp(new THREE.Color('#ffd27a'), k);
    this.tramGlass.emissive.set('#ffc46a').multiplyScalar(k * 0.95);
    this.beamMat.opacity = Math.min(1, k * 1.1);
    // tagsüber gar nicht zeichnen (spart je Tram einen Aufruf)
    this.beamMat.visible = this.beamMat.opacity > 0.01;
  }

  /** Grafikstufe: auf Stufe 0 fahren die einfachen Formen. */
  setDetail(q: number) {
    this.detail = q;
    for (const g of this.models) showDetail(g, q);
  }

  private shapeMesh(m: Map<string, THREE.BufferGeometry>, name: string, mat: THREE.Material, shadow = true) {
    const geo = m.get(name);
    if (!geo) return null;
    const o = new THREE.Mesh(geo, mat);
    o.castShadow = shadow;
    return o;
  }

  /** Setzt das Blender-Modell ein, sobald seine Datei geladen ist. */
  private fill(g: THREE.Group) {
    const lod = g.userData.lod as LodParts;
    if (lod.fine) return;
    if (lod.kind === 'tram') return this.fillTram(g);
    const m = this.shapes.get('fahrzeuge');
    if (!m) return;
    if (lod.kind === 'metro') {
      const stripe = new THREE.MeshBasicMaterial({ color: lod.accent ?? '#e6d6ff', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
      const parts = [this.shapeMesh(m, 'metro_kasten', this.metroPaint, false), this.shapeMesh(m, 'metro_glas', this.metroPane, false), this.shapeMesh(m, 'metro_streifen', stripe, false)];
      if (parts.some((p) => !p)) return;
      const fine = new THREE.Group();
      parts.forEach((p, i) => {
        p!.renderOrder = 6 + i;
        fine.add(p!);
      });
      lod.fine = fine;
      g.add(fine);
      showDetail(g, this.detail);
      return;
    }
    const ferry = lod.kind === 'faehre';
    const pre = ferry ? 'faehre' : 'gondel';
    const paint = ferry ? this.ferryPaint : this.cabinPaint;
    const stripe = lod.accent ? new THREE.MeshLambertMaterial({ color: lod.accent }) : ferry ? this.ferryPaint : this.roof;
    const fine = new THREE.Group();
    for (const o of [
      this.shapeMesh(m, ferry ? 'faehre_rumpf' : 'gondel_kabine', paint),
      this.shapeMesh(m, `${pre}_rest`, this.tramParts),
      this.shapeMesh(m, `${pre}_glas`, this.tramGlass, false),
      this.shapeMesh(m, `${pre}_streifen`, stripe, false),
    ])
      if (o) fine.add(o);
    if (fine.children.length < 4) return;
    lod.fine = fine;
    g.add(fine);
    showDetail(g, this.detail);
  }

  /** Setzt das Blender-Modell (Kasten, zwei Drehgestelle mit je zwei Radsätzen) in eine Tram. */
  private fillTram(g: THREE.Group) {
    const t = g.userData.tram as TramParts;
    const m = this.shapes.get('tram');
    if (!m || t.fine) return;
    const fine = new THREE.Group();
    fine.name = 'tram-fein';
    const mesh = (name: string, mat: THREE.Material, shadow = true) => this.shapeMesh(m, name, mat, shadow);
    const stripe = t.accent ? new THREE.MeshLambertMaterial({ color: t.accent }) : this.tramPaint;
    for (const o of [mesh('tram_lack', this.tramPaint), mesh('tram_rest', this.tramParts), mesh('tram_glas', this.tramGlass, false), mesh('tram_streifen', stripe, false)]) if (o) fine.add(o);
    for (const side of [1, -1]) {
      const bogie = new THREE.Group();
      bogie.position.x = side * TRAM_BOGIE;
      const frame = mesh('tram_drehgestell', this.tramParts);
      if (frame) bogie.add(frame);
      for (const a of [1, -1]) {
        const w = mesh('tram_rad', this.tramParts, false);
        if (!w) continue;
        w.position.set(a * TRAM_AXLE, TRAM_WHEEL, 0);
        bogie.add(w);
        t.wheels.push(w);
      }
      fine.add(bogie);
      t.bogies.push(bogie);
    }
    t.fine = fine;
    g.add(fine);
    showDetail(g, this.detail);
  }

  /** Quader [Farbe, b, h, t, x, y(Unterkante), z] (und ggf. eine fertige Form) zu einem Mesh vereint; je Schlüssel einmal gebaut. */
  private solid(key: string, parts: [string, number, number, number, number, number, number?][], extra?: [THREE.BufferGeometry, string]) {
    let geo = this.solids.get(key);
    if (!geo) {
      const tint = (g: THREE.BufferGeometry, hex: string) => {
        const flat = g.index ? g.toNonIndexed() : g.clone();
        const c = new THREE.Color(hex);
        const n = flat.attributes.position.count;
        const a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
        flat.setAttribute('color', new THREE.BufferAttribute(a, 3));
        return flat;
      };
      const list = parts.map(([hex, w, h, d, x, y, z = 0]) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex));
      if (extra) list.push(tint(extra[0], extra[1]));
      geo = mergeGeometries(list, false)!;
      this.solids.set(key, geo);
    }
    const m = new THREE.Mesh(geo, this.solidMat);
    m.castShadow = true;
    return m;
  }

  private part(mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z = 0, shadow = true) {
    const m = new THREE.Mesh(this.box, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y + h / 2, z);
    m.castShadow = shadow;
    return m;
  }

  /** Fahrzeug, Fahrtrichtung +x, Unterkante bei y = 0. `accent`: Farbe der Spielfigur (Dachstreifen). */
  make(kind: Exclude<RideKind, 'walk'>, accent?: string): THREE.Group {
    const g = new THREE.Group();
    const stripe = accent ? new THREE.MeshLambertMaterial({ color: accent }) : null;
    if (kind === 'tram') {
      // einfache Formen (Stufe 0 und solange das Modell lädt)
      const simple = new THREE.Group();
      simple.add(
        this.solid('tram', [
          [DARK, 23, 1.2, 5.6, 0, 0.3],
          [TRANSPORT_HEX.tram, 24, 6, 6.4, 0, 1.4],
          [ROOF, 22.5, 0.9, 5.6, 0, 7.4],
          [DARK, 0.6, 4, 0.6, 0, 8.3],
        ]),
        this.part(this.glass, 24.2, 2.2, 6.6, 0, 4.2, 0, false),
      );
      if (stripe) simple.add(this.part(stripe, 16, 1.1, 4.2, 0, 8.1));
      g.add(simple);
      // Scheinwerferkegel vorn und hinten; poseTram zeigt nur den in Fahrtrichtung
      const beams = [1, -1].map((side) => {
        const b = new THREE.Mesh(this.beamGeo, this.beamMat);
        b.position.set(side * 19, 0.35, 0);
        if (side < 0) b.rotation.y = Math.PI;
        b.renderOrder = 2;
        b.visible = side > 0;
        g.add(b);
        return b;
      });
      const parts: TramParts = { kind, simple, fine: null, bogies: [], wheels: [], accent, lastS: NaN, lastT: 0, roll: 0, beams, dir: 1 };
      g.userData.tram = parts;
      g.userData.lod = parts;
      this.models.add(g);
      this.fill(g);
    } else if (kind === 'metro') {
      const body = this.part(this.metro, 30, 5.6, 6, 0, 0.6, 0, false);
      const win = this.part(this.metroGlass, 30.2, 1.6, 6.2, 0, 3.4, 0, false);
      body.renderOrder = 6;
      win.renderOrder = 7;
      const simple = new THREE.Group();
      simple.add(body, win);
      if (stripe) {
        const s = this.part(new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.9, depthTest: false }), 18, 1.2, 4, 0, 6.2, 0, false);
        s.renderOrder = 8;
        simple.add(s);
      }
      this.withModel(g, kind, simple, accent);
    } else if (kind === 'faehre') {
      const simple = new THREE.Group();
      simple.add(
        this.solid(
          'faehre',
          [
            [WHITE, 26, 0.6, 9, -1, 4],
            [WHITE, 11, 4.5, 6.4, -3, 4.6],
            [DARK, 1.6, 3, 1.6, -6, 9.1],
          ],
          [this.hull, TRANSPORT_HEX.faehre],
        ),
        this.part(this.glass, 11.2, 1.6, 6.6, -3, 6.6, 0, false),
      );
      if (stripe) simple.add(this.part(stripe, 9, 0.8, 5, -3, 9.1));
      this.withModel(g, kind, simple, accent);
    } else {
      // Gondel hängt am Bügel unter dem Seil (Gruppenursprung = Seilhöhe), oben das Laufwerk,
      // das mit seinen Rollen auf den beiden Tragseilen läuft
      const simple = new THREE.Group();
      const cabin: [string, number, number, number, number, number][] = [
        [DARK, 5, 1.3, 3.2, 0, -0.5],
        [DARK, 0.5, 5.4, 0.5, 0, -6],
        [TRANSPORT_HEX.seilbahn, 8, 6.4, 6.4, 0, -12.4],
      ];
      simple.add(
        stripe ? this.solid('gondel', cabin) : this.solid('gondel-dach', [...cabin, [ROOF, 7, 0.8, 5.4, 0, -6]]),
        this.part(this.glass, 8.2, 2.2, 6.6, 0, -9.4, 0, false),
      );
      if (stripe) simple.add(this.part(stripe, 7, 0.8, 5.4, 0, -6));
      this.withModel(g, kind, simple, accent);
    }
    return g;
  }

  /** Einfache Formen in `g`; das Blender-Modell kommt dazu, sobald es geladen ist. */
  private withModel(g: THREE.Group, kind: Exclude<RideKind, 'walk'>, simple: THREE.Group, accent?: string) {
    g.add(simple);
    const lod: LodParts = { kind, simple, fine: null, accent };
    g.userData.lod = lod;
    this.models.add(g);
    this.fill(g);
  }

  dispose() {
    this.box.dispose();
    this.solidMat.dispose();
    for (const g of this.solids.values()) g.dispose();
    this.hull.dispose();
    for (const m of [this.glass, this.roof, this.dark, this.white, this.tram, this.ferry, this.cabin, this.metro, this.metroGlass, this.tramPaint, this.ferryPaint, this.cabinPaint, this.tramParts, this.tramGlass, this.metroPaint, this.metroPane]) m.dispose();
    this.models.clear();
  }
}

// ---------- Tram auf dem Gleis ----------

/** Maße der Blender-Tram (tools/blender/tram.py): Drehgestellmitte, Achse im Drehgestell, Radhalbmesser */
const TRAM_BOGIE = 7.0;
const TRAM_AXLE = 1.25;
const TRAM_WHEEL = 0.68;

/** Einfache Formen und (sobald geladen) Blender-Modell eines Fahrzeugs */
interface LodParts {
  kind: Exclude<RideKind, 'walk'>;
  simple: THREE.Group;
  fine: THREE.Group | null;
  accent?: string;
}

interface TramParts extends LodParts {
  bogies: THREE.Object3D[];
  wheels: THREE.Object3D[];
  /** zuletzt gefahrene Stelle und Zeit (für Raddrehung und Kurvenneigung) */
  lastS: number;
  lastT: number;
  roll: number;
  /** Scheinwerferlicht vorn (+x) und hinten, und die zuletzt gefahrene Richtung */
  beams?: THREE.Mesh[];
  dir?: number;
}

function showDetail(g: THREE.Group, q: number) {
  const t = g.userData.lod as LodParts;
  const fine = !!t.fine && q > 0;
  t.simple.visible = !fine;
  if (t.fine) t.fine.visible = fine;
}

/** Punkt auf dem Gleis bei Bogenlänge `s`; über die Enden hinaus geradeaus verlängert. */
function railPoint(pts: THREE.Vector3[], cum: number[], s: number): THREE.Vector3 {
  const len = cum[cum.length - 1];
  if (s >= 0 && s <= len) return pointAt(pts, cum, s).pos;
  const end = s < 0 ? 0 : len;
  const p = pointAt(pts, cum, end);
  return p.pos.addScaledVector(p.dir, s - end);
}

/**
 * Stellt eine Tram bei Bogenlänge `s` aufs Gleis: Lage und Richtung aus den beiden Drehgestellen
 * (am Hang nickt der Wagen mit), die Drehgestelle schwenken mit dem Gleis ein, die Räder drehen
 * sich um den gefahrenen Weg, in Kurven neigt sich der Kasten leicht nach außen.
 * Der Wagen ist ein Zweirichtungswagen: er schaut immer in Richtung wachsender Bogenlänge.
 * `origin`: Lage der Elterngruppe (bei Mitfahrten), sonst Weltkoordinaten.
 * Gibt false zurück, wenn `obj` keine Tram ist.
 */
export function poseTram(obj: THREE.Object3D, pts: THREE.Vector3[], cum: number[], s: number, now: number, origin?: THREE.Vector3): boolean {
  const t = obj.userData.tram as TramParts | undefined;
  if (!t || pts.length < 2) return false;
  const f = railPoint(pts, cum, s + TRAM_BOGIE);
  const r = railPoint(pts, cum, s - TRAM_BOGIE);
  const dx = f.x - r.x;
  const dz = f.z - r.z;
  const flat = Math.hypot(dx, dz);
  const yaw = headingOf(dx, dz);
  const pitch = Math.atan2(f.y - r.y, Math.max(1e-3, flat));
  obj.position.set((f.x + r.x) / 2, (f.y + r.y) / 2, (f.z + r.z) / 2);
  if (origin) obj.position.sub(origin);
  // gefahrener Weg seit dem letzten Bild (Sprünge = neue Fahrt → nicht mitzählen)
  let moved = Number.isFinite(t.lastS) ? s - t.lastS : 0;
  if (Math.abs(moved) > 30) moved = 0;
  const dt = t.lastT ? Math.min(120, Math.max(1, now - t.lastT)) : 16;
  t.lastS = s;
  t.lastT = now;
  // Kurvenneigung: Richtungsänderung zwischen den Drehgestellen, je schneller desto mehr
  const head = (a: number) => {
    const p = railPoint(pts, cum, a + 1.5);
    const q = railPoint(pts, cum, a - 1.5);
    return headingOf(p.x - q.x, p.z - q.z);
  };
  const hf = head(s + TRAM_BOGIE);
  const hr = head(s - TRAM_BOGIE);
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const bend = wrap(hf - hr) / (2 * TRAM_BOGIE);
  const speed = Math.min(1, Math.abs(moved) / dt / 0.014);
  const target = Math.max(-0.05, Math.min(0.05, bend * 3.2 * speed));
  t.roll += (target - t.roll) * (1 - Math.exp(-dt / 260));
  // Zweirichtungswagen: Licht immer vorn in Fahrtrichtung (beim Halten die letzte Richtung)
  if (Math.abs(moved) > 1e-3) t.dir = Math.sign(moved);
  // (tagsüber ist das Licht durchsichtig, siehe setNight)
  if (t.beams) {
    t.beams[0].visible = (t.dir ?? 1) > 0;
    t.beams[1].visible = (t.dir ?? 1) < 0;
  }
  obj.rotation.set(t.roll, yaw, pitch, 'YZX');
  if (t.fine?.visible) {
    // an scharfen Gleisknicken nicht weiter als ein echtes Drehgestell (gut 20°)
    const swing = (a: number) => Math.max(-0.38, Math.min(0.38, wrap(a - yaw)));
    t.bogies[0]?.rotation.set(0, swing(hf), 0);
    t.bogies[1]?.rotation.set(0, swing(hr), 0);
    for (const w of t.wheels) w.rotation.z -= moved / TRAM_WHEEL;
  }
  return true;
}

/** Lichtkegel eines Scheinwerfers auf dem Boden: länglich, nahe der Tram am hellsten. */
function beamCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  // Mittelpunkt des Verlaufs am tramseitigen Rand (u = 0 liegt bei -x, also zur Tram hin)
  const grad = g.createRadialGradient(8, 32, 0, 8, 32, 120);
  grad.addColorStop(0, 'rgba(255,236,190,0.85)');
  grad.addColorStop(0.4, 'rgba(255,222,160,0.35)');
  grad.addColorStop(1, 'rgba(255,210,140,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Richtung (x, z) → Drehung um die Hochachse, so dass +x in Fahrtrichtung zeigt. */
export function headingOf(dx: number, dz: number): number {
  return Math.atan2(-dz, dx);
}

/**
 * Geglättete Fahrtrichtung bei Bogenlänge `s`: von einem Punkt ein Stück zurück zu einem Punkt
 * ein Stück voraus. So dreht ein Fahrzeug schon vor dem Knick ein und nicht schlagartig darauf.
 */
export function headingAlong(pts: THREE.Vector3[], cum: number[], s: number, look: number): number {
  const a = pointAt(pts, cum, s - look).pos;
  const b = pointAt(pts, cum, s + look).pos;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  if (dx * dx + dz * dz < 1e-6) {
    const d = pointAt(pts, cum, s).dir;
    return headingOf(d.x, d.z);
  }
  return headingOf(dx, dz);
}

/** Winkel `cur` gedämpft zu `target` nachziehen (kürzester Weg); `dt` und `tau` in ms. */
export function dampAngle(cur: number, target: number, dt: number, tau: number): number {
  if (!Number.isFinite(cur)) return target;
  let d = (target - cur) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return cur + d * (1 - Math.exp(-Math.max(0, dt) / tau));
}

/** Halbe Länge zwischen den gedachten Drehgestellen des Metro-Zugs (Modell gut 30 lang) */
export const METRO_HALF = 10;

/**
 * Legt einen Zug bei Bogenlänge `s` auf die Strecke: Mitte und Richtung aus einem Punkt vorn und einem
 * hinten (folgt Kurven ohne Nachziehen, nickt am Hang). Schaut immer in Richtung wachsender Bogenlänge.
 */
export function poseTrain(obj: THREE.Object3D, pts: THREE.Vector3[], cum: number[], s: number, half: number, origin?: THREE.Vector3) {
  const f = railPoint(pts, cum, s + half);
  const r = railPoint(pts, cum, s - half);
  const flat = Math.hypot(f.x - r.x, f.z - r.z);
  obj.position.set((f.x + r.x) / 2, (f.y + r.y) / 2, (f.z + r.z) / 2);
  if (origin) obj.position.sub(origin);
  obj.rotation.set(0, headingOf(f.x - r.x, f.z - r.z), Math.atan2(f.y - r.y, Math.max(1e-3, flat)), 'YZX');
}

/**
 * Ab welchem Abbiegewinkel (rad, über gut eine Wagenlänge) ein Schienenfahrzeug an einem Halt wendet
 * statt durchzufahren. Gewöhnliche Straßenecken (bis rund 100°) fährt die Tram auf ihren Drehgestellen
 * aus; nur Spitzkehren an Halten werden zur Endstation.
 */
const KINK_STOP = 1.75;
/** Kürzere Abschnitte bekommen keinen eigenen Wagen */
const MIN_PIECE = 45;

/** Abbiegewinkel der Strecke bei Bogenlänge `s`: Richtung über `span` davor gegen danach. */
function turnAt(pts: THREE.Vector3[], cum: number[], s: number, span: number): number {
  const a = railPoint(pts, cum, s - span);
  const m = railPoint(pts, cum, s);
  const b = railPoint(pts, cum, s + span);
  const d = headingOf(b.x - m.x, b.z - m.z) - headingOf(m.x - a.x, m.z - a.z);
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
}

/**
 * Teilt eine Linie nur an Halten, an denen sie eine Spitzkehre macht (ab `stopLimit` rad über gut eine
 * Wagenlänge). Jeder Abschnitt bekommt eigene Wagen, die von Halt zu Halt durch alle Kurven fahren und
 * an seinen Enden umkehren – so wendet nie ein Wagen mitten auf der Strecke.
 */
export function splitAtKinks(pts: THREE.Vector3[], stopAt: number[], stopLimit = KINK_STOP): { pts: THREE.Vector3[]; stopAt: number[] }[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const last = pts.length - 1;
  const turn = pts.map((_, i) => (i === 0 || i === last ? 0 : turnAt(pts, cum, cum[i], 10)));
  const isStop = new Set(stopAt);
  const cuts: number[] = [];
  for (let i = 1; i < last; i++) {
    if (isStop.has(i)) {
      // ein scharfer Bogen kurz vor oder hinter dem Halt zählt zum Halt
      let mx = 0;
      for (let j = 1; j < last; j++) if (Math.abs(cum[j] - cum[i]) < 12) mx = Math.max(mx, turn[j]);
      if (mx > stopLimit) cuts.push(i);
    }
  }
  const bounds = [0, ...cuts, last];
  const out: { pts: THREE.Vector3[]; stopAt: number[] }[] = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const a = bounds[k];
    const b = bounds[k + 1];
    if (cum[b] - cum[a] < MIN_PIECE) continue;
    const stops = [a, ...stopAt.filter((i) => i > a && i < b), b];
    out.push({ pts: pts.slice(a, b + 1), stopAt: stops.map((i) => i - a) });
  }
  return out;
}

// ---------- Hintergrundverkehr ----------

interface Shuttle {
  obj: THREE.Group;
  pts: THREE.Vector3[];
  cum: number[];
  /** Fahrten von Halt zu Halt (hin und zurück), je mit Start- und Endstrecke */
  legs: { s0: number; s1: number; t0: number; dur: number; dwell: number }[];
  cycle: number;
  offset: number;
  hang: boolean;
  /** Blickrichtung (gedämpft nachgezogen) und wie weit voraus geschaut wird */
  yaw: number;
  look: number;
  /** Fähre (Klappbrücken öffnen vor ihr) */
  ferry?: boolean;
  /** Straßenbahn (bimmelt beim Einfahren) */
  tram: boolean;
  /** U-Bahn (Zweirichtungszug wie die Tram, ohne Drehgestelle) */
  metro: boolean;
  /** Stand im letzten Bild an einer Haltestelle? */
  dwelling: boolean;
}

/** Karteneinheiten pro ms – gemächlich wie eine Modellbahn */
const SPEED: Record<Exclude<RideKind, 'walk'>, number> = { tram: 0.014, metro: 0.024, faehre: 0.011, seilbahn: 0.013 };
const DWELL: Record<Exclude<RideKind, 'walk'>, number> = { tram: 2600, metro: 2000, faehre: 4000, seilbahn: 2800 };

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Trams, Metros, Fähren und Gondeln, die ihre Linien hin und her abfahren und an jedem Halt kurz warten.
 * Reine Kulisse – mit dem Spiel haben sie nichts zu tun.
 */
export class Traffic {
  readonly group = new THREE.Group();
  private shuttles: Shuttle[] = [];
  /** Rauchfahne der Fähren: Wölkchen steigen dort auf, wo der Schornstein beim Ausstoßen war (Spur hinter dem Schiff) */
  private smoke: { s: Shuttle; sprite: THREE.Sprite; phase: number; from: THREE.Vector3; lastK: number }[] = [];
  private smokeTex: THREE.Texture | null = null;
  /** Bei niedriger Grafikstufe nur jedes zweite Rauchwölkchen */
  smokeFull = true;

  constructor(map: GameMap, routes: Routes, kit: VehicleKit) {
    // Seilbahn: jede Verbindung ist eine eigene Pendelbahn mit einer Gondel (die Linien der Karte
    // fassen nur Abschnitte zusammen – über die Mittelstation fährt keine Gondel durch)
    const lines: { kind: Exclude<RideKind, 'walk'>; stops: number[] }[] = (map.lines ?? [])
      .filter((l) => l.transport !== 'seilbahn')
      .map((l) => ({ kind: l.transport, stops: l.stops }));
    for (const e of routes.cables.keys()) lines.push({ kind: 'seilbahn', stops: [e.a, e.b] });
    if (routes.cables.size) this.group.add(buildCableways(map, routes.h, routes.cables, kit.dark));
    lines.forEach((l, li) => {
      if (l.stops.length < 2) return;
      const whole = routes.line(l.stops, l.kind);
      if (whole.pts.length < 2) return;
      // Metro fährt unter der Stadt – im Hintergrund nicht zu sehen (nur Mitfahrten der Spielfiguren)
      if (l.kind === 'metro') return;
      // Trams pendeln von Halt zu Halt durch alle Kurven; nur wo die Linie an einem Halt eine
      // Spitzkehre macht, ist für diesen Wagen Endstation (er fährt zurück, statt sich herumzudrehen)
      const pieces = l.kind === 'tram' ? splitAtKinks(whole.pts, whole.stopAt) : [whole];
      pieces.forEach((piece, pi) => this.addShuttles(kit, l.kind, piece, li * 3700 + pi * 1900));
    });
  }

  private addShuttles(kit: VehicleKit, kind: Exclude<RideKind, 'walk'>, piece: { pts: THREE.Vector3[]; stopAt: number[] }, phase: number) {
    const { pts, stopAt } = piece;
    if (pts.length < 2 || stopAt.length < 2) return;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const stopS = stopAt.map((i) => cum[i]);
    // hin: Halt 0 → n, zurück: n → 0
    const order = [...stopS.keys(), ...[...stopS.keys()].reverse().slice(1)];
    const legs: Shuttle['legs'] = [];
    let t = 0;
    for (let i = 0; i < order.length - 1; i++) {
      const s0 = stopS[order[i]];
      const s1 = stopS[order[i + 1]];
      const dur = Math.max(2000, Math.abs(s1 - s0) / SPEED[kind]);
      legs.push({ s0, s1, t0: t, dur, dwell: DWELL[kind] });
      t += dur + DWELL[kind];
    }
    // je Abschnitt ein Wagen (zwei je Abschnitt waren zu viel Betrieb)
    const count = 1;
    for (let c = 0; c < count; c++) {
      const obj = kit.make(kind);
      this.group.add(obj);
      const look = kind === 'metro' ? 12 : kind === 'faehre' ? 10 : kind === 'tram' ? 9 : 4;
      const s: Shuttle = { obj, pts, cum, legs, cycle: t, offset: (t * c) / count + phase, hang: kind === 'seilbahn', yaw: NaN, look, tram: kind === 'tram', metro: kind === 'metro', ferry: kind === 'faehre', dwelling: true };
      this.shuttles.push(s);
      if (kind === 'faehre') {
        this.smokeTex ??= softTexture(true);
        for (let k = 0; k < 5; k++) {
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false, color: 0x9a968f }));
          sprite.visible = false;
          this.group.add(sprite);
          this.smoke.push({ s, sprite, phase: k / 5, from: new THREE.Vector3(), lastK: 1 });
        }
      }
    }
  }

  private last = 0;
  /** Wo seit dem letzten Abholen eine Straßenbahn an einer Haltestelle eingefahren ist */
  private bells: THREE.Vector3[] = [];

  /** Einfahrten seit dem letzten Aufruf (für das leise Bimmeln in der Nähe der Kamera). */
  takeBells(): THREE.Vector3[] {
    const b = this.bells;
    this.bells = [];
    return b;
  }

  /** Weltpositionen der Hintergrund-Fähren (für die Klappbrücken) */
  ferryPositions(): THREE.Vector3[] {
    return this.shuttles.filter((s) => s.ferry).map((s) => s.obj.position);
  }

  tick(now: number) {
    // Zeit seit dem letzten Bild (gedeckelt, falls der Tab im Hintergrund war)
    const dt = this.last ? Math.min(120, now - this.last) : 0;
    this.last = now;
    for (const s of this.shuttles) {
      const time = (now + s.offset) % s.cycle;
      let li = s.legs.length - 1;
      for (let i = 0; i < s.legs.length; i++) {
        const l = s.legs[i];
        if (time < l.t0 + l.dur + l.dwell) {
          li = i;
          break;
        }
      }
      const leg = s.legs[li];
      const k = Math.min(1, Math.max(0, (time - leg.t0) / leg.dur));
      const dist = leg.s0 + (leg.s1 - leg.s0) * smooth(k);
      s.obj.position.copy(pointAt(s.pts, s.cum, dist).pos);
      if (s.tram && k >= 1 && !s.dwelling && this.bells.length < 8) this.bells.push(s.obj.position.clone());
      s.dwelling = k >= 1;
      // Tram: Zweirichtungswagen auf zwei Drehgestellen (wendet an der Endhaltestelle nicht)
      if (s.tram && poseTram(s.obj, s.pts, s.cum, dist, now)) continue;
      // Metro: liegt wie ein Zug zwischen zwei Punkten auf der Strecke und wendet nie
      if (s.metro) {
        poseTrain(s.obj, s.pts, s.cum, dist, METRO_HALF);
        continue;
      }
      let dir = leg.s1 >= leg.s0 ? 1 : -1;
      // An der Endhaltestelle: nach kurzem Halt schon im Stand langsam für die Rückfahrt umdrehen
      const next = s.legs[(li + 1) % s.legs.length];
      const nextDir = next.s1 >= next.s0 ? 1 : -1;
      if (nextDir !== dir && time > leg.t0 + leg.dur + leg.dwell * 0.2) dir = nextDir;
      const target = headingAlong(s.pts, s.cum, dist, s.look) + (dir < 0 ? Math.PI : 0);
      // im Stand gemächlich wenden, in der Fahrt die Kurve weich nachziehen
      s.yaw = dampAngle(s.yaw, target, dt, k >= 1 ? 480 : 240);
      s.obj.rotation.y = s.yaw;
    }
    if (!this.smoke.length) return;
    // Rauch der Fähren: jedes Wölkchen startet am Schornstein (Modell: x −6, Oberkante 11,3),
    // steigt auf, wird vom Wind abgetrieben und verblasst – das Schiff fährt ihm davon
    const { a: windA, s: windS } = windAt(now);
    const wx = Math.cos(windA);
    const wz = -Math.sin(windA);
    for (let i = 0; i < this.smoke.length; i++) {
      const p = this.smoke[i];
      const k = (now / 4200 + p.phase) % 1;
      if (k < p.lastK) {
        p.s.obj.updateMatrixWorld();
        p.from.set(-6, 11.6, 0).applyMatrix4(p.s.obj.matrixWorld);
      }
      p.lastK = k;
      p.sprite.visible = this.smokeFull || i % 2 === 0;
      const drift = Math.pow(k, 1.4) * 18 * windS;
      p.sprite.position.set(p.from.x + wx * drift, p.from.y + k * 14 * (1 - 0.4 * windS * k), p.from.z + wz * drift);
      const size = 2.5 + k * 11;
      p.sprite.scale.set(size, size, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.75 * Math.sin(Math.PI * Math.sqrt(k));
    }
  }
}

/** Punkt und Richtung bei Bogenlänge `s` auf einer Punktfolge. */
export function pointAt(pts: THREE.Vector3[], cum: number[], s: number): { pos: THREE.Vector3; dir: THREE.Vector3 } {
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const f = Math.min(1, Math.max(0, (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])));
  const pos = new THREE.Vector3().lerpVectors(pts[i - 1], pts[i], f);
  const dir = new THREE.Vector3().subVectors(pts[i], pts[i - 1]).setY(0);
  if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
  return { pos, dir: dir.normalize() };
}
