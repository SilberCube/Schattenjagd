/** Häuser der Modellstadt als ein zusammengefasster Körper (Wände, Dächer, Feinmuster im Shader). */
import * as THREE from 'three';
import type { CityBox } from './cityGenerator';
import { inkHex } from './inkStyle';
import type { LaundryPiece } from './laundry3d';
import type { HeightFn } from './terrain3d';
import { HOUSE_SCALE, footing, hash, storeys } from './houseBase3d';
import { rowUnits, type WindowSlot, wallWindows } from './windows3d';

type V3 = [number, number, number];

/** Sammelt Dreiecke mit Farbe; dreht jede Fläche so, dass sie nach außen zeigt. */
class Builder {
  pos: number[] = [];
  col: number[] = [];
  /** Oberflächenart je Ecke (für das Feinmuster der Häuser, siehe SURF) */
  surf: number[] = [];
  /** Oberflächenart der nächsten Flächen */
  kind = 0;
  private c = new THREE.Color();

  tri(a: V3, b: V3, c: V3, color: string, out: V3) {
    this.triC(a, b, c, color, color, color, out);
  }

  /** Dreieck mit eigener Farbe je Ecke (für Verläufe, z. B. dunklere Hausfüße). */
  triC(a: V3, b: V3, c: V3, ca: string, cb: string, cc: string, out: V3) {
    // Normale (b-a)×(c-a) muss in Richtung `out` zeigen, sonst Reihenfolge tauschen
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const pts: [V3, string][] = nx * out[0] + ny * out[1] + nz * out[2] >= 0 ? [[a, ca], [b, cb], [c, cc]] : [[a, ca], [c, cc], [b, cb]];
    for (const [p, col] of pts) {
      this.c.set(col);
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.surf.push(this.kind);
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: string, out: V3) {
    this.tri(a, b, c, color, out);
    this.tri(a, c, d, color, out);
  }

  /** Viereck mit Verlauf: a, b unten in `low`, c, d oben in `high`. */
  quadV(a: V3, b: V3, c: V3, d: V3, low: string, high: string, out: V3) {
    this.triC(a, b, c, low, low, high, out);
    this.triC(a, c, d, low, high, high, out);
  }

  mesh(material: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.surf.some((k) => k)) g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 1));
    g.computeVertexNormals();
    return new THREE.Mesh(g, material);
  }
}

const shadeHex = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return '#' + c.getHexString();
};



const BRICK = inkHex('#9a5440', 0.45);
/** Oberflächenarten der Häuser – der Shader legt je Art ein feines Muster darüber */
const SURF = { none: 0, plaster: 1, brick: 2, tiles: 3, flat: 4, stone: 5, glass: 6 } as const;
/** 0 = Tag … 1 = Nacht: Glas in den Häusern selbst (Eckerker) leuchtet wie die Wandfenster */
export const houseNight = { value: 0 };
export const BRICK_WALLS = new Set(['#d9a98a', '#e3b99b', '#cf9b7c', '#c98f72']);
/** Putzfarben des Stadtplans (alle fast gleich hell-beige) … */
export const PLASTER_WALLS = new Set(['#f0e2c6', '#e8d6b6', '#f4ead6', '#e2cfae', '#ecdcc0']);
/** … werden in 3D zu echten Putztönen: Kalkweiß, Creme, Ocker, Lachs, Salbei, Taubenblau, Sandstein */
/** Altstadt-Fachwerk: Gebälk, helle Gefache, rote Ziegel */
const TIMBER = '#4a3326';
const INFILL = ['#f2ead9', '#efe3c8', '#f4ecdc', '#eadbb8', '#f0e0c4', '#e9d9bf'];
const OLD_ROOFS = ['#8f4a36', '#9a5540', '#7f4636', '#8a5a44', '#744538', '#94503a'];
/** Speicher: Schieferdächer, Ladeluken aus Holz */
const SLATE = ['#4d5257', '#565b60', '#474a4f', '#5b5a58'];
/** Gründächer (Sedum, moosig) */
const GREEN_ROOFS = ['#5f7440', '#6b7a45', '#566a3a', '#77804a'];
/** Holzdecks der Dachterrassen */
const DECK = ['#9a7552', '#8a6a4b', '#a88560', '#7d6550'];
/** Geländer der Dachterrassen (Metall dunkel bis hell) */
const RAILS = ['#3c4146', '#5a5f63', '#7d8488'];
/** Sonnenschirme */
const PARASOLS = ['#c8553d', '#e8dcc0', '#3d6f8c', '#d9a441', '#5d7d4a'];
/** Andere Ziegeltöne für einen Teil der neueren Satteldächer: engobiert dunkelbraun, hellrot, anthrazit, braun */
const TILE_ALT = ['#5e3a2e', '#a65a3c', '#45484b', '#7d5a44', '#94452f'];
const LUKE = ['#5d6e4f', '#6e5139', '#506170'];
/** Gründerzeit: Sandstein, Ocker, Graugrün, Altrosa, Steingrau, Creme – Stuck jeweils heller */
const GZ_WALLS = ['#dcc7a0', '#d6bb88', '#c9ccb6', '#dcbfab', '#cfc8ba', '#e4d6ba', '#cdb58f', '#c6c0b0'];
/** Neubau: helle, kühle Fassaden, je Haus eine Akzentfarbe für die Brüstungsfelder */
const NEU_WALLS = ['#eef0ec', '#e9e6de', '#e1e6e8', '#f0ebe1', '#e6e9e2'];
const NEU_ACCENT = ['#c98a6c', '#6d9a9a', '#d6b46a', '#8798b4', '#9bb07e', '#bf7b72'];
const PLASTER_3D = ['#f1ebdf', '#efe4cc', '#ead7ac', '#e7cd96', '#ecd2bc', '#e4bea2', '#d9dcc6', '#cfd6d2', '#dcd6c8', '#e6dcc0', '#f0dcb4', '#d8c7a6'];

/**
 * Feinmuster der Häuser aus Weltkoordinaten: Dachziegel in versetzten Reihen, Backstein mit
 * Fugen, Quader am Sockel, leicht fleckiger Putz, Kies auf Flachdächern. Aus der Ferne blendet
 * es aus (fwidth), damit nichts flimmert.
 */
