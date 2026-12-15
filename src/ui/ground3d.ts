/** Boden der Modellstadt: Stadtbild ohne Häuser als Textur, Bodenmaske, Boden-Shader. */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import type { GameMap } from '../game';
import { CityLabels } from './CityLayer';
import { generateCitySvg } from './cityGenerator';
import type { CityLawn, CityParts } from './cityGenerator';
import { inkify } from './inkStyle';
import { resolveTransportVars } from './theme';
import { TransitLayer } from './TransitLayer';
import { cardSeason } from './treeCards';

async function loadSvg(svg: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // Das dekodierte Bild bleibt nutzbar
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Auflösung der Bodenmaske: ein Bildpunkt je so vielen Karteneinheiten */
const MASK_STEP = 1;

/**
 * Bodenmaske aus dem noch bunten Stadtbild: Rot = Wasser (See, Fluss, Meer, Brunnen),
 * Grün = gepflasterter Boden (Plätze, Gehwege, Höfe – alles Papierfarbene, kein Gras),
 * Blau = Wiese und Park (bekommt aus der Nähe Grasbüschel).
 */
function groundMask(px: ImageData, map: GameMap): HTMLCanvasElement {
  const mw = Math.ceil(map.width / MASK_STEP);
  const mh = Math.ceil(map.height / MASK_STEP);
  const out = document.createElement('canvas');
  out.width = mw;
  out.height = mh;
  const mctx = out.getContext('2d')!;
  const img = mctx.createImageData(mw, mh);
  const { data, width, height } = px;
  // vier Stichproben je Maskenpunkt, das glättet die Ränder
  const offs = [0.25, 0.75];
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      let wet = 0;
      let paved = 0;
      let grass = 0;
      for (const oy of offs) {
        for (const ox of offs) {
          const sx = Math.min(width - 1, Math.floor(((x + ox) / mw) * width));
          const sy = Math.min(height - 1, Math.floor(((y + oy) / mh) * height));
          const i = (sy * width + sx) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (b > r + 60 && b > 150 && g > r) wet++;
          else if (Math.max(r, g, b) - Math.min(r, g, b) < 30 && Math.max(r, g, b) > 180) paved++;
          // Kaimauer-Streifen an Kanälen und Ufern (Stadtplan-Farbe quay #a5a49c) ist Pflaster, keine Wiese
          else if (Math.abs(r - 165) < 10 && Math.abs(g - 164) < 10 && Math.abs(b - 156) < 10) paved++;
          else if (g > r + 18 && g > b + 25) grass++;
        }
      }
      const o = (y * mw + x) * 4;
      img.data[o] = wet * 63.75;
      img.data[o + 1] = paved * 63.75;
      img.data[o + 2] = grass * 63.75;
      img.data[o + 3] = 255;
    }
  }
  mctx.putImageData(img, 0, 0);
  return out;
}

/** Wie weit ein Gartenrasen in der Bodenmaske über seinen gezeichneten Kreis hinaus wächst, je Viertel */
const GARDEN_SPREAD: Partial<Record<string, number>> = { villen: 2.1, wohn: 1.9, neubau: 1.8 };

/**
 * In Villen-, Wohn- und Neubauvierteln ist der Boden zwischen den Häusern im Stadtbild Papier
 * (= gepflastert). Dort wird er rund um die gezeichneten Rasenflecken zu Wiese: Grün der Maske
 * weg, Blau dazu, mit weichem Rand. Wasser bleibt unberührt; Straßen liegen ohnehin obenauf.
 */
