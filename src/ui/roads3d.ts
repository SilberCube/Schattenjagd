/**
 * Straßen der Modellstadt als echte Körper statt nur im Bodenbild: Fahrbahn mit Kopfsteinpflaster
 * und Rinnstein, erhöhte Gehwege mit Bordstein, runde Plätze an jeder Kreuzung, Brücken mit
 * Brüstung. Das Muster rechnet der Shader aus den Weltkoordinaten – es bleibt aus jeder Nähe
 * scharf. Straßennamen und Beschriftungen aus dem Bodenbild scheinen durch.
 *
 * Verlauf und Breite sind dieselben wie im Stadtplan (roadCurves, Fahrbahn 10, Rand 13,5):
 * an den Wegen des Spiels ändert sich nichts.
 */
import * as THREE from 'three';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import { inkHex } from './inkStyle';
import { at, pairKey, roadCurves, tangentAt } from './transitGeometry';
import { roadGaps } from './drawbridgeSpots';
import { isFlat } from './terrain3d';
import { noShade } from './contactShade';
import type { HeightFn } from './terrain3d';

/** Halbe Fahrbahn (Pflaster) und halbe Gesamtbreite mit Gehweg – wie im Stadtplan */
const LANE = 5;
const SIDE = 6.75;
/** Höhe der Fahrbahn und des Gehwegs über dem Boden */
const ROAD_Y = 0.3;
/** Halbmesser der gepflasterten Kreuzungsplätze; so weit vor der Kreuzung enden die Gehwege */
const PLAZA = 10;
const WALK_Y = 0.55;
/** Zebrastreifen: Abstand von der Kreuzungsmitte (hinter dem Übergang zum Platz, der bis PLAZA + 1,5 plus eine Punktreihe reicht) */
const ZEBRA_FROM = PLAZA + 4.5;
const ZEBRA_TO = PLAZA + 7.7;

const ROAD = inkHex('#d3cab8', 0.25);
const WALK = inkHex('#efeae0', 0.25);
const CURB = inkHex('#a9a397', 0.25);
const PARAPET = inkHex('#cfc4ae', 0.4);
const ASPHALT = inkHex('#6a6b6e', 0.1);

/** Wie sehr ein Viertelstil Kopfsteinpflaster hat (1) statt Asphalt (0) */
const COBBLE: Record<string, number> = { altstadt: 1, kanal: 0.9, blockrand: 0.55, villen: 0.45, industrie: 0.25, wohn: 0.15, neubau: 0 };
/** Gehweg je Viertelstil: Kleinpflaster (Altstadt, Kanal) bzw. Kies-/Sandweg (Villen); sonst Platten */
const MOSAIC: Record<string, number> = { altstadt: 1, kanal: 1 };
const GRAVEL: Record<string, number> = { villen: 1 };
const MOSAIC_HEX = inkHex('#c9c2b4', 0.25);
const GRAVEL_HEX = '#a8936e';

export interface RoadUniforms {
  uGround: { value: THREE.Texture };
  uMapSize: { value: THREE.Vector2 };
  /** Kontaktschatten (contactShade.ts) */
  uAo: { value: THREE.Texture };
  /** Nässe 0–1 (Regen) und Tageslicht 0–1 (für die Himmelsspiegelung) */
  uWet?: { value: number };
  uDayLight?: { value: number };
}

/**
 * Baut alle Straßen als einen Körper. `ground`: das Bodenbild (für Straßennamen).
 */