function houseDetail(mat: THREE.MeshLambertMaterial) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHouseNight = houseNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf;\nvarying float vSurf;\nvarying vec3 vHousePos;\nvarying vec3 vHouseN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;\nvHousePos = transformed;\nvHouseN = objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vSurf;
varying vec3 vHousePos;
varying vec3 vHouseN;
uniform float uHouseNight;
float hGlow = 0.0;
float hRnd(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
// versetzte Steinreihen: x = Fuge (0 in der Fuge, 1 im Stein), y = Zufallston des Steins, z = Lage in der Reihe (0 unten … 1 oben)
vec3 hCourse(vec2 uv, float seam) {
  float row = floor(uv.y);
  uv.x += mod(row, 2.0) * 0.5;
  vec2 cell = floor(uv);
  vec2 f = fract(uv);
  vec2 w = fwidth(uv) * 1.2 + seam;
  float m = smoothstep(0.0, w.x, f.x) * smoothstep(0.0, w.x, 1.0 - f.x) * smoothstep(0.0, w.y, f.y) * smoothstep(0.0, w.y, 1.0 - f.y);
  return vec3(m, hRnd(cell), f.y);
}
// weiches Rauschen (für Moos und Schlieren)
float hNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hRnd(i), hRnd(i + vec2(1.0, 0.0)), f.x), mix(hRnd(i + vec2(0.0, 1.0)), hRnd(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 n = normalize(vHouseN);
  vec2 hz = vec2(-n.z, n.x);
  float hl = length(hz);
  vec2 tang = hl > 0.01 ? hz / hl : vec2(1.0, 0.0);
  float along = dot(vHousePos.xz, tang);
  int surf = int(vSurf + 0.5);
  float k = 1.0;
  if (surf == 3) {
    // Dachziegel: Reihen parallel zur Traufe, unten an jeder Reihe der Schatten der Überlappung
    vec2 uv = vec2(along * 1.5, vHousePos.y * 2.4);
    float fade = 1.0 - smoothstep(0.35, 0.9, length(fwidth(uv)));
    vec3 c = hCourse(uv, 0.03);
    float t = mix(0.8, 1.05, smoothstep(0.0, 0.45, c.z)) * mix(0.9, 1.0, c.x) * (0.94 + c.y * 0.12);
    k = mix(1.0, t, fade);
    // Patina: Moos und Flechten in Flecken, auf manchen Dächern mehr (je Stadtstück), olivgrün
    float age = hNoise(vHousePos.xz * 0.035);
    float moss = smoothstep(0.55, 0.85, hNoise(vHousePos.xz * 0.45 + vHousePos.y * 0.3) * 0.6 + hNoise(vHousePos.xz * 1.7) * 0.4) * smoothstep(0.35, 0.8, age);
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.4, 0.22) * (0.7 + lum * 0.6), moss * 0.45);
  } else if (surf == 2) {
    // Backstein mit hellen Fugen
    vec2 uv = vec2(along * 1.25, vHousePos.y * 2.7);
    float fade = 1.0 - smoothstep(0.35, 0.9, length(fwidth(uv)));
    vec3 c = hCourse(uv, 0.07);
    float t = mix(1.22, 0.9 + c.y * 0.16, c.x);
    k = mix(1.0, t, fade);
  } else if (surf == 5) {
    // Sockelquader
    vec2 uv = vec2(along * 0.85, vHousePos.y * 1.6);
    float fade = 1.0 - smoothstep(0.35, 0.9, length(fwidth(uv)));
    vec3 c = hCourse(uv, 0.04);
    k = mix(1.0, mix(0.82, 0.95 + c.y * 0.1, c.x), fade);
  } else if (surf == 1) {
    // Putz: große weiche Flecken und feines Korn
    vec2 uv = vec2(along, vHousePos.y);
    float big = hRnd(floor(uv * 0.35)) * 0.5 + hRnd(floor(uv * 0.35 + 0.5)) * 0.5;
    float fine = hRnd(floor(uv * 9.0));
    float fade = 1.0 - smoothstep(0.4, 1.0, length(fwidth(uv * 9.0)));
    k = 0.975 + big * 0.04 + (fine - 0.5) * 0.05 * fade;
    // Regenschlieren: schmale, nach unten auslaufende dunkle Streifen (je Geschoss neu ansetzend)
    float col = hNoise(vec2(along * 1.3, 0.0)) * 0.7 + hNoise(vec2(along * 4.1, 3.0)) * 0.3;
    float seg = fract((vHousePos.y - 0.8) / 4.2);
    float streak = smoothstep(0.62, 0.9, col) * seg * smoothstep(0.0, 0.15, seg) * (1.0 - smoothstep(0.5, 1.2, length(fwidth(vec2(along * 4.1, vHousePos.y)))));
    k *= 1.0 - streak * 0.1;
  } else if (surf == 6) {
    // Glas: nachts brennt in gut der Hälfte der Zimmer Licht (je Geschoss und Erker), warm in Tönen
    vec2 cell = vec2(floor(vHousePos.y / 3.2), dot(floor(vHousePos.xz / 6.0), vec2(1.0, 7.0)));
    float h1 = hRnd(cell + 3.1);
    float h2 = hRnd(cell + 17.7);
    hGlow = step(0.08 + h1 * 0.85, uHouseNight) * step(h2, 0.62);
    diffuseColor.rgb *= 1.0 - hGlow;
  } else if (surf == 4) {
    // Kies auf dem Flachdach
    vec2 uv = vHousePos.xz * 3.0;
    float fade = 1.0 - smoothstep(0.4, 1.0, length(fwidth(uv)));
    k = 1.0 + (hRnd(floor(uv)) - 0.5) * 0.12 * fade;
  }
  diffuseColor.rgb *= k;
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += mix(vec3(1.0, 0.85, 0.54), vec3(1.0, 0.7, 0.35), hRnd(vHousePos.xz)) * hGlow * 0.95;`,
      );
  };
  mat.customProgramCacheKey = () => 'houses';
}
const SOOT = '#3a322c';
/** Höhe des Sockels über dem Boden */
const PLINTH = 1.1;
/** Dachüberstand an Traufe und Giebel */
export const EAVE = 0.7;

/**
 * Alle Häuser als ein Körper (ein Zeichenaufruf). Mit Sockel, Gesimsen zwischen den Geschossen,
 * Dachüberstand samt Untersicht, Schornsteinen auf manchen Satteldächern und Dachaufbauten auf
 * großen Flachdächern. Der Hausfuß ist etwas dunkler – als läge dort der Schatten der Nachbarn.
 * Gibt zusätzlich die Schornsteinköpfe zurück, aus denen es raucht.
 */
/** Ist das Haus ein Altstadt-Fachwerkhaus? (nur verputzte Satteldachhäuser) */
export const isOld = (box: CityBox, i: number, oldTown: (i: number) => boolean) => PLASTER_WALLS.has(box.roof.wall) && box.roof.kind === 'pitched' && oldTown(i);
/** Wandfarbe eines Hauses in 3D */
export function houseWall(box: CityBox, i: number, old: boolean): string {
  if (old) return shadeHex(INFILL[Math.floor(hash(i + 29) * INFILL.length)], 0.92);
  if (box.look === 'neubau') return shadeHex(NEU_WALLS[Math.floor(hash(i + 37) * NEU_WALLS.length)], 0.95);
  if (box.look === 'gruenderzeit') return shadeHex(GZ_WALLS[Math.floor(hash(i + 31) * GZ_WALLS.length)], 0.9 + hash(i + 33) * 0.08);
  return PLASTER_WALLS.has(box.roof.wall) ? shadeHex(PLASTER_3D[Math.floor(hash(i + 29) * PLASTER_3D.length)], 0.9) : inkHex(box.roof.wall, 0.45);
}
/** Dachfarbe eines Hauses in 3D (leicht unterschiedlich getönt) */
export function houseRoof(box: CityBox, i: number, old: boolean): string {
  if (box.look === 'speicher' || (box.look === 'villa' && hash(i + 47) < 0.45)) return shadeHex(SLATE[Math.floor(hash(i + 43) * SLATE.length)], 0.92 + hash(i + 17) * 0.14);
  if (old) return shadeHex(OLD_ROOFS[Math.floor(hash(i + 41) * OLD_ROOFS.length)], 0.9 + hash(i + 17) * 0.16);
  // ein Teil der Dächer mit anderer Eindeckung, damit die Dachlandschaft gewachsen wirkt
  if (box.roof.kind === 'pitched' && hash(i + 191) < 0.22) return shadeHex(TILE_ALT[Math.floor(hash(i + 193) * TILE_ALT.length)], 0.92 + hash(i + 17) * 0.14);
  return shadeHex(inkHex(box.roof.color, 0.45), 0.94 + hash(i + 17) * 0.12);
}
/** Firsthöhe über der Traufe (Altstadt: steile Giebel in leicht verschiedenen Höhen) */
export function roofRise(box: CityBox, i: number, old: boolean): number {
  return Math.min(box.w, box.d) * (old ? 0.56 + hash(i + 53) * 0.14 : 0.42);
}

export function buildingsMesh(boxes: CityBox[], hf: HeightFn, oldTown: (i: number) => boolean = () => false): { mesh: THREE.Mesh; smoke: THREE.Vector3[]; wallLamps: THREE.Vector3[]; laundry: LaundryPiece[] } {
  const b = new Builder();
  const smoke: THREE.Vector3[] = [];
  /** Glasmitte der Wandlaternen neben den Haustüren (leuchten nachts mit den Straßenlaternen) */
  const wallLamps: THREE.Vector3[] = [];
  const laundry: LaundryPiece[] = [];
  const UP: V3 = [0, 1, 0];
  const DOWN: V3 = [0, -1, 0];
  /** Liegt der Punkt in einem anderen (gedrehten) Hauskörper? */
  const insideHouse = (px: number, pz: number, self: number) =>
    boxes.some((o, j) => {
      if (j === self) return false;
      const dx = px - o.cx;
      const dz = pz - o.cy;
      if (Math.abs(dx) > o.w + o.d || Math.abs(dz) > o.w + o.d) return false;
      const c = Math.cos(o.ang);
      const s = Math.sin(o.ang);
      return Math.abs(dx * c + dz * s) <= o.w / 2 + 0.5 && Math.abs(-dx * s + dz * c) <= o.d / 2 + 0.5;
    });
  /** Ecke (0–3 wie in wallWindows) mit freiem Blick nach außen, sonst -1: Eckhaus an einer Kreuzung */
  const freeCorner = (box: CityBox, i: number): number => {
    const c = Math.cos(box.ang);
    const s = Math.sin(box.ang);
    const W = (u: number, v: number): [number, number] => [box.cx + u * c - v * s, box.cy + u * s + v * c];
    // nur die beiden Ecken der Türwand: die Straßenseite (Türwand wie in wallWindows)
    const long = box.w >= box.d ? [0, 2] : [1, 3];
    const doorWall = long[Math.sin(box.cx * 3.1 + box.cy * 1.7) > 0 ? 0 : 1];
    const start = hash(i + 127) < 0.5 ? 0 : 1;
    for (let n = 0; n < 2; n++) {
      const k = (doorWall + ((start + n) % 2)) % 4;
      const su = k === 1 || k === 2 ? 1 : -1;
      const sv = k >= 2 ? 1 : -1;
      const u = su * box.w / 2;
      const v = sv * box.d / 2;
      const probes: [number, number][] = [];
      for (const t of [2, 4.5, 7, 9.5]) {
        probes.push([u + su * t * 0.71, v + sv * t * 0.71]);
        probes.push([u + su * t, v - sv * 1.5]);
        probes.push([u - su * 1.5, v + sv * t]);
      }
      if (probes.every(([pu, pv]) => !insideHouse(...W(pu, pv), i))) return k;
    }
    return -1;
  };
  boxes.forEach((box, i) => {
    const H = box.H * HOUSE_SCALE;
    /**
     * Dachterrasse auf einem Flachdach: Holzdeck auf einer Hälfte, Geländer rundum,
     * Pflanzkübel mit Grün und ein Sonnenschirm. Alles im Häuserkörper (kein eigener Zeichenaufruf).
     */
    const roofTerrace = (i: number, hw: number, hd: number, y: number) => {
      const side = hash(i + 161) < 0.5 ? -1 : 1;
      const alongU = hw >= hd;
      // Deck: halbe Dachfläche auf der längeren Achse
      const du = alongU ? hw * 0.5 - 0.4 : hw - 0.6;
      const dv = alongU ? hd - 0.6 : hd * 0.5 - 0.4;
      const cu = alongU ? side * (hw - du - 0.3) : 0;
      const cv = alongU ? 0 : side * (hd - dv - 0.3);
      lid(0, y + 0.06, DECK[Math.floor(hash(i + 163) * DECK.length)], du, dv, cu, cv);
      // Geländer rundum an der Dachkante, innen und außen sichtbar
      const rail = RAILS[Math.floor(hash(i + 167) * RAILS.length)];
      const e = -0.15;
      const cs: [number, number][] = [[-hw - e, -hd - e], [hw + e, -hd - e], [hw + e, hd + e], [-hw - e, hd + e]];
      for (let k = 0; k < 4; k++) {
        const [u0, v0] = cs[k];
        const [u1, v1] = cs[(k + 1) % 4];
        const n = dir((u0 + u1) / 2, (v0 + v1) / 2);
        // Handlauf und Mittelstab (schmal, von beiden Seiten sichtbar), dazwischen Pfosten
        for (const [y0, y1] of [[0.95, 1.07], [0.5, 0.56]]) {
          const a = P(u0, v0, y + y0), bb = P(u1, v1, y + y0), c = P(u1, v1, y + y1), d = P(u0, v0, y + y1);
          b.quad(a, bb, c, d, rail, n);
          b.quad(a, bb, c, d, shadeHex(rail, 0.85), [-n[0], 0, -n[2]]);
        }
        const len = Math.hypot(u1 - u0, v1 - v0);
        const posts = Math.max(1, Math.round(len / 1.8));
        for (let p = 0; p < posts; p++) {
          const t = p / posts;
          ring(0, y + 0.06, y + 1.07, rail, rail, 0.05, 0.05, u0 + (u1 - u0) * t, v0 + (v1 - v0) * t);
        }
      }
      // Pflanzkübel entlang der Deckkante mit buschigem Grün
      const pots = 2 + Math.floor(hash(i + 169) * 3);
      for (let k = 0; k < pots; k++) {
        const t = (k + 0.5) / pots * 2 - 1;
        const pu = alongU ? cu + side * (du - 0.6) * -1 : cu + t * (du - 0.6);
        const pv = alongU ? cv + t * (dv - 0.6) : cv + side * (dv - 0.6) * -1;
        const s = 0.35 + hash(i + 171 + k) * 0.15;
        ring(0, y + 0.06, y + 0.6, '#7d6a58', '#8a7664', s, s, pu, pv);
        ring(0.12, y + 0.6, y + 1.2 + hash(i + 173 + k) * 0.5, '#4e6d34', '#5f8040', s, s, pu, pv);
        lid(0.12, y + 1.2 + hash(i + 173 + k) * 0.5, '#638643', s, s, pu, pv);
      }
      // Sonnenschirm über der Deckmitte
      if (hash(i + 179) < 0.7) {
        const top = y + 2.6;
        const pole = 0.06;
        ring(0, y + 0.06, top, '#d8d4cc', '#d8d4cc', pole, pole, cu, cv);
        const col = PARASOLS[Math.floor(hash(i + 181) * PARASOLS.length)];
        const R = Math.min(1.7, du, dv);
        const apex = P(cu, cv, top + 0.45);
        for (let k = 0; k < 8; k++) {
          const a0 = (k / 8) * Math.PI * 2;
          const a1 = ((k + 1) / 8) * Math.PI * 2;
          const p0 = P(cu + Math.cos(a0) * R, cv + Math.sin(a0) * R, top);
          const p1 = P(cu + Math.cos(a1) * R, cv + Math.sin(a1) * R, top);
          const am = (a0 + a1) / 2;
          const o = dir(Math.cos(am) * 0.3, Math.sin(am) * 0.3);
          b.tri(p0, p1, apex, shadeHex(col, k % 2 ? 0.94 : 1.04), [o[0], 1, o[2]]);
          b.tri(p0, p1, apex, shadeHex(col, 0.7), DOWN);
        }
      }
    };
    const cos = Math.cos(box.ang);
    const sin = Math.sin(box.ang);
    const { top, low } = footing(box, hf);
    // Punkt in Hauskoordinaten (u längs, v quer), y absolut
    const P = (u: number, v: number, y: number): V3 => [box.cx + u * cos - v * sin, y, box.cy + u * sin + v * cos];
    const dir = (u: number, v: number): V3 => [u * cos - v * sin, 0, u * sin + v * cos];
    const hw = box.w / 2;
    const hd = box.d / 2;
    // Putz in echter Farbe (die Tusche würde alle Töne gleich machen), nur etwas abgedunkelt
    const plaster = PLASTER_WALLS.has(box.roof.wall);
    // Altstadt-Fachwerkhaus: heller Putz zwischen dunklem Gebälk, steiles Dach in Ziegelrot
    const old = plaster && isOld(box, i, oldTown);
    const wall = houseWall(box, i, old);
    // Dächer leicht unterschiedlich getönt, damit die Dachlandschaft nicht wie aus einem Guss wirkt
    const roof = houseRoof(box, i, old);
    const roofTop = top + H;

    /** Senkrechte Flächen rundum (Grundriss um `e` vergrößert), unten `c0`, oben `c1`. */
    const ring = (e: number, y0: number, y1: number, c0: string, c1 = c0, uw = hw, vd = hd, cu = 0, cv = 0) => {
      const cs: [number, number][] = [[-uw - e, -vd - e], [uw + e, -vd - e], [uw + e, vd + e], [-uw - e, vd + e]];
      for (let k = 0; k < 4; k++) {
        const [u0, v0] = cs[k];
        const [u1, v1] = cs[(k + 1) % 4];
        // Wände leicht unterschiedlich hell, damit Kanten auch im Schatten lesbar bleiben
        const s = k % 2 ? 0.94 : 1;
        b.quadV(P(cu + u0, cv + v0, y0), P(cu + u1, cv + v1, y0), P(cu + u1, cv + v1, y1), P(cu + u0, cv + v0, y1), shadeHex(c0, s), shadeHex(c1, s), dir((u0 + u1) / 2, (v0 + v1) / 2));
      }
    };
    const lid = (e: number, y: number, c: string, uw = hw, vd = hd, cu = 0, cv = 0) =>
      b.quad(P(cu - uw - e, cv - vd - e, y), P(cu + uw + e, cv - vd - e, y), P(cu + uw + e, cv + vd + e, y), P(cu - uw - e, cv + vd + e, y), c, UP);

    const brickHouse = BRICK_WALLS.has(box.roof.wall);
    // Sockel aus dunklerem Stein, etwas vorstehend
    b.kind = SURF.stone;
    ring(0.18, low - 1, top + PLINTH, shadeHex(wall, 0.62), shadeHex(wall, 0.72));
    b.kind = SURF.none;
    lid(0.18, top + PLINTH, shadeHex(wall, 0.78));
    // Wand: unten ein Hauch dunkler, nach oben heller
    b.kind = brickHouse ? SURF.brick : SURF.plaster;
    const fade = Math.min(top + 6, roofTop);
    ring(0, top + PLINTH - 0.05, fade, shadeHex(wall, 0.84), wall);
    if (fade < roofTop) ring(0, fade, roofTop, wall);
    // Gesimse zwischen den Geschossen (beim Fachwerkhaus übernimmt das Gebälk)
    b.kind = SURF.none;
    const { rows, cellH } = storeys(H);
    if (box.look === 'neubau') {
      // Neubau: schmale helle Deckenbänder statt Gesimsen, farbige Brüstungsfelder in jeder zweiten Achse
      for (let r = 1; r < rows; r++) {
        const y = top + 0.8 + cellH * r;
        ring(0.07, y - 0.12, y + 0.12, shadeHex(wall, 1.05));
      }
      const accent = NEU_ACCENT[Math.floor(hash(i + 39) * NEU_ACCENT.length)];
      const longWalls = box.w >= box.d ? [0, 2] : [1, 3];
      for (const sl of wallWindows(box, hf)) {
        if (sl.door || sl.row === 0 || sl.col % 2 || !longWalls.includes(sl.wall)) continue;
        const at = (a: number, y: number): V3 => [sl.x + sl.ax * a + sl.nx * 0.03, y, sl.z + sl.az * a + sl.nz * 0.03];
        const half = Math.min(1.6, sl.w * 0.95);
        const y0 = sl.y - cellH * 0.55 + 0.15;
        const y1 = y0 + cellH - 0.3;
        b.quad(at(-half, y0), at(half, y0), at(half, y1), at(-half, y1), shadeHex(accent, 0.92 + hash(i + sl.row) * 0.1), [sl.nx, 0, sl.nz]);
      }
    } else if (!old) {
      for (let r = 1; r < rows; r++) {
        const y = top + 0.8 + cellH * r;
        ring(0.13, y - 0.22, y + 0.22, shadeHex(wall, 0.86));
      }
    } else {
      // Fachwerk: Schwelle/Rähm je Geschoss, Ständer zwischen den Fensterachsen und an den Ecken,
      // Andreaskreuze in den Brüstungen – auf dasselbe Raster wie die Fenster (wallWindows)
      const timber = shadeHex(TIMBER, 0.85 + hash(i + 5) * 0.3);
      const corners: [number, number][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      const first = rows >= 2 ? 1 : 0;
      for (let k = 0; k < 4; k++) {
        const [u0, v0] = corners[k];
        const [u1, v1] = corners[(k + 1) % 4];
        const len = Math.hypot(u1 - u0, v1 - v0);
        const cols = Math.max(1, Math.min(8, Math.floor(len / 3.6)));
        const nu0 = (u0 + u1) / 2;
        const nv0 = (v0 + v1) / 2;
        const nl = Math.hypot(nu0, nv0) || 1;
        const nu = nu0 / nl;
        const nv = nv0 / nl;
        const out = dir(nu, nv);
        // Punkt auf der Wand: s = Weg entlang der Wand, y absolut; knapp vor der Putzfläche
        const W = (s: number, y: number): V3 => P(u0 + ((u1 - u0) * s) / len + nu * 0.05, v0 + ((v1 - v0) * s) / len + nv * 0.05, y);
        const beam = (s0: number, y0: number, s1: number, y1: number, wd: number) => {
          const ds = s1 - s0;
          const dy = y1 - y0;
          const l = Math.hypot(ds, dy) || 1;
          const ps = (-dy / l) * (wd / 2);
          const py = (ds / l) * (wd / 2);
          b.quad(W(s0 - ps, y0 - py), W(s1 - ps, y1 - py), W(s1 + ps, y1 + py), W(s0 + ps, y0 + py), timber, out);
        };
        const wh = Math.min(2.3, cellH * 0.5);
        for (let r = first; r < rows; r++) {
          const yb = r === 0 ? top + PLINTH : top + 0.8 + cellH * r;
          const yt = r === rows - 1 ? roofTop - 0.15 : top + 0.8 + cellH * (r + 1);
          beam(0, yb + 0.16, len, yb + 0.16, 0.32);
          if (r === rows - 1) beam(0, yt - 0.16, len, yt - 0.16, 0.32);
          for (let c = 0; c <= cols; c++) beam((len * c) / cols, yb, (len * c) / cols, yt, 0.3);
          // Brüstung unter den Fenstern: Andreaskreuz zwischen den Ständern
          const sill = top + 0.8 + cellH * (r + 0.55) - wh / 2 - 0.12;
          if (sill - yb > 0.9) {
            for (let c = 0; c < cols; c++) {
              const s0 = (len * c) / cols + 0.25;
              const s1 = (len * (c + 1)) / cols - 0.25;
              beam(s0, yb + 0.3, s1, sill, 0.22);
              beam(s0, sill, s1, yb + 0.3, 0.22);
              beam(s0, sill, s1, sill, 0.22);
            }
          }
        }
      }
    }

    // Altstadt: Nasenschild (Bäcker, Gasthaus, Schmied …) an einem schmiedeeisernen Ausleger neben der Tür
    if (old && hash(i + 111) < 0.35) {
      const sl = wallWindows(box, hf).find((w) => w.door);
      if (sl) {
        const side = hash(i + 113) < 0.5 ? -1 : 1;
        const a0 = side * Math.min(1.5, sl.w * 0.9 + 0.4);
        const at = (o: number, y: number, da = 0): V3 => [sl.x + sl.ax * (a0 + da) + sl.nx * o, y, sl.z + sl.az * (a0 + da) + sl.nz * o];
        const y = sl.y + 1.1;
        const iron = '#26221f';
        const along: V3 = [sl.ax, 0, sl.az];
        const back: V3 = [-sl.ax, 0, -sl.az];
        // Ausleger mit Strebe
        b.quad(at(0, y + 0.95), at(1.35, y + 0.95), at(1.35, y + 1.03), at(0, y + 1.03), iron, along);
        b.quad(at(0, y + 0.95), at(1.35, y + 0.95), at(1.35, y + 1.03), at(0, y + 1.03), iron, back);
        b.quad(at(0, y + 0.35), at(0.9, y + 0.95), at(0.9, y + 1.0), at(0, y + 0.42), iron, along);
        // Schild an zwei Ketten, beidseitig sichtbar, mit dunklem Rand
        const sign = ['#6e2f2a', '#2f5a45', '#b08a3a', '#34465e', '#5b3b28'][Math.floor(hash(i + 117) * 5)];
        for (const n of [along, back]) {
          const d = n === along ? 0.03 : -0.03;
          b.quad(at(0.3, y - 0.05, d), at(1.3, y - 0.05, d), at(1.3, y + 0.75, d), at(0.3, y + 0.75, d), '#1f1b18', n);
          b.quad(at(0.38, y + 0.03, d * 1.6), at(1.22, y + 0.03, d * 1.6), at(1.22, y + 0.67, d * 1.6), at(0.38, y + 0.67, d * 1.6), sign, n);
          b.quad(at(0.55, y + 0.25, d * 2.2), at(1.05, y + 0.25, d * 2.2), at(1.05, y + 0.45, d * 2.2), at(0.55, y + 0.45, d * 2.2), '#d8b25a', n);
          b.quad(at(0.42, y + 0.75), at(0.46, y + 0.75), at(0.46, y + 0.97), at(0.42, y + 0.97), iron, n);
          b.quad(at(1.14, y + 0.75), at(1.18, y + 0.75), at(1.18, y + 0.97), at(1.14, y + 0.97), iron, n);
        }
      }
    }

    // Wandlaterne neben der Haustür (Altstadt und Gründerzeit): schmiedeeiserner Arm, darunter das
    // Gehäuse mit Dach; das Glas selbst kommt zu den Straßenlaternen (nachts leuchtend)
    if ((old && hash(i + 131) < 0.55) || (box.look === 'gruenderzeit' && hash(i + 131) < 0.3)) {
      const sl = wallWindows(box, hf).find((w) => w.door);
      if (sl) {
        // auf der anderen Seite als das Nasenschild
        const sideSign = hash(i + 113) < 0.5 ? -1 : 1;
        const side = old && hash(i + 111) < 0.35 ? -sideSign : hash(i + 133) < 0.5 ? -1 : 1;
        const a0 = side * Math.min(1.25, sl.w * 0.75 + 0.3);
        const at = (o: number, y: number, da = 0): V3 => [sl.x + sl.ax * (a0 + da) + sl.nx * o, y, sl.z + sl.az * (a0 + da) + sl.nz * o];
        const y = sl.y + 1.0;
        const iron = '#24201d';
        const along: V3 = [sl.ax, 0, sl.az];
        const back: V3 = [-sl.ax, 0, -sl.az];
        const out: V3 = [sl.nx, 0, sl.nz];
        // Wandplatte und Arm mit Schnörkel-Strebe
        b.quad(at(0.02, y - 0.3, -0.12), at(0.02, y - 0.3, 0.12), at(0.02, y + 0.5, 0.12), at(0.02, y + 0.5, -0.12), iron, out);
        for (const n of [along, back]) {
          const d = n === along ? 0.03 : -0.03;
          b.quad(at(0, y + 0.42, d), at(0.72, y + 0.42, d), at(0.72, y + 0.48, d), at(0, y + 0.48, d), iron, n);
          b.quad(at(0, y - 0.2, d), at(0.45, y + 0.42, d), at(0.48, y + 0.42, d), at(0, y - 0.12, d), iron, n);
        }
        // Gehäuse: Dach als kleine Pyramide, Boden und Kugel darunter
        const cx = 0.72;
        const hy = y + 0.2;
        const r = 0.24;
        const apex = at(cx, hy + 0.3);
        const cs: [number, number][] = [[-r, -r], [r, -r], [r, r], [-r, r]];
        for (let k = 0; k < 4; k++) {
          const [o0, a0b] = cs[k];
          const [o1, a1b] = cs[(k + 1) % 4];
          const p0 = at(cx + o0, hy, a0b);
          const p1 = at(cx + o1, hy, a1b);
          const mo = (o0 + o1) / 2;
          const ma = (a0b + a1b) / 2;
          b.tri(p0, p1, apex, iron, [sl.nx * mo + sl.ax * ma, 0.6, sl.nz * mo + sl.az * ma]);
        }
        b.quad(at(cx - 0.18, hy - 0.62, -0.18), at(cx + 0.18, hy - 0.62, -0.18), at(cx + 0.18, hy - 0.62, 0.18), at(cx - 0.18, hy - 0.62, 0.18), iron, DOWN);
        const lamp = at(cx, hy - 0.3);
        wallLamps.push(new THREE.Vector3(lamp[0], lamp[1], lamp[2]));
      }
    }

    // Altstadt: Wäscheleine über eine enge Gasse oder einen Hof zum Nachbarhaus, mit bunter Wäsche.
    // Nur wo gegenüber in 3–10 Einheiten wirklich eine Hauswand steht (keine Leine über die Straße).
    if (old && rows >= 2 && hash(i + 141) < 0.5) {
      const slots = wallWindows(box, hf).filter((w) => w.row === 1 && !w.door);
      const start = Math.floor(hash(i + 143) * Math.max(1, slots.length));
      for (let n = 0; n < Math.min(4, slots.length); n++) {
        const sl = slots[(start + n * 3) % slots.length];
        let hit = 0;
        for (let t = 3; t <= 10; t += 0.5) {
          if (insideHouse(sl.x + sl.nx * t, sl.z + sl.nz * t, i)) {
            hit = t - 0.4;
            break;
          }
        }
        if (!hit) continue;
        const y0 = sl.y + sl.h / 2 + 0.25;
        const off = sl.w * 0.9 * (hash(i + 145) < 0.5 ? -1 : 1);
        const P0: V3 = [sl.x + sl.ax * off + sl.nx * 0.05, y0, sl.z + sl.az * off + sl.nz * 0.05];
        const P1: V3 = [sl.x + sl.ax * off + sl.nx * hit, y0 + (hash(i + 147) - 0.5) * 0.8, sl.z + sl.az * off + sl.nz * hit];
        const sag = 0.35 + hit * 0.05;
        const pt = (f: number): V3 => [P0[0] + (P1[0] - P0[0]) * f, P0[1] + (P1[1] - P0[1]) * f - Math.sin(f * Math.PI) * sag, P0[2] + (P1[2] - P0[2]) * f];
        // quer zur Leine schauen die Flächen nach beiden Seiten
        const fa: V3 = [sl.ax, 0, sl.az];
        const fb: V3 = [-sl.ax, 0, -sl.az];
        const across = (p: V3, d: number): V3 => [p[0] + sl.ax * d, p[1], p[2] + sl.az * d];
        const segs = 6;
        for (let k = 0; k < segs; k++) {
          const a = pt(k / segs);
          const c = pt((k + 1) / segs);
          for (const nrm of [fa, fb]) b.quad(a, c, [c[0], c[1] - 0.05, c[2]], [a[0], a[1] - 0.05, a[2]], '#d8d2c4', nrm);
        }
        // Wäschestücke: Hemden, Tücher, Hosen in kräftigen und hellen Farben
        const LAUNDRY = ['#f1ede4', '#c8473b', '#3f6b9a', '#e3c35a', '#f6f3ee', '#6f8f5a', '#d98aa0', '#ffffff'];
        let f = 0.12 + hash(i + 149) * 0.08;
        let k = 0;
        while (f < 0.88) {
          const w = (0.5 + hash(i * 3 + k) * 0.5) / hit;
          const hgt = 0.6 + hash(i * 5 + k) * 0.6;
          const a = pt(f);
          const c = pt(Math.min(0.92, f + w));
          const col = LAUNDRY[Math.floor(hash(i * 7 + k) * LAUNDRY.length)];
          // flattert im Wind: eigene Instanz (laundry3d.ts) statt Teil des Häuserkörpers
          laundry.push({ a: across(a, 0.02), c: across(c, 0.02), h: hgt, nx: sl.ax, nz: sl.az, color: col });
          f += w + (0.06 + hash(i * 11 + k) * 0.12);
          k++;
        }
        break;
      }
    }

    // Gründerzeit: Quaderputz im Erdgeschoss, Fensterfaschen mit Sohlbank, in der Beletage
    // Verdachungen (abwechselnd gerade und als Dreiecksgiebel), kräftiges Kranzgesims.
    // Nur an den Längsseiten – wie bei echten Häusern ist die Straßenfront geschmückt.
    if (box.look === 'gruenderzeit') {
      const trim = shadeHex(wall, 1.14);
      const firstFloor = top + 0.8 + cellH;
      if (rows >= 2) {
        b.kind = SURF.stone;
        ring(0.05, top + PLINTH, firstFloor - 0.22, shadeHex(wall, 0.9), shadeHex(wall, 0.98));
        b.kind = SURF.none;
      }
      const longWalls = box.w >= box.d ? [0, 2] : [1, 3];
      for (const sl of wallWindows(box, hf)) {
        if (sl.door || sl.row === 0 || !longWalls.includes(sl.wall)) continue;
        const at = (a: number, y: number, o: number): V3 => [sl.x + sl.ax * a + sl.nx * o, y, sl.z + sl.az * a + sl.nz * o];
        const out: V3 = [sl.nx, 0, sl.nz];
        // Leiste vor der Wand: Vorderseite und Oberseite
        const ledge = (a: number, y0: number, y1: number, o: number, c: string) => {
          b.quad(at(-a, y0, o), at(a, y0, o), at(a, y1, o), at(-a, y1, o), shadeHex(c, 0.9), out);
          b.quad(at(-a, y1, o), at(a, y1, o), at(a, y1, 0), at(-a, y1, 0), c, UP);
        };
        const fw = sl.w / 2 + 0.26;
        const fh = sl.h / 2 + 0.26;
        b.quad(at(-fw, sl.y - fh, 0.04), at(fw, sl.y - fh, 0.04), at(fw, sl.y + fh, 0.04), at(-fw, sl.y + fh, 0.04), trim, out);
        ledge(fw + 0.12, sl.y - fh - 0.2, sl.y - fh, 0.22, trim);
        if (sl.row === 1 && rows >= 3) {
          const y1 = sl.y + fh + 0.24;
          ledge(fw + 0.16, sl.y + fh, y1, 0.3, trim);
          if ((sl.col + sl.wall) % 2 === 0) {
            // Dreiecksgiebel mit zwei schrägen Deckflächen
            const yt = y1 + 0.55;
            const a = fw + 0.12;
            b.tri(at(-a, y1, 0.3), at(a, y1, 0.3), at(0, yt, 0.3), trim, out);
            b.quad(at(-a, y1, 0.3), at(0, yt, 0.3), at(0, yt, 0), at(-a, y1, 0), shadeHex(trim, 1.04), UP);
            b.quad(at(0, yt, 0.3), at(a, y1, 0.3), at(a, y1, 0), at(0, yt, 0), shadeHex(trim, 0.96), UP);
          }
        }
      }
      // Kranzgesims mit Fries darunter
      ring(0.14, roofTop - 1.05, roofTop - 0.72, shadeHex(trim, 0.82));
      // beim Satteldach bleibt die Oberkante unter dem Dachüberstand
      ring(0.3, roofTop - 0.72, roofTop - (box.roof.kind === 'pitched' ? 0.2 : 0.15), trim);

      // Eckhaus: achteckiger Eckerker auf einer Konsole, ab dem ersten Stock bis über die Traufe,
      // mit geschweifter Haube (Kupfer mit Patina oder Schiefer). Nur an Ecken mit freiem Blick
      // nach außen – also dort, wo das Haus an einer Kreuzung steht.
      const corner = rows >= 3 && hash(i + 121) < 0.5 ? freeCorner(box, i) : -1;
      if (corner >= 0) {
        const su = corner === 1 || corner === 2 ? 1 : -1;
        const sv = corner >= 2 ? 1 : -1;
        const base = Math.atan2(sv, su);
        const r = 1.6;
        const cu = su * (hw + 0.71);
        const cv = sv * (hd + 0.71);
        const oct = (rr: number, k: number, y: number): V3 => {
          const a = base + (k + 0.5) * (Math.PI / 4);
          return P(cu + rr * Math.cos(a), cv + rr * Math.sin(a), y);
        };
        const fn = (k: number) => dir(Math.cos(base + k * (Math.PI / 4)), Math.sin(base + k * (Math.PI / 4)));
        /** Achteckiger Mantel von y0 (Radius r0) bis y1 (Radius r1) */
        const mantle = (r0: number, y0: number, r1: number, y1: number, c0: string, c1 = c0) => {
          for (let k = 0; k < 8; k++) b.quadV(oct(r0, k - 1, y0), oct(r0, k, y0), oct(r1, k, y1), oct(r1, k - 1, y1), shadeHex(c0, k % 2 ? 0.94 : 1), shadeHex(c1, k % 2 ? 0.94 : 1), fn(k));
        };
        const cap = (rr: number, y: number, c: string, n: V3) => {
          for (let k = 0; k < 8; k++) b.tri(oct(rr, k - 1, y), oct(rr, k, y), P(cu, cv, y), c, n);
        };
        const y0 = firstFloor - 0.25;
        const yTop = roofTop + cellH * 0.75;
        // Konsole: nach unten spitz zulaufend, darunter ein kleiner Knauf
        b.kind = SURF.stone;
        mantle(0.35, y0 - 1.6, r + 0.1, y0, shadeHex(trim, 0.78), shadeHex(trim, 0.95));
        cap(0.35, y0 - 1.6, shadeHex(trim, 0.6), DOWN);
        b.kind = SURF.plaster;
        mantle(r, y0, r, yTop, shadeHex(wall, 0.95), wall);
        b.kind = SURF.none;
        // Gesimse je Geschoss und Kranz unter der Haube
        for (let rr = 2; rr < rows; rr++) {
          const y = top + 0.8 + cellH * rr;
          mantle(r + 0.12, y - 0.18, r + 0.12, y + 0.18, shadeHex(trim, 0.86));
        }
        mantle(r + 0.28, yTop - 0.5, r + 0.28, yTop, trim);
        cap(r + 0.28, yTop, shadeHex(trim, 0.9), UP);
        // Fenster: an den fünf nach außen gewandten Seiten, in jedem Geschoss und im Turmzimmer
        const side = 2 * r * Math.sin(Math.PI / 8);
        const fw = side * 0.3;
        const glass = '#3a434c';
        for (let rr = 1; rr <= rows; rr++) {
          const yc = rr < rows ? top + 0.8 + cellH * (rr + 0.55) : (roofTop + yTop - 0.5) / 2;
          const fh = Math.min(rr < rows ? 2.1 : 1.5, cellH * 0.45) / 2;
          for (let k = -2; k <= 2; k++) {
            const a = base + k * (Math.PI / 4);
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const ap = r * Math.cos(Math.PI / 8) + 0.04;
            const tu = -sa;
            const tv = ca;
            const pu = cu + ca * ap;
            const pv = cv + sa * ap;
            const W = (t: number, y: number, o = 0) => P(pu + tu * t + ca * o, pv + tv * t + sa * o, y);
            b.quad(W(-fw - 0.14, yc - fh - 0.14), W(fw + 0.14, yc - fh - 0.14), W(fw + 0.14, yc + fh + 0.14), W(-fw - 0.14, yc + fh + 0.14), trim, dir(ca, sa));
            b.kind = SURF.glass;
            b.quad(W(-fw, yc - fh, 0.02), W(fw, yc - fh, 0.02), W(fw, yc + fh, 0.02), W(-fw, yc + fh, 0.02), glass, dir(ca, sa));
            b.kind = SURF.none;
          }
        }
        // Haube: geschweift (erst steil, dann eingezogen), oben Laterne mit Spitze
        const copper = hash(i + 123) < 0.55;
        const hood = copper ? '#5f8f7c' : shadeHex(SLATE[Math.floor(hash(i + 125) * SLATE.length)], 0.95);
        const hoodDark = shadeHex(hood, 0.82);
        b.kind = copper ? SURF.none : SURF.tiles;
        const prof: [number, number][] = [[r + 0.22, 0], [r - 0.05, 0.9], [r * 0.62, 1.7], [0.42, 2.35], [0.32, 2.7]];
        for (let k = 0; k + 1 < prof.length; k++) mantle(prof[k][0], yTop + prof[k][1], prof[k + 1][0], yTop + prof[k + 1][1], k % 2 ? hoodDark : hood, k % 2 ? hood : hoodDark);
        b.kind = SURF.none;
        const ly = yTop + 2.7;
        mantle(0.32, ly, 0.32, ly + 0.55, hoodDark);
        mantle(0.42, ly + 0.55, 0.05, ly + 1.9, hood, shadeHex(hood, 1.1));
        b.quad(P(cu - 0.03, cv, ly + 1.9), P(cu + 0.03, cv, ly + 1.9), P(cu + 0.03, cv, ly + 2.6), P(cu - 0.03, cv, ly + 2.6), '#2b2724', dir(1, 0));
      }
    }

    // Speicher: Ladeluken übereinander in der mittleren Achse, oben der Kranbalken mit Seil und Haken
    if (box.look === 'speicher') {
      const lukes = wallWindows(box, hf).filter((sl) => sl.luke);
      const wood = LUKE[Math.floor(hash(i + 61) * LUKE.length)];
      let topLuke: WindowSlot | null = null;
      for (const sl of lukes) {
        const out: V3 = [sl.nx, 0, sl.nz];
        const at = (a: number, y: number, o: number): V3 => [sl.x + sl.ax * a + sl.nx * o, y, sl.z + sl.az * a + sl.nz * o];
        const lw = Math.min(2.2, sl.w * 1.3) / 2;
        const lh = Math.min(3.0, sl.h * 1.35) / 2;
        // Gewände aus hellem Stein, darin zwei Holzflügel mit dunkler Fuge
        b.quad(at(-lw - 0.25, sl.y - lh - 0.25, 0.1), at(lw + 0.25, sl.y - lh - 0.25, 0.1), at(lw + 0.25, sl.y + lh + 0.25, 0.1), at(-lw - 0.25, sl.y + lh + 0.25, 0.1), shadeHex(wall, 1.25), out);
        b.quad(at(-lw, sl.y - lh, 0.16), at(-0.04, sl.y - lh, 0.16), at(-0.04, sl.y + lh, 0.16), at(-lw, sl.y + lh, 0.16), wood, out);
        b.quad(at(0.04, sl.y - lh, 0.16), at(lw, sl.y - lh, 0.16), at(lw, sl.y + lh, 0.16), at(0.04, sl.y + lh, 0.16), shadeHex(wood, 0.9), out);
        if (!topLuke || sl.y > topLuke.y) topLuke = sl;
      }
      if (topLuke) {
        const sl = topLuke;
        const y = Math.min(roofTop - 0.4, sl.y + Math.min(3.0, sl.h * 1.35) / 2 + 0.8);
        const at = (a: number, yy: number, o: number): V3 => [sl.x + sl.ax * a + sl.nx * o, yy, sl.z + sl.az * a + sl.nz * o];
        // Balken: Kasten 0,35 × 0,35, 1,8 aus der Wand
        const s0 = -0.18, s1 = 0.18, y0 = y - 0.18, y1 = y + 0.18;
        const beamCol = shadeHex(wood, 0.8);
        b.quad(at(s0, y1, 0), at(s1, y1, 0), at(s1, y1, 1.8), at(s0, y1, 1.8), beamCol, UP);
        b.quad(at(s0, y0, 0), at(s1, y0, 0), at(s1, y0, 1.8), at(s0, y0, 1.8), shadeHex(beamCol, 0.6), DOWN);
        b.quad(at(s0, y0, 1.8), at(s1, y0, 1.8), at(s1, y1, 1.8), at(s0, y1, 1.8), beamCol, [sl.nx, 0, sl.nz]);
        b.quad(at(s0, y0, 0), at(s0, y0, 1.8), at(s0, y1, 1.8), at(s0, y1, 0), shadeHex(beamCol, 0.85), [-sl.ax, 0, -sl.az]);
        b.quad(at(s1, y0, 0), at(s1, y0, 1.8), at(s1, y1, 1.8), at(s1, y1, 0), shadeHex(beamCol, 0.85), [sl.ax, 0, sl.az]);
        // Seil mit Haken
        const ry = y0 - 1.6;
        b.quad(at(-0.04, ry, 1.6), at(0.04, ry, 1.6), at(0.04, y0, 1.6), at(-0.04, y0, 1.6), '#2b2724', [sl.nx, 0, sl.nz]);
        b.quad(at(-0.14, ry - 0.3, 1.6), at(0.14, ry - 0.3, 1.6), at(0.14, ry, 1.6), at(-0.14, ry, 1.6), '#2b2724', [sl.nx, 0, sl.nz]);
      }
    }

    if (box.roof.kind === 'pitched') {
      // Achsen so drehen, dass der First entlang der längeren Seite läuft: s längs, t quer
      const along = box.w >= box.d;
      const L = along ? hw : hd;
      const D = along ? hd : hw;
      const Q = (s: number, t: number, y: number) => (along ? P(s, t, y) : P(t, s, y));
      const qd = (s: number, t: number) => (along ? dir(s, t) : dir(t, s));
      const rh = roofRise(box, i, old);
      const slope = rh / D;
      const ridge = roofTop + rh;
      const eave = roofTop - EAVE * slope;
      const so = L + EAVE;
      const to = D + EAVE;
      const under = shadeHex(roof, 0.45);
      const edge = shadeHex(roof, 0.6);
      // Villen: Walmdach – der First ist um die Dachtiefe kürzer, an den Enden Walmflächen
      const hip = box.look === 'villa';
      const hs = so - to;
      if (hip) {
        for (const side of [-1, 1]) {
          const c = side < 0 ? shadeHex(roof, 1.1) : roof;
          b.kind = SURF.tiles;
          b.quad(Q(-so, side * to, eave), Q(so, side * to, eave), Q(hs, 0, ridge), Q(-hs, 0, ridge), c, qd(0, side));
          b.quad(Q(side * so, -to, eave), Q(side * so, to, eave), Q(side * hs, 0, ridge), Q(side * hs, 0, ridge), shadeHex(roof, 1.04), qd(side, 0));
          b.kind = SURF.none;
          b.quad(Q(-so, side * to, eave), Q(so, side * to, eave), Q(hs, 0, ridge), Q(-hs, 0, ridge), under, DOWN);
          b.quad(Q(-so, side * to, eave - 0.35), Q(so, side * to, eave - 0.35), Q(so, side * to, eave), Q(-so, side * to, eave), edge, qd(0, side));
          b.quad(Q(side * so, -to, eave - 0.35), Q(side * so, to, eave - 0.35), Q(side * so, to, eave), Q(side * so, -to, eave), edge, qd(side, 0));
        }
        // Türmchen an einer Ecke mancher Villen: über den First hinaus, mit spitzem Zeltdach
        if (hash(i + 97) < 0.4 && D >= 3) {
          const ts = 1.5;
          const su = hash(i + 98) < 0.5 ? -1 : 1;
          const sv = hash(i + 99) < 0.5 ? -1 : 1;
          const cu = su * (hw - ts * 0.6);
          const cv = sv * (hd - ts * 0.6);
          const tTop = ridge + 1.2;
          b.kind = SURF.stone;
          ring(0.12, low - 1, top + PLINTH, shadeHex(wall, 0.62), shadeHex(wall, 0.72), ts, ts, cu, cv);
          b.kind = SURF.plaster;
          ring(0, top + PLINTH, tTop, shadeHex(wall, 0.9), wall, ts, ts, cu, cv);
          b.kind = SURF.none;
          ring(0.18, tTop - 0.3, tTop, shadeHex(wall, 0.8), shadeHex(wall, 0.8), ts, ts, cu, cv);
          // schmale dunkle Fenster im Turmzimmer
          for (const [fu, fv] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const o = ts + 0.03;
            const pu = cu + fu * o;
            const pv = cv + fv * o;
            const tu = fv;
            const tv = -fu;
            const y0 = tTop - 2.4;
            const y1 = tTop - 0.8;
            b.quad(P(pu - tu * 0.35, pv - tv * 0.35, y0), P(pu + tu * 0.35, pv + tv * 0.35, y0), P(pu + tu * 0.35, pv + tv * 0.35, y1), P(pu - tu * 0.35, pv - tv * 0.35, y1), '#3c4650', dir(fu, fv));
          }
          const r = ts + 0.35;
          const apex = P(cu, cv, tTop + 3.2);
          const tc: [number, number][] = [[-r, -r], [r, -r], [r, r], [-r, r]];
          b.kind = SURF.tiles;
          for (let k = 0; k < 4; k++) {
            const [u0, v0] = tc[k];
            const [u1, v1] = tc[(k + 1) % 4];
            b.tri(P(cu + u0, cv + v0, tTop), P(cu + u1, cv + v1, tTop), apex, shadeHex(roof, k % 2 ? 0.95 : 1.06), dir((u0 + u1) / 2, (v0 + v1) / 2));
          }
          b.kind = SURF.none;
        }
      }
      for (const side of hip ? [] : [-1, 1]) {
        const c = side < 0 ? shadeHex(roof, 1.1) : roof;
        // Dachfläche oben und Untersicht (sieht man von schräg unten unter dem Überstand)
        b.kind = SURF.tiles;
        b.quad(Q(-so, side * to, eave), Q(so, side * to, eave), Q(so, 0, ridge), Q(-so, 0, ridge), c, qd(0, side));
        b.kind = SURF.none;
        b.quad(Q(-so, side * to, eave), Q(so, side * to, eave), Q(so, 0, ridge), Q(-so, 0, ridge), under, DOWN);
        // Traufkante: dünne Stirnseite, gibt dem Dach etwas Dicke
        b.quad(Q(-so, side * to, eave - 0.35), Q(so, side * to, eave - 0.35), Q(so, side * to, eave), Q(-so, side * to, eave), edge, qd(0, side));
        // Ortgang an beiden Giebelseiten
        for (const end of [-1, 1]) {
          b.quad(Q(end * so, side * to, eave - 0.35), Q(end * so, 0, ridge - 0.35), Q(end * so, 0, ridge), Q(end * so, side * to, eave), edge, qd(end, 0));
        }
      }
      // Giebeldreiecke in der Wandebene
      b.kind = brickHouse ? SURF.brick : SURF.plaster;
      if (!hip) for (const end of [-1, 1]) b.tri(Q(end * L, -D, roofTop), Q(end * L, D, roofTop), Q(end * L, 0, ridge), wall, qd(end, 0));
      b.kind = SURF.none;

      // Doppel-/Reihenhaus: jede Einheit in eigener Putzfarbe, Brandwände ragen über das Dach
      const units = box.look === 'reihen' ? rowUnits(box) : 0;
      for (let j = 1; j < units; j++) {
        const s0 = -L + (2 * L * j) / units;
        const s1 = s0 + (2 * L) / units;
        const c = shadeHex(PLASTER_3D[Math.floor(hash(i * 7 + j) * PLASTER_3D.length)], 0.9);
        b.kind = SURF.plaster;
        for (const side of [-1, 1]) b.quadV(Q(s0, side * (D + 0.02), top + PLINTH), Q(s1, side * (D + 0.02), top + PLINTH), Q(s1, side * (D + 0.02), roofTop), Q(s0, side * (D + 0.02), roofTop), shadeHex(c, 0.86), c, qd(0, side));
        if (j === units - 1) {
          b.quadV(Q(L + 0.02, -D, top + PLINTH), Q(L + 0.02, D, top + PLINTH), Q(L + 0.02, D, roofTop), Q(L + 0.02, -D, roofTop), shadeHex(c, 0.86), c, qd(1, 0));
          b.tri(Q(L + 0.02, -D, roofTop), Q(L + 0.02, D, roofTop), Q(L + 0.02, 0, ridge), c, qd(1, 0));
        }
        b.kind = SURF.none;
        const bw = shadeHex(wall, 0.8);
        for (const side of [-1, 1]) {
          for (const e of [-1, 1]) b.quad(Q(s0 + e * 0.14, side * to, eave), Q(s0 + e * 0.14, 0, ridge), Q(s0 + e * 0.14, 0, ridge + 0.35), Q(s0 + e * 0.14, side * to, eave + 0.35), bw, qd(e, 0));
          b.quad(Q(s0 - 0.14, side * to, eave + 0.35), Q(s0 + 0.14, side * to, eave + 0.35), Q(s0 + 0.14, 0, ridge + 0.35), Q(s0 - 0.14, 0, ridge + 0.35), shadeHex(bw, 1.1), UP);
          b.quad(Q(s0 - 0.14, side * to, eave), Q(s0 + 0.14, side * to, eave), Q(s0 + 0.14, side * to, eave + 0.35), Q(s0 - 0.14, side * to, eave + 0.35), bw, qd(0, side));
        }
      }

      // Schornstein: auf jedem Haus, aus dem es raucht, sonst auf etwa jedem dritten
      if (i % 12 === 0 || hash(i + 7) < 0.3) {
        const c = Math.min(0.75, D * 0.2);
        const cs = L * (hash(i + 3) < 0.5 ? -0.5 : 0.5);
        const ct = D * 0.45 * (hash(i + 5) < 0.5 ? -1 : 1);
        // am tieferen Rand des Schornsteins noch im Dach verankert
        // (beim Walmdach auch zur Walmfläche hin)
        const base = roofTop + rh * (1 - Math.max((Math.abs(ct) + c) / D, hip ? (Math.abs(cs) + c - (L - D)) / D : 0)) - 0.3;
        const head = ridge + 1.5;
        const [ax, , az] = Q(cs, ct, 0);
        const u = along ? cs : ct;
        const v = along ? ct : cs;
        b.kind = SURF.brick;
        ring(0, base, head, BRICK, BRICK, c, c, u, v);
        b.kind = SURF.none;
        ring(0.12, head - 0.35, head, shadeHex(BRICK, 0.8), shadeHex(BRICK, 0.8), c, c, u, v);
        lid(0.12, head, SOOT, c, c, u, v);
        if (i % 12 === 0 && smoke.length < 40) smoke.push(new THREE.Vector3(ax, head + 0.6, az));
      }
    } else if (box.roof.kind === 'saw') {
      // Sägezahndach der Fabrikhallen: Reihen schräger Dachflächen, jede mit senkrechtem Oberlicht
      const along = box.w >= box.d;
      const L = along ? hw : hd;
      const D = along ? hd : hw;
      const Q = (s: number, t: number, y: number) => (along ? P(s, t, y) : P(t, s, y));
      const qd = (s: number, t: number) => (along ? dir(s, t) : dir(t, s));
      const n = Math.max(2, Math.round((2 * L) / 5.5));
      const tl = (2 * L) / n;
      const th = Math.min(2.6, tl * 0.45);
      ring(0.12, roofTop - 0.1, roofTop + 0.2, shadeHex(wall, 0.8));
      for (let k = 0; k < n; k++) {
        const s0 = -L + k * tl;
        const s1 = s0 + tl;
        b.kind = SURF.flat;
        b.quad(Q(s0, -D, roofTop), Q(s0, D, roofTop), Q(s1, D, roofTop + th), Q(s1, -D, roofTop + th), shadeHex(roof, 0.96 + (k % 2) * 0.06), UP);
        b.kind = SURF.none;
        // Oberlicht: dunkles Glas mit heller Sprosse unten
        b.quad(Q(s1, D, roofTop), Q(s1, -D, roofTop), Q(s1, -D, roofTop + th - 0.15), Q(s1, D, roofTop + th - 0.15), '#3d5263', qd(1, 0));
        // Sprossen
        for (let t = -D + 1.3; t < D - 0.6; t += 1.3) b.quad(Q(s1 + 0.03, t - 0.06, roofTop), Q(s1 + 0.03, t + 0.06, roofTop), Q(s1 + 0.03, t + 0.06, roofTop + th - 0.15), Q(s1 + 0.03, t - 0.06, roofTop + th - 0.15), '#cfcabd', qd(1, 0));
        b.quad(Q(s1 + 0.02, D, roofTop + th - 0.15), Q(s1 + 0.02, -D, roofTop + th - 0.15), Q(s1 + 0.02, -D, roofTop + th), Q(s1 + 0.02, D, roofTop + th), shadeHex(roof, 0.7), qd(1, 0));
        for (const side of [-1, 1]) b.tri(Q(s0, side * D, roofTop), Q(s1, side * D, roofTop), Q(s1, side * D, roofTop + th), shadeHex(wall, 0.92), qd(0, side));
      }
      // Fabrikschornstein an manchen Hallen, aus dem es raucht
      if (hash(i + 101) < 0.4) {
        const c = 0.85;
        const cs = (L - 1.6) * (hash(i + 103) < 0.5 ? -1 : 1);
        const u = along ? cs : 0;
        const v = along ? 0 : cs;
        const head = roofTop + 9 + hash(i + 107) * 6;
        b.kind = SURF.brick;
        ring(0.25, roofTop - 0.5, roofTop + 3, BRICK, BRICK, c, c, u, v);
        ring(0, roofTop + 3, head, BRICK, shadeHex(BRICK, 0.9), c, c, u, v);
        b.kind = SURF.none;
        ring(0.15, head - 0.5, head, shadeHex(BRICK, 0.7), SOOT, c, c, u, v);
        lid(0.15, head, SOOT, c, c, u, v);
        const [ax, , az] = P(u, v, 0);
        // Fabrik: dicker, grauer Qualm (Merkmal big, siehe life3d)
        if (smoke.length < 70) smoke.push(Object.assign(new THREE.Vector3(ax, head + 0.6, az), { big: true }));
      }
    } else {
      // Flachdach mit vorstehendem Kranzgesims
      ring(0.35, roofTop - 0.15, roofTop + 0.55, shadeHex(wall, 0.82));
      b.kind = SURF.flat;
      lid(0.35, roofTop + 0.55, roof);
      b.kind = SURF.none;
      // auf großen Flachdächern ein Aufbau (Treppenhaus, Wassertank)
      if (box.w * box.d > 140 && hash(i + 11) < 0.55) {
        const aw = box.w * 0.16;
        const ad = box.d * 0.16;
        const au = (hash(i + 13) - 0.5) * (box.w - aw * 2) * 0.6;
        const av = (hash(i + 19) - 0.5) * (box.d - ad * 2) * 0.6;
        const ah = 2.2 + hash(i + 23) * 1.6;
        ring(0, roofTop + 0.5, roofTop + 0.55 + ah, shadeHex(wall, 0.88), shadeHex(wall, 0.95), aw, ad, au, av);
        lid(0, roofTop + 0.55 + ah, shadeHex(roof, 0.85), aw, ad, au, av);
      } else if (!brickHouse && rows >= 2 && box.w * box.d > 50) {
        const r = hash(i + 151);
        if (r < 0.3) roofTerrace(i, hw, hd, roofTop + 0.55);
        else if (r < 0.52) {
          // Gründach: Sedum-Matte mit Kiesrand
          b.kind = SURF.flat;
          lid(-0.9, roofTop + 0.58, shadeHex(GREEN_ROOFS[Math.floor(hash(i + 153) * GREEN_ROOFS.length)], 0.92 + hash(i + 157) * 0.14));
          b.kind = SURF.none;
        }
      }
    }
  });
  const houseMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  houseDetail(houseMat);
  const mesh = b.mesh(houseMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { mesh, smoke, wallLamps, laundry };
}
