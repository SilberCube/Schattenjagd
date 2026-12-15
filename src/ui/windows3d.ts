/** Fenster der Häuser: Glas bei Tag, warmes Licht bei Nacht, spät gehen sie nach und nach aus. */
import * as THREE from 'three';
import type { CityBox } from './cityGenerator';
import type { HeightFn } from './terrain3d';
import { HOUSE_SCALE, footing, hash, storeys } from './houseBase3d';


const GLASS_DAY = new THREE.Color('#5a5d62');
const GLASS_NIGHT = new THREE.Color('#23252c');
const WARM = ['#ffd98a', '#ffc76a', '#ffe7b0', '#ffb45a'].map((c) => new THREE.Color(c));

/** Ein Fensterplatz an einer Hauswand (Weltkoordinaten). */
export interface WindowSlot {
  /** Mitte der Öffnung auf der Wandfläche */
  x: number;
  y: number;
  z: number;
  /** nach außen (waagerecht, Länge 1) */
  nx: number;
  nz: number;
  /** entlang der Wand (Länge 1) */
  ax: number;
  az: number;
  /** Breite und Höhe der Öffnung */
  w: number;
  h: number;
  row: number;
  col: number;
  cols: number;
  /** Wand 0–3 (0 und 2 sind die Längsseiten in u-Richtung) */
  wall: number;
  /** Hier ist statt des Fensters die Haustür (unterstes Geschoss, mittlere Spalte einer Wand) */
  door: boolean;
  /** Speicher: statt des Fensters eine Ladeluke (mittlere Achse der Türwand, ab erstem Stock) */
  luke?: boolean;
  /** Bodenhöhe am Haus (oberste Ecke) */
  ground: number;
}

/** Wie viele Einheiten ein Reihen-/Doppelhaus hat: die Fensterachsen der Längsseite müssen sich
 *  gleichmäßig teilen lassen, jede Einheit mindestens 4 breit (0 = keine Teilung) */
export function rowUnits(box: CityBox): number {
  const len = Math.max(box.w, box.d);
  const cols = Math.min(8, Math.floor(len / 3.6));
  for (const k of [3, 2]) if (cols % k === 0 && len / k >= 4) return k;
  return 0;
}

/**
 * Alle Fensterplätze eines Hauses – dasselbe Raster für das Nachtlicht (windowsMesh) und die
 * Rahmen aus dem Häuser-Baukasten. Die Tür sitzt an einer der beiden längeren Wände.
 */