export function buildRoads(map: GameMap, hf: HeightFn, ground: THREE.Texture, ao?: THREE.Texture): THREE.Object3D[] {
  const geo = geoOf(map);
  // Am Hang etwas höher: das Bodennetz ist gröber als der Hang selbst
  const lift = isFlat(hf) ? 0 : 0.6;
  const pos: number[] = [];
  const edge: number[] = [];
  const along: number[] = [];
  const idx: number[] = [];
  const rails: number[] = [];
  const pave: number[] = [];
  /** je Punkt: Anteil Kleinpflaster und Kies am Gehweg */
  const walk: number[] = [];
  // Belag fließend nach dem Viertelanteil in der Umgebung (9 Proben, Radius 40), grob zwischengespeichert
  const paveCache = new Map<number, [number, number, number]>();
  const paveAt = (x: number, z: number) => {
    const key = Math.round(x / 12) * 4096 + Math.round(z / 12);
    let v = paveCache.get(key);
    if (v === undefined) {
      let sum = 0;
      let mosaic = 0;
      let gravel = 0;
      for (let k = 0; k < 9; k++) {
        const a = (k / 8) * Math.PI * 2;
        const r = k === 8 ? 0 : 40;
        const style = geo.districtAt([x + Math.cos(a) * r, z + Math.sin(a) * r]).style;
        sum += COBBLE[style] ?? 0.5;
        mosaic += MOSAIC[style] ?? 0;
        gravel += GRAVEL[style] ?? 0;
      }
      v = [1 - sum / 9, mosaic / 9, gravel / 9];
      paveCache.set(key, v);
    }
    return v;
  };

  /** Ein Punkt; `e` = Abstand von der Straßenmitte (für das Muster), y absolut */
  const vert = (x: number, y: number, z: number, e: number, a = 999) => {
    pos.push(x, y, z);
    edge.push(e);
    along.push(a);
    const [p, m, gr] = paveAt(x, z);
    pave.push(p);
    walk.push(m, gr);
    return pos.length / 3 - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);

  const roads = [...roadCurves(map).values()];
  // Zebrastreifen vor manchen Kreuzungen (mindestens drei Straßen, etwa jede zweite Einmündung)
  const degree = new Map<number, number>();
  for (const { e } of roads) for (const id of [e.a, e.b]) degree.set(id, (degree.get(id) ?? 0) + 1);
  // nicht auf Straßen mit Tram (das Gleisband läge darüber, es blieben nur Reste am Rand)
  const tramPairs = new Set<string>();
  for (const t of map.edges.filter((x) => x.transport === 'tram')) {
    const path = [t.a, ...(t.via ?? []), t.b];
    for (let i = 0; i < path.length - 1; i++) tramPairs.add(`${Math.min(path[i], path[i + 1])}-${Math.max(path[i], path[i + 1])}`);
  }
  // Richtung, in der jede Straße ihre Kreuzung verlässt (Punkt etwas hinter dem Zebrastreifen)
  const leave = new Map<number, { other: number; ang: number }[]>();
  for (const { e, cv } of roads) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const f = Math.min(0.45, (ZEBRA_TO + 2) / Math.max(1, len));
    for (const [node, other, t, c] of [[e.a, e.b, f, cv.a], [e.b, e.a, 1 - f, cv.b]] as const) {
      const p = at(cv, t);
      const list = leave.get(node) ?? [];
      list.push({ other, ang: Math.atan2(p.y - c.y, p.x - c.x) });
      leave.set(node, list);
    }
  }
  /** Läuft an der Kreuzung eine andere Straße in spitzem Winkel daneben? (Fahrbahnen überlappen dort) */
  const narrow = (node: number, other: number) => {
    const list = leave.get(node) ?? [];
    const me = list.find((x) => x.other === other);
    if (!me) return false;
    return list.some((x) => x !== me && Math.abs(Math.atan2(Math.sin(x.ang - me.ang), Math.cos(x.ang - me.ang))) < 1.0);
  };
  /**
   * Wie weit vor der Kreuzung der Gehweg flach in den Pflasterplatz übergeht: gewöhnlich PLAZA + 1,5;
   * läuft eine Nachbarstraße in spitzem Winkel daneben, so weit, bis sich die beiden Gehwege nicht mehr
   * überschneiden (sonst lägen Bordsteine und Gehwegplatten der einen quer über der anderen Fahrbahn).
   */
  const openLen = (node: number, other: number) => {
    const list = leave.get(node) ?? [];
    const me = list.find((x) => x.other === other);
    let m = Math.PI;
    if (me) for (const x of list) if (x !== me) m = Math.min(m, Math.abs(Math.atan2(Math.sin(x.ang - me.ang), Math.cos(x.ang - me.ang))));
    return Math.max(PLAZA + 1.5, Math.min(34, SIDE / Math.max(0.05, Math.sin(m / 2)) + 1.0));
  };
  const zebra = (node: number, other: number) => !narrow(node, other) && !tramPairs.has(`${Math.min(node, other)}-${Math.max(node, other)}`) && (degree.get(node) ?? 0) >= 3 && Math.abs(Math.sin(node * 12.9898 + other * 78.233) * 43758.5453) % 1 < 0.5;
  const ends = new Map<number, { x: number; y: number }>();
  // Klappbrücken: Lücke in der Fahrbahn, wo ein Fährweg unter der Brücke durchführt (drawbridges3d)
  const gaps = roadGaps(map);
  for (const { e, cv } of roads) {
    const len = Math.hypot(cv.b.x - cv.a.x, cv.b.y - cv.a.y) * 1.15;
    const n = Math.max(4, Math.ceil(len / 2.5));
    // Querschnitt (von links nach rechts): Gehwegkante unten, Gehweg, Bordstein, Fahrbahn …
    const cross: [number, number][] = [
      [-SIDE, -0.6], [-SIDE, WALK_Y], [-LANE, WALK_Y], [-LANE, ROAD_Y],
      [LANE, ROAD_Y], [LANE, WALK_Y], [SIDE, WALK_Y], [SIDE, -0.6],
    ];
    // Musterkennung je Querschnittspunkt: Gehweg/Bordstein |e| > LANE
    const tag = [SIDE + 1, -SIDE, -LANE - 0.01, -LANE + 0.001, LANE - 0.001, LANE + 0.01, SIDE, SIDE + 1];
    const zA = zebra(e.a, e.b);
    const zB = zebra(e.b, e.a);
    const oA = Math.min(openLen(e.a, e.b), len * 0.5);
    const oB = Math.min(openLen(e.b, e.a), len * 0.5);
    let prev: number[] | null = null;
    let railPrev: [number, number, number, number, number, number] | null = null;
    // Punktreihen: gleichmäßig, dazu am Beginn des Gehwegs eine Doppelreihe (flach | erhöht) – so steigt
    // der Bordstein mit einer geraden, senkrechten Kante an statt als schräge Zacke
    const steps: { t: number; open: boolean }[] = [];
    const tA = oA / len;
    const tB = 1 - oB / len;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      steps.push({ t, open: t * len < oA || (1 - t) * len < oB });
    }
    if (tA < tB) steps.push({ t: tA, open: true }, { t: tA + 1e-5, open: false }, { t: tB - 1e-5, open: false }, { t: tB, open: true });
    const gp = gaps.get(pairKey(e.a, e.b)) ?? [];
    for (const [g0, g1] of gp) steps.push({ t: g0, open: false }, { t: g1, open: false });
    const inGap = (tm: number) => gp.some(([g0, g1]) => tm > g0 + 1e-7 && tm < g1 - 1e-7);
    let prevT = 0;
    steps.sort((a, b) => a.t - b.t || (a.t < 0.5 ? (a.open ? -1 : 1) : a.open ? 1 : -1));
    for (const { t, open } of steps) {
      const p = at(cv, t);
      const tg = tangentAt(cv, t);
      const tl = Math.hypot(tg.x, tg.y) || 1;
      const nx = -tg.y / tl;
      const ny = tg.x / tl;
      const bridge = geo.inRiver([p.x, p.y], 2);
      // nahe der Kreuzung kein erhöhter Gehweg: dort liegt der Pflasterplatz
      const row = cross.map(([o, h0], k) => {
        const h = open && h0 > 0 ? ROAD_Y : h0;
        const x = p.x + nx * o;
        const z = p.y + ny * o;
        const base = hf(x, z) + lift;
        // Brücke: Seitenwangen reichen tiefer ins Wasser
        const y = h < 0 ? base + h - (bridge ? 1.5 : 0) : base + h;
        // Abstand zur Kreuzung (nur an Einmündungen mit Zebrastreifen, sonst „weit weg“)
        // (gezählt ab dem gewöhnlichen Übergang: Zebrastreifen liegen immer kurz hinter dem flachen Stück)
        const al = t < 0.5 ? (zA ? t * len - (oA - PLAZA - 1.5) : 999) : zB ? (1 - t) * len - (oB - PLAZA - 1.5) : 999;
        return vert(x, y, z, open && h0 > 0 ? 0 : tag[k], al);
      });
      const gapped = prev !== null && inGap((prevT + t) / 2);
      if (prev && !gapped) for (let k = 0; k < row.length - 1; k++) quad(prev[k], row[k], row[k + 1], prev[k + 1]);
      // Stirnseite der Fahrbahn an der Lücke schließen (Querschnitt als Fläche)
      if (gp.some(([g0, g1]) => Math.abs(t - g0) < 1e-9 || Math.abs(t - g1) < 1e-9)) {
        for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [0, 3, 7], [3, 4, 7], [4, 5, 7], [5, 6, 7]]) idx.push(row[a], row[b], row[c]);
      }
      prevT = t;
      prev = row;
      // Brüstung auf Brücken: zwei Linien auf den Gehwegkanten
      if (bridge) {
        const l = [p.x - nx * SIDE, hf(p.x - nx * SIDE, p.y - ny * SIDE) + lift + WALK_Y, p.y - ny * SIDE] as const;
        const r = [p.x + nx * SIDE, hf(p.x + nx * SIDE, p.y + ny * SIDE) + lift + WALK_Y, p.y + ny * SIDE] as const;
        const cur: [number, number, number, number, number, number] = [...l, ...r];
        if (railPrev && !gapped) rails.push(...railPrev, ...cur);
        railPrev = cur;
      } else {
        railPrev = null;
      }
    }
    ends.set(e.a, cv.a);
    ends.set(e.b, cv.b);
  }

  // Kreuzungen: runde Pflasterfläche, damit die Fahrbahnen ohne Lücke ineinander laufen
  for (const [, c] of ends) {
    const y = hf(c.x, c.y) + lift + ROAD_Y + 0.02;
    const center = vert(c.x, y, c.y, 0);
    const k = 28;
    const ring: number[] = [];
    for (let j = 0; j < k; j++) {
      const a = (j / k) * Math.PI * 2;
      const x = c.x + Math.cos(a) * PLAZA;
      const z = c.y + Math.sin(a) * PLAZA;
      ring.push(vert(x, hf(x, z) + lift + ROAD_Y + 0.02, z, 0));
    }
    for (let j = 0; j < k; j++) idx.push(center, ring[(j + 1) % k], ring[j]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
  g.setAttribute('aPave', new THREE.Float32BufferAttribute(pave, 1));
  g.setAttribute('aWalk', new THREE.Float32BufferAttribute(walk, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  const wet = { uWet: { value: 0 }, uDayLight: { value: 1 } };
  roadShader(mat, { uGround: { value: ground }, uMapSize: { value: new THREE.Vector2(map.width, map.height) }, uAo: { value: ao ?? noShade() }, ...wet });
  // die Szene stellt Nässe und Tageslicht über diese Werte ein (scene3d.applyDaytime)
  mat.userData.wet = wet;
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'ground-roads';
  mesh.receiveShadow = true;
  const out: THREE.Object3D[] = [mesh];

  // Brüstungen als niedrige Mauern
  if (rails.length) {
    const rp: number[] = [];
    const H = 1.1;
    const W = 0.35;
    for (let i = 0; i < rails.length; i += 12) {
      for (const side of [0, 3]) {
        const ax = rails[i + side], ay = rails[i + side + 1], az = rails[i + side + 2];
        const bx = rails[i + 6 + side], by = rails[i + 6 + side + 1], bz = rails[i + 6 + side + 2];
        // Mauer: Vorder-, Rückseite, Deckel (Breite quer zur Fahrtrichtung)
        const dx = bx - ax, dz = bz - az;
        const l = Math.hypot(dx, dz) || 1;
        const ox = (-dz / l) * W, oz = (dx / l) * W;
        const A = [ax - ox, ay, az - oz], B = [bx - ox, by, bz - oz], C = [bx + ox, by, bz + oz], D = [ax + ox, ay, az + oz];
        const up = (p: number[]) => [p[0], p[1] + H, p[2]];
        const faces = [[A, B, up(B), up(A)], [C, D, up(D), up(C)], [up(A), up(B), up(C), up(D)]];
        for (const f of faces) rp.push(...f[0], ...f[1], ...f[2], ...f[0], ...f[2], ...f[3]);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: PARAPET, side: THREE.DoubleSide }));
    rm.castShadow = true;
    rm.receiveShadow = true;
    out.push(rm);
  }
  return out;
}

/** Pflaster, Rinnstein, Bordstein und Gehwegplatten im Shader; Beschriftungen aus dem Bodenbild. */
function roadShader(mat: THREE.MeshLambertMaterial, u: RoadUniforms) {
  const c = (hex: string) => {
    const k = new THREE.Color(hex);
    return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`;
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEdge;\nattribute float aAlong;\nattribute float aPave;\nattribute vec2 aWalk;\nvarying float vEdge;\nvarying float vAlong;\nvarying float vPave;\nvarying vec2 vWalk;\nvarying vec2 vRoadXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPave = aPave;\nvWalk = aWalk;\nvEdge = aEdge;\nvAlong = aAlong;\nvRoadXZ = transformed.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEdge;\nvarying float vAlong;\nvarying float vPave;\nvarying vec2 vWalk;\nvarying vec2 vRoadXZ;\nuniform sampler2D uGround;\nuniform vec2 uMapSize;\nuniform sampler2D uAo;\nuniform float uWet;\nuniform float uDayLight;\nfloat roadPud = 0.0;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float ae = abs(vEdge);
  vec3 col;
  if (ae > ${(SIDE + 0.5).toFixed(2)}) {
    // Seitenwange (Mauerwerk)
    col = ${c(CURB)} * 0.92;
  } else if (ae > ${(LANE + 0.005).toFixed(3)}) {
    // Gehweg: große Platten; am Rand zur Fahrbahn der Bordstein
    vec2 sp = vRoadXZ / 1.6;
    vec2 sf = fract(sp);
    vec2 se = min(sf, 1.0 - sf);
    float near = 1.0 - smoothstep(0.15, 0.45, length(fwidth(sp)));
    float joint = (1.0 - smoothstep(0.02, 0.07, min(se.x, se.y))) * near;
    float tone = fract(sin(dot(floor(sp), vec2(41.3, 17.9))) * 9631.7);
    col = ${c(WALK)} * (1.0 - joint * 0.16 - tone * 0.05 * near);
    // Viertelcharakter: Grenzen per grobem Rauschen ausgefranst wie beim Straßenbelag
    float wn = fract(sin(dot(floor(vRoadXZ / 5.0), vec2(91.7, 23.3))) * 5371.3);
    float mos = smoothstep(0.45, 0.55, vWalk.x + (wn - 0.5) * 0.35);
    float grv = smoothstep(0.35, 0.45, vWalk.y + (wn - 0.5) * 0.35);
    if (mos > 0.001) {
      // Kleinpflaster: kleine, etwas dunklere Würfelsteine in versetzten Reihen
      vec2 mp = vRoadXZ * vec2(2.6, 3.2);
      mp.x += mod(floor(mp.y), 2.0) * 0.5;
      vec2 mf = fract(mp);
      vec2 me = min(mf, 1.0 - mf);
      float mnear = 1.0 - smoothstep(0.2, 0.55, length(fwidth(mp)));
      float mseam = (1.0 - smoothstep(0.06, 0.18, min(me.x, me.y))) * mnear;
      float mtone = fract(sin(dot(floor(mp), vec2(12.9898, 78.233))) * 43758.5453);
      vec3 mc = ${c(MOSAIC_HEX)} * (0.95 - mseam * 0.18 + (mtone - 0.5) * 0.12 * mnear);
      col = mix(col, mc, mos);
    }
    if (grv > 0.001) {
      // Kies-/Sandweg: kein Fugenbild, feines Korn und ein paar dunklere Steinchen
      vec2 kq = vRoadXZ * 5.0;
      float knear = 1.0 - smoothstep(0.3, 0.8, length(fwidth(kq)));
      float k1 = fract(sin(dot(floor(kq), vec2(12.9898, 78.233))) * 43758.5453);
      float k2 = step(0.93, fract(sin(dot(floor(kq * 0.6), vec2(39.3, 11.1))) * 7919.7));
      vec3 gc = ${c(GRAVEL_HEX)} * (0.95 + (k1 - 0.5) * 0.18 * knear - k2 * 0.2 * knear);
      col = mix(col, gc, grv);
    }
    col = mix(col, ${c(CURB)}, 1.0 - smoothstep(${(LANE + 0.35).toFixed(2)}, ${(LANE + 0.45).toFixed(2)}, ae));
  } else {
    // Kopfsteinpflaster in versetzten Reihen, jeder Stein etwas anders, Fugen dunkler
    vec2 cp = vRoadXZ * vec2(1.25, 1.7);
    cp.x += mod(floor(cp.y), 2.0) * 0.5;
    vec2 cf = fract(cp);
    vec2 ce = min(cf, 1.0 - cf);
    float near = 1.0 - smoothstep(0.18, 0.5, length(fwidth(cp)));
    float seam = (1.0 - smoothstep(0.05, 0.16, min(ce.x, ce.y))) * near;
    float stone = fract(sin(dot(floor(cp), vec2(12.9898, 78.233))) * 43758.5453);
    // leicht gewölbte Steine: Mitte heller
    float dome = (1.0 - length(cf - 0.5) * 1.2) * near;
    col = ${c(ROAD)} * (0.94 - seam * 0.2 + stone * 0.08 * near + dome * 0.05);
    // Rinnstein: zum Bordstein hin dunkler
    col *= 1.0 - 0.14 * smoothstep(${(LANE - 0.9).toFixed(2)}, ${(LANE - 0.1).toFixed(2)}, ae);
    // Fahrspuren: aus der Ferne ein Hauch dunkler in der Mitte (abgefahren)
    col *= 1.0 - 0.04 * (1.0 - smoothstep(0.0, 2.5, abs(ae - 2.4)));
    // Asphalt statt Pflaster (Neubau, Wohnviertel …): Grenze ausgefranst wie bei echten Ausbesserungen,
    // feines Korn, Flickstellen, Reifenspuren; am Bordstein bleibt ein schmaler Pflaster-Rinnstein
    {
      vec2 aq = vRoadXZ * 0.07;
      vec2 ai = floor(aq);
      vec2 af = fract(aq);
      af = af * af * (3.0 - 2.0 * af);
      float a00 = fract(sin(dot(ai, vec2(269.5, 183.3))) * 43758.5453);
      float a10 = fract(sin(dot(ai + vec2(1.0, 0.0), vec2(269.5, 183.3))) * 43758.5453);
      float a01 = fract(sin(dot(ai + vec2(0.0, 1.0), vec2(269.5, 183.3))) * 43758.5453);
      float a11 = fract(sin(dot(ai + vec2(1.0, 1.0), vec2(269.5, 183.3))) * 43758.5453);
      float n0 = mix(mix(a00, a10, af.x), mix(a01, a11, af.x), af.y);
      float asph = smoothstep(0.42, 0.5, vPave + (n0 - 0.5) * 0.5) * (1.0 - smoothstep(${(LANE - 0.75).toFixed(2)}, ${(LANE - 0.6).toFixed(2)}, ae));
      if (asph > 0.001) {
        vec2 gq = vRoadXZ * 9.0;
        float grain = fract(sin(dot(floor(gq), vec2(12.9898, 78.233))) * 43758.5453) * (1.0 - smoothstep(0.3, 0.8, length(fwidth(gq))));
        vec3 ac = ${c(ASPHALT)} * (0.96 + grain * 0.07);
        // Flickstellen: rechteckige, etwas dunklere Felder
        vec2 pc = floor(vRoadXZ / vec2(6.0, 4.0));
        ac *= 1.0 - step(0.86, fract(sin(dot(pc, vec2(7.13, 3.71))) * 2941.3)) * 0.07;
        // Reifenspuren: zwei leicht dunklere Bänder je Fahrspur
        ac *= 1.0 - 0.05 * (1.0 - smoothstep(0.2, 0.7, abs(ae - 1.6))) - 0.05 * (1.0 - smoothstep(0.2, 0.7, abs(ae - 3.4)));
        col = mix(col, ac, asph);
      }
    }
    // Zebrastreifen kurz vor der Kreuzung: Balken in Fahrtrichtung, quer über die Fahrbahn verteilt.
    // Erst hinter dem Übergang zum Kreuzungsplatz (dort ist der Querschnitt abgeflacht und vEdge
    // zwischen den Punktreihen verzerrt – die Balken knickten zu Winkeln); Kanten geglättet.
    float zw = max(fwidth(vAlong), 1e-3) * 0.75;
    float zb = smoothstep(${ZEBRA_FROM.toFixed(1)} - zw, ${ZEBRA_FROM.toFixed(1)} + zw, vAlong) * (1.0 - smoothstep(${ZEBRA_TO.toFixed(1)} - zw, ${ZEBRA_TO.toFixed(1)} + zw, vAlong));
    float zu = (vEdge + ${LANE.toFixed(1)}) / 1.25 + 0.25;
    float zs = max(fwidth(zu), 1e-3) * 0.75;
    float stripe = (1.0 - smoothstep(0.25 - zs, 0.25 + zs, abs(fract(zu) - 0.75))) * (1.0 - smoothstep(${(LANE - 0.55).toFixed(2)}, ${(LANE - 0.45).toFixed(2)}, ae));
    col = mix(col, vec3(0.93, 0.92, 0.88) * (0.95 + stone * 0.05), zb * stripe * 0.92);
    // Gullydeckel: hier und da am Rinnstein ein dunkles Gitter
    vec2 gc = floor(vRoadXZ / 7.0);
    vec2 gp = (gc + vec2(fract(sin(dot(gc, vec2(3.1, 7.7))) * 437.5), fract(sin(dot(gc, vec2(5.3, 1.9))) * 911.3))) * 7.0;
    vec2 gq = abs(vRoadXZ - gp);
    float grate = step(max(gq.x, gq.y), 0.42) * step(${(LANE - 0.95).toFixed(2)}, ae) * step(ae, ${(LANE - 0.2).toFixed(2)}) * near;
    float bars = step(0.45, fract((vRoadXZ.x + vRoadXZ.y) * 3.2));
    col = mix(col, vec3(0.22, 0.21, 0.2) * (0.75 + 0.35 * bars), grate);
    // Straßennamen und Beschriftungen aus dem Bodenbild
    vec2 guv = vec2(vRoadXZ.x / uMapSize.x, 1.0 - vRoadXZ.y / uMapSize.y);
    vec3 tex = texture2D(uGround, guv).rgb;
    float l = dot(tex, vec3(0.3, 0.59, 0.11));
    float ink = 1.0 - smoothstep(0.55, 0.78, l);
    col = mix(col, tex * 0.9, ink * (1.0 - smoothstep(${(LANE - 1.2).toFixed(2)}, ${(LANE - 0.4).toFixed(2)}, ae)));
  }
  // Kontaktschatten an Hauskanten und unter Bäumen (etwas schwächer als auf dem Boden)
  col *= mix(vec3(1.0), texture2D(uAo, vec2(vRoadXZ.x / uMapSize.x, 1.0 - vRoadXZ.y / uMapSize.y)).rgb, 0.8);
  // Nässe: Pflaster und Platten dunkler; in Mulden (Rauschen) Pfützen, fast schwarz und glänzend
  if (uWet > 0.001) {
    vec2 pq = vRoadXZ * 0.11;
    vec2 pi = floor(pq);
    vec2 pf = fract(pq);
    pf = pf * pf * (3.0 - 2.0 * pf);
    float h00 = fract(sin(dot(pi, vec2(127.1, 311.7))) * 43758.5453);
    float h10 = fract(sin(dot(pi + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
    float h01 = fract(sin(dot(pi + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float h11 = fract(sin(dot(pi + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float pn = mix(mix(h00, h10, pf.x), mix(h01, h11, pf.x), pf.y);
    // Pfützen eher in der Fahrbahn und am Rinnstein als auf dem Gehweg
    float lane = 1.0 - step(5.005, abs(vEdge)) * 0.6;
    roadPud = smoothstep(0.66, 0.74, pn) * uWet * lane;
    col *= mix(1.0, 0.7, uWet);
    col = mix(col, col * 0.35, roadPud);
  }
  diffuseColor.rgb *= col;
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Pfützen und nasses Pflaster spiegeln den Himmel (flacher Blick = stärker)
{
  float facing = abs(dot(normalize(vViewPosition), normal));
  float fres = pow(1.0 - facing, 2.0);
  outgoingLight += (roadPud * 0.6 + uWet * 0.1) * (0.15 + 0.85 * fres) * vec3(0.58, 0.62, 0.66) * uDayLight;
}
#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'roads';
  mat.needsUpdate = true;
}