function gardenLawns(mask: HTMLCanvasElement, lawns: CityLawn[]) {
  const ctx = mask.getContext('2d')!;
  const img = ctx.getImageData(0, 0, mask.width, mask.height);
  const d = img.data;
  for (const l of lawns) {
    const k = GARDEN_SPREAD[l.style];
    if (!k) continue;
    const R = (l.r * k) / MASK_STEP;
    const cx = l.x / MASK_STEP;
    const cy = l.y / MASK_STEP;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(mask.height - 1, Math.ceil(cy + R)); y++) {
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(mask.width - 1, Math.ceil(cx + R)); x++) {
        const t = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / R;
        if (t >= 1) continue;
        const o = (y * mask.width + x) * 4;
        if (d[o] > 0) continue;
        const w = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        d[o + 1] = Math.round(d[o + 1] * (1 - w));
        d[o + 2] = Math.max(d[o + 2], Math.round(255 * w));
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Boden als Bild: Stadtbild ohne Häuser in Tusche, darüber Straßen, Linien und Beschriftungen. */
export async function groundCanvas(map: GameMap, scale: number, parts: CityParts): Promise<{ canvas: HTMLCanvasElement; mask: HTMLCanvasElement }> {
  const svg = generateCitySvg(map, undefined, { ground: true, parts });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(map.width * scale);
  canvas.height = Math.round(map.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(await loadSvg(svg), 0, 0, canvas.width, canvas.height);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const mask = groundMask(px, map);
  gardenLawns(mask, parts.lawns ?? []);
  inkify(px);
  ctx.putImageData(px, 0, 0);
  // Linienfarben sind CSS-Variablen – im Bild gibt es die nicht, also feste Werte einsetzen
  const overlay = resolveTransportVars(renderToStaticMarkup(
    createElement(
      'svg',
      { xmlns: 'http://www.w3.org/2000/svg', width: map.width, height: map.height, viewBox: `0 0 ${map.width} ${map.height}` },
      createElement(TransitLayer, { map }),
    ),
  ));
  ctx.drawImage(await loadSvg(overlay), 0, 0, canvas.width, canvas.height);
  // Beschriftungen ohne Papier-Hof und voll deckend: der Boden-Shader erkennt die dunkle Schrift
  // und lässt sie stehen, alles Helle drumherum wird zu Wiese, Erde oder Fels
  const labels = renderToStaticMarkup(
    createElement(
      'svg',
      { xmlns: 'http://www.w3.org/2000/svg', width: map.width, height: map.height, viewBox: `0 0 ${map.width} ${map.height}` },
      createElement(CityLabels, { map }),
    ),
  )
    .replace(/stroke:[^;"]+;stroke-width:[^;"]+/g, 'stroke:none')
    .replace(/opacity="0.85"/g, 'opacity="1"');
  ctx.drawImage(await loadSvg(labels), 0, 0, canvas.width, canvas.height);
  return { canvas, mask };
}

/** Zeit und Tageslicht für den Boden-Shader (Wellen, Glitzern). */
export interface GroundUniforms {
  uTime: { value: number };
  uDay: { value: number };
  uGroundMask: { value: THREE.Texture };
  /** Größe eines Bildpunkts des Bodenbilds in UV */
  uTexel: { value: THREE.Vector2 };
  /** Kontaktschatten (contactShade.ts), weiß = unverdeckt */
  uAo: { value: THREE.Texture };
  /** Kartengröße (für Bildkoordinaten aus Weltkoordinaten) */
  uWorld: { value: THREE.Vector2 };
  /** 1 = Ufer spiegeln sich im Wasser (ab Grafikstufe 1), 0 = aus */
  uRefl: { value: number };
}

/**
 * Boden lebendiger machen, ohne das Stadtbild zu ändern: Wasser bewegt sich leicht und glitzert
 * in der Sonne, gepflasterte Flächen bekommen aus der Nähe Fugen und einzelne Steine (aus der
 * Ferne blendet das Muster aus, damit nichts flimmert).
 */
export function groundDetail(mat: THREE.MeshLambertMaterial, u: GroundUniforms) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u, { uAutumn: cardSeason.uAutumn, uSpring: cardSeason.uSpring });
    // für Prüfungen per tools/shot.mjs --eval (Uniforms nachsehen)
    mat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCityXZ;\nvarying float vCityY;\nvarying vec3 vGroundN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCityXZ = transformed.xz;\nvCityY = transformed.y;\nvGroundN = objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vCityXZ;
varying float vCityY;
varying vec3 vGroundN;
uniform sampler2D uGroundMask;
uniform float uTime;
uniform float uDay;
uniform float uAutumn;
uniform float uSpring;
uniform vec2 uTexel;
uniform sampler2D uAo;
uniform vec2 uWorld;
uniform float uRefl;
// Spiegelbild der Ufer (im Farbteil gesetzt, beim Himmelsglanz gebraucht)
float gRefl = 0.0;
// weiches Wertrauschen (für Gras, ohne sichtbares Raster)
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// fraktales Rauschen; Oktaven, die kleiner als ein Bildpunkt wären, blenden aus (kein Flimmern)
float gFbm(vec2 p, float px) {
  float v = 0.0;
  float a = 0.5;
  float sum = 0.0;
  for (int i = 0; i < 6; i++) {
    float vis = 1.0 - smoothstep(0.25, 0.7, px);
    v += a * mix(0.5, gNoise(p), vis);
    sum += a;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    px *= 2.0;
    a *= 0.5;
  }
  return v / sum;
}
vec3 gLin(vec3 c) { return pow(c, vec3(2.2)); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec4 gMask = texture2D(uGroundMask, vMapUv);
// Nachschärfen, solange ein Bildpunkt des Bodenbilds größer ist als ein Bildschirmpunkt
float mag = length(fwidth(vMapUv / uTexel));
float sharp = 1.0 - smoothstep(0.6, 1.4, mag);
vec3 nb = (texture2D(map, vMapUv + vec2(uTexel.x, 0.0)).rgb + texture2D(map, vMapUv - vec2(uTexel.x, 0.0)).rgb
  + texture2D(map, vMapUv + vec2(0.0, uTexel.y)).rgb + texture2D(map, vMapUv - vec2(0.0, uTexel.y)).rgb) * 0.25;
diffuseColor.rgb = clamp(diffuseColor.rgb + (diffuseColor.rgb - nb) * 0.7 * sharp, 0.0, 1.0);
// ---------- Natur: Wiese, Erde, Sand und Fels statt der gezeichneten Papierfläche ----------
{
  vec3 src = diffuseColor.rgb;
  float lum = dot(src, vec3(0.2126, 0.7152, 0.0722));
  float hi = max(src.r, max(src.g, src.b));
  float lo = min(src.r, min(src.g, src.b));
  // Schrift (Ortsnamen) bleibt stehen: sehr dunkle Bildpunkte
  float ink = 1.0 - smoothstep(0.05, 0.11, lum);
  // hoch am Berg ist nichts gepflastert, auch wenn das Bild dort grau-hell ist
  float paved = gMask.g * (1.0 - smoothstep(140.0, 175.0, vCityY));
  float nat = (1.0 - gMask.r) * (1.0 - paved) * (1.0 - 0.6 * ink);
  // was das Bodenbild an dieser Stelle meint
  float isGreen = max(gMask.b, smoothstep(0.01, 0.06, src.g - max(src.r, src.b)));
  float isSand = smoothstep(0.12, 0.25, src.r - src.b) * smoothstep(0.45, 0.6, lum) * (1.0 - isGreen) * (1.0 - smoothstep(18.0, 35.0, vCityY));
  float isRock = smoothstep(0.08, 0.02, hi - lo) * smoothstep(0.55, 0.35, lum) * (1.0 - isGreen);
  vec3 n = normalize(vGroundN);
  float slope = 1.0 - n.y;
  float px = length(fwidth(vCityXZ));
  // Flecken großer und kleiner Ordnung
  float macro = gFbm(vCityXZ * 0.012, px * 0.012);
  float mid = gFbm(vCityXZ * 0.09 + 13.7, px * 0.09);
  float fine = gFbm(vCityXZ * 0.7 + 3.1, px * 0.7);
  float micro = gFbm(vCityXZ * vec2(3.2, 2.6) + 7.3, px * 3.2);
  // Wiese: saftig – trocken – dunkel gemischt
  vec3 lush = gLin(vec3(0.36, 0.43, 0.22));
  vec3 dry = gLin(vec3(0.55, 0.53, 0.36));
  vec3 dark = gLin(vec3(0.22, 0.29, 0.15));
  vec3 grass = mix(lush, dry, smoothstep(0.35, 0.75, macro) * (1.0 - 0.6 * isGreen));
  grass = mix(grass, dark, smoothstep(0.5, 0.8, mid) * 0.55);
  grass *= 0.82 + 0.3 * fine;
  grass *= 0.86 + 0.28 * micro;
  // Jahreszeit (wie die Laubkarten, treeCards cardSeason): Herbst strohig mit rostigen Laubflecken,
  // Frühling frisch grün mit verstreuten Blüten (aus der Ferne ausgeblendet, kein Flimmern)
  if (uAutumn > 0.001) {
    vec3 straw = gLin(vec3(0.60, 0.52, 0.30)) * (0.8 + 0.4 * fine);
    grass = mix(grass, straw, uAutumn * (0.3 + 0.4 * smoothstep(0.3, 0.7, macro)));
    float leaves = smoothstep(0.6, 0.82, gNoise(vCityXZ * 0.7 + 5.1) * 0.6 + micro * 0.4);
    grass = mix(grass, gLin(vec3(0.56, 0.31, 0.14)) * (0.8 + 0.4 * micro), leaves * uAutumn * 0.28);
  }
  if (uSpring > 0.001) {
    grass = mix(grass, gLin(vec3(0.36, 0.50, 0.19)) * (0.85 + 0.3 * fine), uSpring * 0.45);
    vec2 cell = floor(vCityXZ * 1.6);
    vec2 inCell = fract(vCityXZ * 1.6) - 0.5 - (vec2(gHash(cell + 3.1), gHash(cell + 7.7)) - 0.5) * 0.5;
    float bloom = step(0.86, gHash(cell)) * (1.0 - smoothstep(0.13, 0.2, length(inCell))) * (1.0 - smoothstep(0.2, 0.45, px));
    vec3 petal = gHash(cell + 1.3) > 0.5 ? gLin(vec3(0.96, 0.94, 0.86)) : gLin(vec3(0.95, 0.80, 0.25));
    grass = mix(grass, petal, bloom * uSpring * 0.85);
  }
  // Erde in Kahlstellen
  vec3 soil = gLin(vec3(0.42, 0.34, 0.24)) * (0.8 + 0.4 * fine);
  float bare = smoothstep(0.62, 0.78, mid * 0.6 + micro * 0.4) * (1.0 - isGreen) * 0.6;
  vec3 ground = mix(grass, soil, bare);
  // Sand (Strand, Uferwege)
  vec3 sand = gLin(vec3(0.80, 0.72, 0.55)) * (0.9 + 0.15 * fine + 0.08 * micro);
  ground = mix(ground, sand, isSand);
  // Fels: am Steilhang, in der Höhe und wo das Bild Fels meint – mit Schichten und Rissen
  float strata = gNoise(vec2(dot(vCityXZ, vec2(0.05, 0.03)), vCityY * 0.45 + mid * 2.0));
  vec3 rock = mix(gLin(vec3(0.45, 0.43, 0.40)), gLin(vec3(0.62, 0.60, 0.56)), strata);
  rock *= 0.75 + 0.35 * fine;
  rock *= 0.85 + 0.25 * micro;
  float alpine = smoothstep(150.0, 215.0, vCityY + mid * 30.0);
  float rockW = clamp(smoothstep(0.28, 0.45, slope + (mid - 0.5) * 0.25) + isRock + alpine * 0.6, 0.0, 1.0);
  ground = mix(ground, rock, rockW);
  // Mulden etwas dunkler, Kuppen heller (Großform)
  ground *= 0.9 + 0.2 * macro;
  diffuseColor.rgb = mix(src, ground, nat);
  // Wasser: echte Farbe statt der grauen Tusche – am Ufer flach und grünlich, weiter draußen
  // tief blaugrün. Die Tiefe schätzt eine verwischte Stufe der Wassermaske (≈ 12 Einheiten breit).
  float wetBlur = textureLod(uGroundMask, vMapUv, 3.5).r;
  float deepW = smoothstep(0.5, 0.97, wetBlur);
  vec3 shallowW = gLin(vec3(0.38, 0.42, 0.31));
  vec3 deepWater = gLin(vec3(0.15, 0.27, 0.30));
  vec3 water = mix(shallowW, deepWater, deepW) * (0.9 + 0.16 * mid);
  diffuseColor.rgb = mix(diffuseColor.rgb, water, gMask.r * (1.0 - ink));
  // Schaum am Ufer und an den Kaimauern: schmaler, unruhiger Saum, der langsam wandert
  float shore = gMask.r * (1.0 - smoothstep(0.42, 0.72, wetBlur));
  float fa = gNoise(vCityXZ * 0.32 + vec2(uTime * 0.13, -uTime * 0.09));
  float fb = gNoise(vCityXZ * 1.05 + vec2(-uTime * 0.21, uTime * 0.17));
  float foamK = shore * smoothstep(0.5, 0.78, fa * 0.55 + fb * 0.45 + (0.72 - wetBlur) * 0.6);
  diffuseColor.rgb = mix(diffuseColor.rgb, gLin(vec3(0.86, 0.88, 0.85)), foamK * 0.55 * (1.0 - ink) * (1.0 - smoothstep(0.3, 0.9, px)));
  // Spiegelbild der Ufer: Häuser und Bäume am Wasser (aus dem Kontaktschatten-Bild) spiegeln sich als
  // dunkle, leicht grünliche Säume – vom Betrachter weg gesucht, von der Dünung verwackelt
  vec2 rDir = normalize(vCityXZ - cameraPosition.xz + vec2(0.0001));
  float rWob = (gNoise(vCityXZ * vec2(0.09, 0.45) + vec2(uTime * 0.35, 0.0)) - 0.5) * 3.0;
  float refl = 0.0;
  if (uRefl > 0.5) for (int k = 1; k <= 6; k++) {
    vec2 q = vCityXZ + rDir * (float(k) * 3.5 + rWob) + vec2(rWob * 0.4, 0.0);
    float a = texture2D(uAo, vec2(q.x / uWorld.x, 1.0 - q.y / uWorld.y)).r;
    refl = max(refl, (1.0 - a) * (1.0 - float(k) * 0.11));
  }
  refl = clamp(refl * 2.0, 0.0, 1.0) * gMask.r * (1.0 - ink);
  // gespiegeltes Grün/Mauerwerk statt Himmel: olivgrün, der Himmelsglanz fällt dort weg
  diffuseColor.rgb = mix(diffuseColor.rgb, gLin(vec3(0.22, 0.30, 0.17)), refl * 0.7);
  gRefl = refl;
}
// Kontaktschatten: am Fuß der Häuser, in Gassen und unter Bäumen etwas dunkler (nicht auf dem Wasser)
diffuseColor.rgb *= mix(vec3(1.0), texture2D(uAo, vMapUv).rgb, 1.0 - gMask.r);
// Pflaster: versetzte Reihen, Fugen etwas dunkler, jeder Stein leicht anders
vec2 cp = vCityXZ * vec2(0.62, 0.9);
cp.x += mod(floor(cp.y), 2.0) * 0.5;
vec2 cf = fract(cp);
vec2 ce = min(cf, 1.0 - cf);
float seam = 1.0 - smoothstep(0.04, 0.13, min(ce.x, ce.y));
float stone = fract(sin(dot(floor(cp), vec2(12.9898, 78.233))) * 43758.5453);
float near = 1.0 - smoothstep(0.2, 0.5, length(fwidth(cp)));
diffuseColor.rgb *= 1.0 - gMask.g * (1.0 - smoothstep(140.0, 175.0, vCityY)) * near * (seam * 0.15 + stone * 0.06);
// Wasser: langsame Dünung, hell und dunkel im Wechsel
float swell = sin(dot(vCityXZ, vec2(0.09, 0.05)) + uTime * 1.1) + sin(dot(vCityXZ, vec2(-0.06, 0.11)) + uTime * 0.8)
  + 0.5 * sin(dot(vCityXZ, vec2(0.21, 0.17)) - uTime * 1.7);
float ripple = sin(dot(vCityXZ, vec2(0.55, 0.32)) - uTime * 2.3) * sin(dot(vCityXZ, vec2(-0.27, 0.61)) + uTime * 1.9);
diffuseColor.rgb *= 1.0 + gMask.r * (0.09 * swell + 0.05 * ripple);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Wasser spiegelt zum Horizont hin den Himmel (flacher Blick = mehr Spiegelung)
float facing = abs(dot(normalize(vViewPosition), normal));
float fres = pow(1.0 - facing, 3.0);
// (nur ein kühler Hauch, das Wasser muss als Wasser erkennbar bleiben)
outgoingLight += gMask.r * fres * (1.0 - gRefl) * 0.24 * vec3(0.7, 0.82, 0.95) * (0.2 + 0.8 * uDay);
// Glitzern auf dem Wasser: kleine helle Funken, tagsüber kräftig, nachts nur ein Schimmer
float g1 = sin(dot(vCityXZ, vec2(0.93, 0.27)) + uTime * 2.6) * sin(dot(vCityXZ, vec2(-0.33, 1.02)) - uTime * 2.1);
float g2 = sin(dot(vCityXZ, vec2(0.58, -0.72)) - uTime * 1.6 + swell);
// nur in wandernden Flecken, sonst wirken die Funken wie ein Raster
float glintPatch = sin(dot(vCityXZ, vec2(0.071, 0.043)) + uTime * 0.5) * sin(dot(vCityXZ, vec2(-0.052, 0.067)) - uTime * 0.4);
float glint = pow(max(0.0, g1) * max(0.0, g2), 8.0) * smoothstep(0.05, 0.5, glintPatch);
float glintNear = 1.0 - smoothstep(0.3, 0.8, length(fwidth(vCityXZ)));
outgoingLight += gMask.r * glint * glintNear * (0.55 * uDay + 0.05) * vec3(1.0, 0.97, 0.9);
#if NUM_DIR_LIGHTS > 0
// Sonnenglitzern: wo das Wasser die Sonne zum Betrachter spiegelt, eine helle, in Funken zerfallende
// Bahn (Wellen kippen die Fläche leicht). Folgt dem Sonnenstand, abends golden über die Bucht.
vec3 sunV = directionalLights[0].direction;
vec3 toEye = normalize(vViewPosition);
vec3 sunH = normalize(sunV + toEye);
float wn1 = gNoise(vCityXZ * 1.9 + vec2(uTime * 0.7, -uTime * 0.45)) - 0.5;
float wn2 = gNoise(vCityXZ * 2.6 + vec2(-uTime * 0.35, uTime * 0.8)) - 0.5;
vec3 wavN = normalize(normal + 0.5 * vec3(wn1, 0.0, wn2));
float sunSpec = pow(max(0.0, dot(wavN, sunH)), 400.0);
float sunWide = pow(max(0.0, dot(normal, sunH)), 60.0);
vec3 sunCol = directionalLights[0].color;
outgoingLight += gMask.r * (1.0 - gRefl * 0.6) * glintNear * (sunSpec * 0.9 + sunWide * 0.05) * sunCol;
#endif
#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'ground-detail';
  mat.needsUpdate = true;
}
/** Spiegelung der Ufer im Wasser: 6 Texturproben je Wasserpixel – auf Grafikstufe 0 aus */
export const groundRefl = { value: 1 };
/** Grafikstufe für Effekte im Boden-Shader */
export function setGroundDetail(q: number) {
  groundRefl.value = q > 0 ? 1 : 0;
}