export function wallWindows(box: CityBox, hf: HeightFn): WindowSlot[] {
  const out: WindowSlot[] = [];
  // Buden, Marktstände und Container: flach und niedrig – keine Fenster und Türen
  if (box.roof.kind === 'flat' && box.H < 4) return out;
  const H = box.H * HOUSE_SCALE;
  const cos = Math.cos(box.ang);
  const sin = Math.sin(box.ang);
  const hw = box.w / 2;
  const hd = box.d / 2;
  const corners: [number, number][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  const { top } = footing(box, hf);
  const { rows, cellH } = storeys(H);
  // Türwand: die längere Seite, welche der beiden entscheidet der Ort
  const long = box.w >= box.d ? [0, 2] : [1, 3];
  const doorWall = long[Math.sin(box.cx * 3.1 + box.cy * 1.7) > 0 ? 0 : 1];
  // Reihenhaus: eine Tür je Einheit
  const units = box.look === 'reihen' ? rowUnits(box) : 0;
  for (let i = 0; i < 4; i++) {
    const [u0, v0] = corners[i];
    const [u1, v1] = corners[(i + 1) % 4];
    const len = Math.hypot(u1 - u0, v1 - v0);
    const cols = Math.min(8, Math.floor(len / 3.6));
    if (cols < 1) continue;
    const nu = (u0 + u1) / 2;
    const nv = (v0 + v1) / 2;
    const nl = Math.hypot(nu, nv) || 1;
    const au = (u1 - u0) / len;
    const av = (v1 - v0) / len;
    const ww = Math.min(1.7, (len / cols) * 0.5);
    const wh = Math.min(2.3, cellH * 0.5);
    for (let r = 0; r < rows; r++) {
      const yc = 0.8 + cellH * (r + 0.55);
      for (let c = 0; c < cols; c++) {
        const sc = (c + 0.5) / cols;
        const u = u0 + (u1 - u0) * sc;
        const v = v0 + (v1 - v0) * sc;
        out.push({
          x: box.cx + u * cos - v * sin,
          y: top + yc,
          z: box.cy + u * sin + v * cos,
          nx: ((nu / nl) * cos - (nv / nl) * sin),
          nz: ((nu / nl) * sin + (nv / nl) * cos),
          ax: au * cos - av * sin,
          az: au * sin + av * cos,
          w: ww,
          h: wh,
          row: r,
          col: c,
          cols,
          wall: i,
          door: i === doorWall && r === 0 && (units ? c % (cols / units) === Math.floor(cols / units / 2) : c === Math.floor(cols / 2)) && len >= 5 && cellH >= 3.9,
          luke: box.look === 'speicher' && i === doorWall && r >= 1 && c === Math.floor(cols / 2),
          ground: top,
        });
      }
    }
  }
  return out;
}

interface Windows {
  mesh: THREE.Mesh;
  /** late: 0 abends … ~0,75 tief in der Nacht – so viele Bewohner sind schon schlafen gegangen */
  setLight(k: number, late?: number): void;
  tick(now: number): void;
}

/**
 * Fenster an allen Hauswänden. Am Tag dunkles Glas; in der Dämmerung geht ein Licht nach dem anderen an,
 * nachts schaltet hier und da jemand das Licht an oder aus – die Stadt lebt.
 */
/**
 * Wie spät es für die Bewohner ist: bis 22 Uhr 0, bis 2 Uhr steigt es auf 0,75 (drei Viertel der
 * Fenster dunkel), ab 4 Uhr stehen die Frühaufsteher wieder auf.
 */
export function lateness(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const t = h >= 20 ? h - 20 : h < 6 ? h + 4 : -1;
  if (t < 0) return 0;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return clamp((t - 2) / 4) * 0.75 - clamp((t - 8) / 2) * 0.4;
}

export function windowsMesh(boxes: CityBox[], hf: HeightFn): Windows {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (const box of boxes) {
    for (const w of wallWindows(box, hf)) {
      if (w.door || w.luke) continue;
      const base = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        nor.push(w.nx, 0, w.nz);
        uvs.push((a + 1) / 2, (b + 1) / 2);
      }
      // knapp vor die Wand
      const ox = w.x + w.nx * 0.09;
      const oz = w.z + w.nz * 0.09;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(ox + (w.ax * a * w.w) / 2, w.y + (b * w.h) / 2, oz + (w.az * a * w.w) / 2);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const n = pos.length / 12;
  const col = new Float32Array(pos.length);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const colors = new THREE.BufferAttribute(col, 3);
  colors.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('color', colors);
  geo.setIndex(idx);
  // Beide Seiten zeichnen: die Reihenfolge der Ecken hängt von der Wandrichtung ab
  const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const uNight = { value: 0 };
  glassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlassWP;\nvarying vec3 vGlassN;\nvarying vec2 vGlassUv;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vGlassWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
vGlassN = normalize(mat3(modelMatrix) * normal);
vGlassUv = uv;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying vec3 vGlassWP;\nvarying vec3 vGlassN;\nvarying vec2 vGlassUv;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
// Glas spiegelt am Tag den Himmel (oben hell, unten die dunkle Gegenseite), stärker im flachen Winkel;
// dazu eine schräge Lichtkante. Brennt drinnen Licht, bleibt das warme Licht stehen.
{
  vec3 V = normalize(vGlassWP - cameraPosition);
  vec3 N = normalize(vGlassN);
  if (dot(V, N) > 0.0) N = -N;
  vec3 R = reflect(V, N);
  float fres = 0.22 + 0.78 * pow(1.0 - abs(dot(V, N)), 3.0);
  vec3 sky = mix(vec3(0.42, 0.47, 0.5), vec3(0.62, 0.72, 0.8), clamp(R.y * 1.6, 0.0, 1.0));
  sky = mix(vec3(0.12, 0.13, 0.13), sky, smoothstep(-0.12, 0.1, R.y));
  float streak = smoothstep(0.07, 0.0, abs(vGlassUv.x + vGlassUv.y * 0.7 - 0.75)) + 0.6 * smoothstep(0.04, 0.0, abs(vGlassUv.x + vGlassUv.y * 0.7 - 0.95));
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  float lit = smoothstep(0.25, 0.45, lum);
  // Spiegelung nur bei Tageslicht: die Glasfarbe selbst sagt, wie hell es draußen ist
  // (unbeleuchtetes Glas tagsüber ≈ 0,11 linear, nachts ≈ 0,02)
  float day = smoothstep(0.03, 0.09, lum);
  float k = day * (1.0 - lit);
  diffuseColor.rgb = mix(diffuseColor.rgb, sky, fres * 0.75 * k) + streak * 0.12 * k;
}`,
      );
  };
  glassMat.customProgramCacheKey = () => 'sjglas';
  const mesh = new THREE.Mesh(geo, glassMat);

  // Je Fenster: ab welcher Dunkelheit dort Licht brennt, ob gerade jemand zu Hause ist, welcher Lampenton
  const threshold = Float32Array.from({ length: n }, (_, i) => 0.08 + hash(i) * 0.85);
  const home = Uint8Array.from({ length: n }, (_, i) => (hash(i + 99991) < 0.62 ? 1 : 0));
  const tone = Uint8Array.from({ length: n }, (_, i) => Math.floor(hash(i + 31337) * WARM.length));
  // ab welcher Spätheit dort das Licht ausgeht (Nachteulen haben einen hohen Wert)
  const bed = Float32Array.from({ length: n }, (_, i) => hash(i + 7777));
  let light = -1;
  let lateNow = 0;
  let nextFlip = 0;
  // Ganzer Farbpuffer muss noch hoch (nach setLight): bis dahin keine Teil-Uploads, sonst ersetzt
  // das Flackern im selben Bild den Voll-Upload und viele Fenster behielten ihre alte Farbe
  let fullPending = false;
  mesh.onAfterRender = () => {
    fullPending = false;
  };
  const c = new THREE.Color();
  const paint = (i: number) => {
    if (home[i] && light > threshold[i] && bed[i] >= lateNow) c.copy(WARM[tone[i]]);
    else c.copy(GLASS_DAY).lerp(GLASS_NIGHT, light);
    for (let k = 0; k < 4; k++) col.set([c.r, c.g, c.b], (i * 4 + k) * 3);
  };

  return {
    mesh,
    setLight(k: number, late = 0) {
      if (Math.abs(k - light) < 0.005 && Math.abs(late - lateNow) < 0.01) return;
      light = k;
      lateNow = late;
      uNight.value = k;
      for (let i = 0; i < n; i++) paint(i);
      colors.clearUpdateRanges();
      colors.needsUpdate = true;
      fullPending = true;
    },
    tick(now: number) {
      if (light < 0.1 || now < nextFlip || !n) return;
      nextFlip = now + 260;
      if (!fullPending) colors.clearUpdateRanges();
      for (let j = 0; j < 4; j++) {
        const i = Math.floor(Math.random() * n);
        // häufiger an als aus, damit nachts gut die Hälfte brennt
        home[i] = home[i] ? (Math.random() < 0.55 ? 0 : 1) : Math.random() < 0.6 ? 1 : 0;
        paint(i);
        if (!fullPending) colors.addUpdateRange(i * 12, 12);
      }
      colors.needsUpdate = true;
    },
  };
}
