/**
 * Die Modellstadt als 3D-Körper: Boden (das Stadtbild ohne Häuser, mit Straßen und Linien),
 * Häuser als ein zusammengefasster Körper, Bäume als Instanzen, dazu der Kartensockel.
 * Häuser und Bäume kommen aus demselben Generator wie der 2D-Stadtplan – beide Ansichten
 * zeigen also dieselbe Stadt.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { coastX, geoOf, inShape, riverCenterY, riverHalfWidth } from '../game';
import type { GameMap } from '../game';
import { CityLabels } from './CityLayer';
import { COLORS, generateCitySvg } from './cityGenerator';
import type { CityBox, CityLawn, CityParts, CityTree } from './cityGenerator';
import { inkHex, inkify } from './inkStyle';
import { TRANSPORT_HEX, resolveTransportVars } from './theme';
import { TransitLayer } from './TransitLayer';
import { at, curveOf, tramTracks } from './transitGeometry';
import type { P } from './transitGeometry';
import { buildLandmarks, cleared, pavilionLamps } from './landmarks3d';
import { boxTouches, buildProps, streetLampXY } from './props3d';
import { buildVegetation } from './vegetation3d';
import { avenueTrees } from './avenues3d';
import { industryYards } from './industry3d';
import { streetFurniture } from './streetFurniture3d';
import { cardSeason, cardWind } from './treeCards';
import { laundryMesh, type LaundryPiece } from './laundry3d';
import { windAt } from './life3d';
import { loadShapes } from './glbShapes';
import { buildHouseKit } from './houseKit3d';
import { buildRoads } from './roads3d';
import { bridgeLampXY, buildBridges } from './bridges3d';
import { contactShadeTexture, noShade } from './contactShade';
import { buildDiorama, DIORAMA_BOTTOM } from './diorama3d';
import { ferryRoute, resample } from './waterway';
import { heightOf, isFlat } from './terrain3d';
import type { HeightFn } from './terrain3d';

/** Häuser etwas höher als im Schrägbild – als Modell wirkt das stimmiger. */
export const HOUSE_SCALE = 1.7;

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
async function groundCanvas(map: GameMap, scale: number, parts: CityParts): Promise<{ canvas: HTMLCanvasElement; mask: HTMLCanvasElement }> {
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
interface GroundUniforms {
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
function groundDetail(mat: THREE.MeshLambertMaterial, u: GroundUniforms) {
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

/** Alle Häuser als ein Körper (ein Zeichenaufruf). */
/** Grundhöhe eines Hauses am Hang: oberste Ecke (das Haus soll nicht im Hang versinken), Wände reichen bis unter die tiefste. */
function footing(box: CityBox, hf: HeightFn): { top: number; low: number } {
  const cos = Math.cos(box.ang);
  const sin = Math.sin(box.ang);
  let top = -Infinity;
  let low = Infinity;
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = box.cx + ((u * box.w) / 2) * cos - ((v * box.d) / 2) * sin;
    const y = box.cy + ((u * box.w) / 2) * sin + ((v * box.d) / 2) * cos;
    const h = hf(x, y);
    top = Math.max(top, h);
    low = Math.min(low, h);
  }
  return { top, low };
}

/** Stockwerke eines Hauses (wie bei den Fenstern): Anzahl und Höhe je Geschoss. */
export function storeys(H: number): { rows: number; cellH: number } {
  const rows = Math.max(1, Math.min(4, Math.floor(H / 5)));
  return { rows, cellH: (H - 0.8) / rows };
}

const BRICK = inkHex('#9a5440', 0.45);
/** Oberflächenarten der Häuser – der Shader legt je Art ein feines Muster darüber */
const SURF = { none: 0, plaster: 1, brick: 2, tiles: 3, flat: 4, stone: 5, glass: 6 } as const;
/** 0 = Tag … 1 = Nacht: Glas in den Häusern selbst (Eckerker) leuchtet wie die Wandfenster */
const houseNight = { value: 0 };
/** Spiegelung der Ufer im Wasser: 6 Texturproben je Wasserpixel – auf Grafikstufe 0 aus */
const groundRefl = { value: 1 };
/** Grafikstufe für Effekte im Boden-Shader */
export function setGroundDetail(q: number) {
  groundRefl.value = q > 0 ? 1 : 0;
}
const BRICK_WALLS = new Set(['#d9a98a', '#e3b99b', '#cf9b7c', '#c98f72']);
/** Putzfarben des Stadtplans (alle fast gleich hell-beige) … */
const PLASTER_WALLS = new Set(['#f0e2c6', '#e8d6b6', '#f4ead6', '#e2cfae', '#ecdcc0']);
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
const EAVE = 0.7;

/**
 * Alle Häuser als ein Körper (ein Zeichenaufruf). Mit Sockel, Gesimsen zwischen den Geschossen,
 * Dachüberstand samt Untersicht, Schornsteinen auf manchen Satteldächern und Dachaufbauten auf
 * großen Flachdächern. Der Hausfuß ist etwas dunkler – als läge dort der Schatten der Nachbarn.
 * Gibt zusätzlich die Schornsteinköpfe zurück, aus denen es raucht.
 */
/** Ist das Haus ein Altstadt-Fachwerkhaus? (nur verputzte Satteldachhäuser) */
const isOld = (box: CityBox, i: number, oldTown: (i: number) => boolean) => PLASTER_WALLS.has(box.roof.wall) && box.roof.kind === 'pitched' && oldTown(i);
/** Wandfarbe eines Hauses in 3D */
function houseWall(box: CityBox, i: number, old: boolean): string {
  if (old) return shadeHex(INFILL[Math.floor(hash(i + 29) * INFILL.length)], 0.92);
  if (box.look === 'neubau') return shadeHex(NEU_WALLS[Math.floor(hash(i + 37) * NEU_WALLS.length)], 0.95);
  if (box.look === 'gruenderzeit') return shadeHex(GZ_WALLS[Math.floor(hash(i + 31) * GZ_WALLS.length)], 0.9 + hash(i + 33) * 0.08);
  return PLASTER_WALLS.has(box.roof.wall) ? shadeHex(PLASTER_3D[Math.floor(hash(i + 29) * PLASTER_3D.length)], 0.9) : inkHex(box.roof.wall, 0.45);
}
/** Dachfarbe eines Hauses in 3D (leicht unterschiedlich getönt) */
function houseRoof(box: CityBox, i: number, old: boolean): string {
  if (box.look === 'speicher' || (box.look === 'villa' && hash(i + 47) < 0.45)) return shadeHex(SLATE[Math.floor(hash(i + 43) * SLATE.length)], 0.92 + hash(i + 17) * 0.14);
  if (old) return shadeHex(OLD_ROOFS[Math.floor(hash(i + 41) * OLD_ROOFS.length)], 0.9 + hash(i + 17) * 0.16);
  // ein Teil der Dächer mit anderer Eindeckung, damit die Dachlandschaft gewachsen wirkt
  if (box.roof.kind === 'pitched' && hash(i + 191) < 0.22) return shadeHex(TILE_ALT[Math.floor(hash(i + 193) * TILE_ALT.length)], 0.92 + hash(i + 17) * 0.14);
  return shadeHex(inkHex(box.roof.color, 0.45), 0.94 + hash(i + 17) * 0.12);
}
/** Firsthöhe über der Traufe (Altstadt: steile Giebel in leicht verschiedenen Höhen) */
function roofRise(box: CityBox, i: number, old: boolean): number {
  return Math.min(box.w, box.d) * (old ? 0.56 + hash(i + 53) * 0.14 : 0.42);
}

function buildingsMesh(boxes: CityBox[], hf: HeightFn, oldTown: (i: number) => boolean = () => false): { mesh: THREE.Mesh; smoke: THREE.Vector3[]; wallLamps: THREE.Vector3[]; laundry: LaundryPiece[] } {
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

/** Bäume, Nadelbäume und Felsen als Instanzen (je Art ein Zeichenaufruf). */
function treeMeshes(trees: CityTree[], hf: HeightFn): THREE.Object3D[] {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const color = new THREE.Color();
  const make = (geo: THREE.BufferGeometry, base: string, list: CityTree[], place: (t: CityTree, i: number) => [number, number, number, number]) => {
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), Math.max(1, list.length));
    mesh.count = list.length;
    list.forEach((t, i) => {
      const [y, sx, sy, rot] = place(t, i);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      m.compose(p.set(t.x, y + hf(t.x, t.y), t.y), q, s.set(sx, sy, sx));
      mesh.setMatrixAt(i, m);
      color.set(base).multiplyScalar(0.85 + ((i * 7919) % 100) / 400);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const leafy = trees.filter((t) => t.kind === 'tree');
  const conifers = trees.filter((t) => t.kind === 'conifer');
  const rocks = trees.filter((t) => t.kind === 'rock');
  const crown = new THREE.IcosahedronGeometry(1, 1);
  const trunk = new THREE.CylinderGeometry(0.16, 0.22, 1, 6);
  trunk.translate(0, 0.5, 0);
  const cone = new THREE.ConeGeometry(1, 1, 7);
  cone.translate(0, 0.5, 0);
  const stone = new THREE.DodecahedronGeometry(1, 0);
  return [
    make(trunk, '#6b4a2e', leafy, (t) => [0, t.r, t.r * 1.6, 0]),
    make(crown, inkHex(COLORS.treeDark, 0.55), leafy, (t, i) => [t.r * 2.3, t.r * 1.25, t.r * 1.15, i]),
    make(cone, inkHex('#2b5f35', 0.55), conifers, (t, i) => [0, t.r * 1.1, t.r * 4.2, i]),
    make(stone, '#a59d8a', rocks, (t, i) => [t.r * 0.2, t.r * 1.2, t.r * 0.7, i]),
  ];
}

/**
 * Flaches Band entlang einer Punktfolge (Kartenkoordinaten), `y` über dem Boden.
 * `dash`: [Strich, Lücke] in Karteneinheiten für gestrichelte Linien.
 */
function ribbon(lines: P[][], width: number, y: number, dash?: [number, number], hf: HeightFn = () => 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const quad = (a0: P, b0: P) => {
    // am Hang in kurze Stücke teilen, damit das Band dem Gelände folgt
    const steps = Math.max(1, Math.ceil(Math.hypot(b0.x - a0.x, b0.y - a0.y) / 8));
    for (let k = 0; k < steps; k++) {
      const a = { x: a0.x + ((b0.x - a0.x) * k) / steps, y: a0.y + ((b0.y - a0.y) * k) / steps };
      const b = { x: a0.x + ((b0.x - a0.x) * (k + 1)) / steps, y: a0.y + ((b0.y - a0.y) * (k + 1)) / steps };
      piece(a, b);
    }
  };
  const piece = (a: P, b: P) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (width / 2);
    const ny = (dx / len) * (width / 2);
    // nach oben zeigende Dreiecke (gegen den Uhrzeigersinn von oben gesehen)
    const ya = y + hf(a.x, a.y);
    const yb = y + hf(b.x, b.y);
    pos.push(a.x - nx, ya, a.y - ny, b.x + nx, yb, b.y + ny, b.x - nx, yb, b.y - ny);
    pos.push(a.x - nx, ya, a.y - ny, a.x + nx, ya, a.y + ny, b.x + nx, yb, b.y + ny);
  };
  for (const pts of lines) {
    if (!dash) {
      for (let i = 0; i < pts.length - 1; i++) quad(pts[i], pts[i + 1]);
      // runde Gelenke sparen wir uns: kleine Überlappung an jedem Punkt
      continue;
    }
    // gestrichelt: entlang der Bogenlänge Stücke ausschneiden
    const [on, off] = dash;
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let t = 0;
      while (t < len) {
        const phase = s % (on + off);
        const step = Math.min(len - t, phase < on ? on - phase : on + off - phase);
        if (phase < on) {
          const p = (u: number): P => ({ x: a.x + ((b.x - a.x) * u) / len, y: a.y + ((b.y - a.y) * u) / len });
          quad(p(t), p(t + step));
        }
        t += step;
        s += step;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Tram, Metro und Fähre als farbige Bänder über dem Boden – im Stadtbild allein gehen die
 * dünnen Linien von der Seite gesehen unter. Die Metro fährt unter der Stadt: sie scheint
 * durch die Häuser hindurch (halb durchsichtig, immer sichtbar).
 */
/** Linienzug seitlich versetzt (positiv = links in Laufrichtung). */
function offsetLine(pts: P[], d: number): P[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    return { x: p.x - (dy / l) * d, y: p.y + (dx / l) * d };
  });
}

function transitMeshes(map: GameMap, hf: HeightFn): THREE.Object3D[] {
  // am Hang etwas höher, sonst taucht das Band zwischen den Stützpunkten ins Gelände
  const lift = isFlat(hf) ? 0 : 1.2;
  const rb = (lines: P[][], width: number, y: number, dash?: [number, number]) => ribbon(lines, width, y + lift, dash, hf);
  const pos = new Map(map.nodes.map((n) => [n.id, n]));
  const sample = (t: 'metro' | 'faehre' | 'seilbahn') =>
    map.edges
      .filter((e) => e.transport === t)
      .map((e) => {
        const cv = curveOf(e, pos, map);
        return Array.from({ length: 33 }, (_, i) => at(cv, i / 32));
      });
  const edge = '#f8f0db';
  const out: THREE.Object3D[] = [];
  const add = (g: THREE.BufferGeometry, color: string, opts: THREE.MeshBasicMaterialParameters = {}, order = 0) => {
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...opts }));
    m.renderOrder = order;
    out.push(m);
  };
  const tram = tramTracks(map).map((t) => t.pts);
  if (tram.length) {
    add(rb(tram, 6.2, 0.9), edge, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    add(rb(tram, 3.8, 1.1), TRANSPORT_HEX.tram, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    // Schienen im Band (Spur wie die Räder der Blender-Tram): blanker Kopf, daneben die dunkle Rille
    const rails = tram.flatMap((line) => [offsetLine(line, 1.9), offsetLine(line, -1.9)]);
    add(rb(rails, 0.62, 1.1), '#4a4440', { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    add(rb(rails, 0.26, 1.1), '#b9b4aa', { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  }
  const metro = sample('metro');
  if (metro.length) {
    const xray = { transparent: true, depthTest: false, depthWrite: false };
    add(rb(metro, 9, 1.2), edge, { ...xray, opacity: 0.35 }, 3);
    add(rb(metro, 5.5, 1.3), TRANSPORT_HEX.metro, { ...xray, opacity: 0.7 }, 4);
    add(rb(metro, 1.6, 1.4, [6, 7]), '#e6d6ff', { ...xray, opacity: 0.9 }, 5);
  }
  // Fähre nur übers Wasser; vom Feld zum Anleger ein feiner Fußweg
  const routes = map.edges.filter((e) => e.transport === 'faehre').map((e) => ferryRoute(map, e));
  const ferry = routes.map((r) => resample(r.water, 8));
  if (ferry.length) {
    add(rb(ferry, 5.6, 1.0, [9, 7]), edge, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    add(rb(ferry, 3.6, 1.2, [9, 7]), TRANSPORT_HEX.faehre, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const paths = routes.flatMap((r) => [resample(r.landA, 4), resample(r.landB, 4)]);
    add(rb(paths, 1.5, 1.2, [2, 4]), TRANSPORT_HEX.faehre, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, transparent: true, opacity: 0.8 });
  }
  const cable = sample('seilbahn');
  if (cable.length) add(rb(cable, 3.2, 1.2), TRANSPORT_HEX.seilbahn);
  return out;
}


// ---------- Nachts: Fenster, Laternen, Leuchtturm ----------

/** Glühen um eine Lampe (für Laternen). */
function glowCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,230,160,1)');
  grad.addColorStop(0.3, 'rgba(255,190,90,0.5)');
  grad.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Lichtfleck einer Laterne auf dem Boden: hell in der Mitte, weich auslaufend. */
function poolCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,214,150,0.95)');
  grad.addColorStop(0.45, 'rgba(255,190,110,0.42)');
  grad.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Spiegelstreifen einer Laterne im nassen Pflaster. Jede Instanz sitzt am Fuß einer Laterne; das
 * Rechteck wird im Vertex-Shader zur Kamera hin ausgerichtet und dorthin gelegt, wo der Strahl zur
 * gespiegelten Lampe (11,4 unter dem Boden) den Boden trifft – von dort zum Betrachter hin gestreckt.
 * In Pfützen (gleiches Rauschen wie im Straßen-Shader) glänzt er hell, sonst nur matt.
 */
function lampStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'laternenspiegel',
    side: THREE.DoubleSide,
    uniforms: { uStrength: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    vertexShader: `
varying vec2 vQuad;
varying vec2 vXZ;
void main() {
  // Kamera im Raum der Instanz (am Hang geneigt wie der Lichtfleck)
  mat4 world = modelMatrix * instanceMatrix;
  vec3 cam = (inverse(world) * vec4(cameraPosition, 1.0)).xyz;
  vec2 toCam = cam.xz;
  float D = max(length(toCam), 1.0);
  vec2 dir = toCam / D;
  vec2 side = vec2(-dir.y, dir.x);
  float H = max(cam.y, 1.0);
  float r = D * 11.4 / (H + 11.4);
  // Streifen von knapp vor dem Laternenfuß bis über den Spiegelpunkt hinaus, schmal
  float a = position.z + 0.5;
  float along = mix(r * 0.25, min(r * 1.9, D * 0.8), a);
  float width = 2.6 + r * 0.04;
  vec3 local = vec3(dir.x * along + side.x * position.x * width, 0.05, dir.y * along + side.y * position.x * width);
  vQuad = vec2(position.x * 2.0, a);
  vec4 wp = instanceMatrix * vec4(local, 1.0);
  vXZ = wp.xz;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * wp;
}`,
    fragmentShader: `
uniform float uStrength;
varying vec2 vQuad;
varying vec2 vXZ;
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  // Pfützen wie im Straßen-Shader
  vec2 pq = vXZ * 0.11;
  vec2 pi = floor(pq);
  vec2 pf = fract(pq);
  pf = pf * pf * (3.0 - 2.0 * pf);
  float pn = mix(mix(hash2(pi), hash2(pi + vec2(1.0, 0.0)), pf.x), mix(hash2(pi + vec2(0.0, 1.0)), hash2(pi + vec2(1.0, 1.0)), pf.x), pf.y);
  float pud = smoothstep(0.66, 0.74, pn);
  float across = exp(-vQuad.x * vQuad.x * 5.0);
  float ends = smoothstep(0.0, 0.25, vQuad.y) * (1.0 - smoothstep(0.55, 1.0, vQuad.y));
  // feine Kräuselung quer zum Streifen
  float rip = 0.7 + 0.3 * sin(vQuad.y * 38.0 + hash2(floor(vXZ * 0.5)) * 6.28);
  float k = across * ends * rip * mix(0.28, 1.0, pud) * uStrength;
  gl_FragColor = vec4(vec3(1.0, 0.78, 0.48) * k * 1.4, 1.0);
}`,
  });
}

/** Kleiner Zufall, aber jedes Mal gleich (Fenster sollen nicht bei jedem Laden anders leuchten). */
const hash = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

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

function windowsMesh(boxes: CityBox[], hf: HeightFn): Windows {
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

interface Lamps {
  objects: THREE.Object3D[];
  /** wet: 0 trocken … 1 nass (Lichtflecken spiegeln sich heller und breiter im nassen Pflaster) */
  setLight(k: number, wet?: number): void;
  /** Ab Stufe 1 gusseiserne Laternen aus Blender (props.glb), Stufe 0 die einfachen Formen */
  setDetail(q: number): void;
}

/** Straßenlaternen alle paar Dutzend Meter am Straßenrand; nachts glühen sie. */
function streetLamps(map: GameMap, hf: HeightFn, wallLamps: THREE.Vector3[] = []): Lamps {
  const spots: THREE.Vector3[] = streetLampXY(map).map(([x, y]) => new THREE.Vector3(x, hf(x, y), y));
  // Parklaternen um die Musikpavillons
  for (const [x, y] of pavilionLamps(map)) spots.push(new THREE.Vector3(x, hf(x, y), y));
  // Laternen an den Brückenenden (auf dem Gehweg)
  for (const [x, y] of bridgeLampXY(map)) spots.push(new THREE.Vector3(x, hf(x, y), y));
  const poleGeo = new THREE.CylinderGeometry(0.35, 0.45, 11, 5);
  poleGeo.translate(0, 5.5, 0);
  const headGeo = new THREE.BoxGeometry(2.2, 1.2, 2.2);
  headGeo.translate(0, 11.4, 0);
  const poles = new THREE.InstancedMesh<THREE.BufferGeometry>(poleGeo, new THREE.MeshLambertMaterial({ color: '#3b3732' }), Math.max(1, spots.length));
  const headMat = new THREE.MeshBasicMaterial({ color: '#6b665e' });
  const heads = new THREE.InstancedMesh<THREE.BufferGeometry>(headGeo, headMat, Math.max(1, spots.length));
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => {
    m.makeTranslation(p.x, p.y, p.z);
    poles.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
  });
  poles.count = heads.count = spots.length;
  poles.castShadow = true;
  const glowGeo = new THREE.BufferGeometry().setFromPoints(spots.map((p) => p.clone().setY(p.y + 11.4)));
  const glowMat = new THREE.PointsMaterial({
    size: 30,
    map: glowCanvas(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const glow = new THREE.Points(glowGeo, glowMat);
  glow.visible = false;
  // Wandlaternen an den Häusern: Glas als Instanzen (Farbe wie die Laternenköpfe), kleiner Schein
  const wallGlassGeo = new THREE.BoxGeometry(0.4, 0.5, 0.4);
  const wallGlass = new THREE.InstancedMesh<THREE.BufferGeometry>(wallGlassGeo, headMat, Math.max(1, wallLamps.length));
  wallLamps.forEach((p, i) => wallGlass.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  wallGlass.count = wallLamps.length;
  const wallGlowMat = glowMat.clone();
  wallGlowMat.size = 9;
  const wallGlow = new THREE.Points(new THREE.BufferGeometry().setFromPoints(wallLamps), wallGlowMat);
  wallGlow.visible = false;
  // Lichtkegel nachts: weicher, warmer Fleck auf Gehweg und Pflaster unter jeder Laterne, am Hang
  // nach dem Gelände geneigt; knapp über dem Gehweg, damit nichts flimmert
  const poolGeo = new THREE.PlaneGeometry(19, 19);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolCanvas(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const pools = new THREE.InstancedMesh<THREE.BufferGeometry>(poolGeo, poolMat, Math.max(1, spots.length));
  const lift = isFlat(hf) ? 0 : 0.6;
  const nrm = new THREE.Vector3();
  const qq = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const upY = new THREE.Vector3(0, 1, 0);
  spots.forEach((p, i) => {
    nrm.set(-(hf(p.x + 2, p.z) - hf(p.x - 2, p.z)) / 4, 1, -(hf(p.x, p.z + 2) - hf(p.x, p.z - 2)) / 4).normalize();
    qq.setFromUnitVectors(upY, nrm);
    pools.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y + 0.62 + lift, p.z), qq, one));
  });
  pools.count = spots.length;
  pools.visible = false;
  pools.renderOrder = 2;
  // Spiegelung im nassen Pflaster: ein Lichtstreifen je Laterne, der zum Betrachter hin zeigt
  // (dort, wo das gespiegelte Licht den Boden trifft) und in Pfützen am stärksten glänzt
  const streakMat = lampStreakMaterial();
  const streakGeo = new THREE.PlaneGeometry(1, 1);
  streakGeo.rotateX(-Math.PI / 2);
  const streaks = new THREE.InstancedMesh<THREE.BufferGeometry>(streakGeo, streakMat, Math.max(1, spots.length));
  for (let i = 0; i < spots.length; i++) {
    pools.getMatrixAt(i, m);
    streaks.setMatrixAt(i, m);
  }
  streaks.count = spots.length;
  streaks.visible = false;
  streaks.renderOrder = 3;
  streaks.frustumCulled = false;
  const off = new THREE.Color('#6b665e');
  const on = new THREE.Color('#ffe3a0');
  // Gusseiserne Laterne (Mast mit Gestell und Dach, Glas eigens, damit es nachts leuchtet)
  let fine: { pole: THREE.BufferGeometry; head: THREE.BufferGeometry } | null = null;
  let level = 1;
  const apply = () => {
    const f = fine && level > 0 ? fine : null;
    poles.geometry = f ? f.pole : poleGeo;
    heads.geometry = f ? f.head : headGeo;
    poles.boundingSphere = heads.boundingSphere = null;
  };
  loadShapes('props', 0.35)
    .then((s) => {
      const pole = s.get('laterne_mast');
      const head = s.get('laterne_glas');
      if (pole && head) {
        fine = { pole, head };
        apply();
      }
    })
    .catch(() => {});
  return {
    objects: [poles, heads, glow, wallGlass, wallGlow, pools, streaks],
    setDetail(q: number) {
      level = q;
      apply();
    },
    setLight(k: number, wet = 0) {
      headMat.color.copy(off).lerp(on, Math.min(1, k * 1.6));
      glow.visible = wallGlow.visible = pools.visible = k > 0.05;
      poolMat.opacity = Math.min(1, k * 1.2);
      // nasses Pflaster spiegelt die Laterne: Lichtfleck deutlich heller (additiv, Farbe über 1), warm
      // getönt, damit der Kern nicht ins Weiße kippt
      poolMat.color.setRGB(1 + 1.0 * wet, 1 + 0.75 * wet, 1 + 0.4 * wet);
      glowMat.opacity = Math.min(1, k * 1.1);
      wallGlowMat.opacity = Math.min(1, k * 0.9);
      const sk = Math.min(1, k * 1.2) * Math.min(1, wet * 1.5);
      streakMat.uniforms.uStrength.value = sk;
      streaks.visible = sk > 0.03;
    },
  };
}

/** Leuchtturm auf der Mole an der Flussmündung (Nebelhafen); nachts kreist sein Lichtkegel. */
function lighthouse(x: number, my: number, y = 0): { group: THREE.Group; setLight(k: number): void; tick(now: number): void } {
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: '#f1ece0' });
  const red = new THREE.MeshLambertMaterial({ color: '#b8452f' });
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(4.6 - i * 0.35, 5 - i * 0.35, 7, 16), i % 2 ? red : white);
    seg.position.y = 3.5 + i * 7;
    seg.castShadow = true;
    g.add(seg);
  }
  const lampMat = new THREE.MeshBasicMaterial({ color: '#ffd76a' });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 5, 12), lampMat);
  lamp.position.y = 44.5;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.4, 5, 12), red);
  cap.position.y = 49.5;
  // Lichtkegel: Spitze in der Lampe, öffnet sich nach +x und leicht nach unten
  const beamGeo = new THREE.ConeGeometry(30, 260, 24, 1, true);
  beamGeo.translate(0, -130, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff0c0',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.rotation.z = -0.1;
  const pivot = new THREE.Group();
  pivot.position.y = 44.5;
  pivot.add(beam);
  pivot.visible = false;
  g.add(lamp, cap, pivot);
  g.position.set(x, y, my);
  return {
    group: g,
    setLight(k: number) {
      pivot.visible = k > 0.08;
      beamMat.opacity = 0.16 * Math.min(1, k * 1.3);
      lampMat.color.set('#d9c690').lerp(new THREE.Color('#fff2c4'), k);
    },
    tick(now: number) {
      if (pivot.visible) pivot.rotation.y = now / 2600;
    },
  };
}

/** Leuchtturm: Nebelhafen auf der Mole, Nebelinsel am Ostkap; die Felsenburg hat keinen. */
function lighthouseFor(map: GameMap, hf: HeightFn) {
  const id = geoOf(map).id;
  if (id === 'nebelhafen') {
    const my = riverCenterY(1400) - riverHalfWidth(1400) - 6;
    return lighthouse(coastX(my) - 4 + 58, my);
  }
  if (id === 'nebelinsel') {
    const z = geoOf(map).zones.find((x) => x.id === 'leuchtturm');
    const c = z && z.shape.type === 'ellipse' ? z.shape : { cx: 1050, cy: 398 };
    return lighthouse(c.cx, c.cy, hf(c.cx, c.cy));
  }
  return null;
}

/**
 * Burg Felsenstein auf dem Gipfel bzw. die Burgruine der Nebelinsel: Ringmauer mit Ecktürmen
 * und Bergfried. Die Ruine ist niedriger, ohne Dächer und mit Lücken in der Mauer.
 */
function castle(map: GameMap, hf: HeightFn): THREE.Group | null {
  const zone = geoOf(map).zones.find((z) => z.kind === 'burg' || z.kind === 'ruine');
  if (!zone || zone.shape.type !== 'ellipse') return null;
  const ruin = zone.kind === 'ruine';
  const { cx, cy, rx, ry } = zone.shape;
  const g = new THREE.Group();
  const stone = new THREE.MeshLambertMaterial({ color: ruin ? '#9c958a' : '#b5ab98' });
  const roof = new THREE.MeshLambertMaterial({ color: '#7a3b2c' });
  const base = hf(cx, cy);
  const wx = rx * 0.62;
  const wz = ry * 0.62;
  const wallH = ruin ? 9 : 16;
  const add = (m: THREE.Mesh) => {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  // Mauern (Ruine: jede zweite Mauer mit Lücke)
  const walls: [number, number, number, number][] = [
    [0, -wz, wx * 2, 4], [0, wz, wx * 2, 4], [-wx, 0, 4, wz * 2], [wx, 0, 4, wz * 2],
  ];
  walls.forEach(([x, z, w, d], i) => {
    const parts = ruin && i % 2 === 0 ? [[-0.3, 0.4], [0.35, 0.3]] : [[0, 1]];
    for (const [off, len] of parts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w > d ? w * len : w, wallH * (ruin ? 0.6 + 0.4 * len : 1), d > w ? d * len : d), stone);
      m.position.set(cx + x + (w > d ? off * w : 0), base + (wallH * (ruin ? 0.6 + 0.4 * len : 1)) / 2 - 3, cy + z + (d > w ? off * d : 0));
      add(m);
    }
  });
  // Ecktürme
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.2, wallH + 10, 12), stone);
    t.position.set(cx + sx * wx, base + (wallH + 10) / 2 - 3, cy + sz * wz);
    add(t);
    if (!ruin) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(7, 11, 12), roof);
      c.position.set(cx + sx * wx, base + wallH + 7 + 5.5 - 3, cy + sz * wz);
      add(c);
    }
  }
  // Bergfried
  const keepH = ruin ? 20 : 38;
  const keep = new THREE.Mesh(new THREE.BoxGeometry(16, keepH, 16), stone);
  keep.position.set(cx + wx * 0.25, base + keepH / 2 - 3, cy - wz * 0.2);
  add(keep);
  if (!ruin) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(13, 16, 4), roof);
    c.rotation.y = Math.PI / 4;
    c.position.set(cx + wx * 0.25, base + keepH + 8 - 3, cy - wz * 0.2);
    add(c);
    // Fahne auf dem Bergfried, weht im Wind (siehe tick)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 18, 6), new THREE.MeshLambertMaterial({ color: '#3a3632' }));
    pole.position.set(cx + wx * 0.25, base + keepH + 21, cy - wz * 0.2);
    const clothGeo = new THREE.PlaneGeometry(12, 7, 8, 1);
    clothGeo.translate(6, 0, 0);
    const flag = new THREE.Mesh(clothGeo, new THREE.MeshLambertMaterial({ color: '#b3262f', side: THREE.DoubleSide }));
    flag.position.set(cx + wx * 0.25, base + keepH + 26, cy - wz * 0.2);
    g.add(pole, flag);
    g.userData.flag = flag;
  }
  return g;
}

export interface City3D {
  group: THREE.Group;
  /** Geländehöhe an einer Kartenstelle */
  height: HeightFn;
  /** Schornsteine (Dachspitzen einiger Häuser) für den Rauch */
  chimneys: THREE.Vector3[];
  /** 0 = heller Tag … 1 = tiefe Nacht (Fenster, Laternen, Leuchtturm); hour: Spieluhr (Fenster gehen spät nach und nach aus) */
  setLight(k: number, wet?: number, hour?: number): void;
  /** In jedem Bild: Lichter, die an- und ausgehen, kreisender Leuchtturm; Kameraort für die Baumfassungen */
  tick(now: number, camera?: THREE.Vector3): void;
  /** Grafikstufe 0–2: Nahbereich für feine Bäume und den Häuser-Baukasten */
  setDetail(q: number): void;
  dispose(): void;
}

/**
 * Baut die Modellstadt. `maxTexture`: größte Texturkante des Geräts (Tablets oft 4096).
 * Dauert je nach Gerät ein bis drei Sekunden (das Umfärben des Bodens).
 */
export async function buildCity3D(map: GameMap, maxTexture: number, anisotropy: number): Promise<City3D> {
  const parts: CityParts = { boxes: [], trees: [], lawns: [], vines: [] };
  // Wahrzeichen laden, während das Stadtbild entsteht
  const marksP = buildLandmarks(map, heightOf(map));
  const scale = Math.min(3, maxTexture / Math.max(map.width, map.height));
  const { canvas, mask } = await groundCanvas(map, scale, parts);
  const maskTex = new THREE.CanvasTexture(mask);
  maskTex.colorSpace = THREE.NoColorSpace;
  const groundU: GroundUniforms = {
    uTime: { value: 0 },
    uDay: { value: 1 },
    uGroundMask: { value: maskTex },
    uTexel: { value: new THREE.Vector2(1 / canvas.width, 1 / canvas.height) },
    uAo: { value: noShade() },
    uWorld: { value: new THREE.Vector2(map.width, map.height) },
    uRefl: groundRefl,
  };
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;

  const group = new THREE.Group();
  const hf = heightOf(map);
  const flat = isFlat(hf);
  // Boden: flach eine Fläche, sonst ein Netz alle ~7 Einheiten, das dem Gelände folgt
  const sx = flat ? 1 : Math.ceil(map.width / 7);
  const sz = flat ? 1 : Math.ceil(map.height / 7);
  const groundGeo = new THREE.PlaneGeometry(map.width, map.height, sx, sz);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(map.width / 2, 0, map.height / 2);
  if (!flat) {
    const gp = groundGeo.attributes.position;
    for (let i = 0; i < gp.count; i++) gp.setY(i, hf(gp.getX(i), gp.getZ(i)));
    groundGeo.computeVertexNormals();
  }
  const groundMat = new THREE.MeshLambertMaterial({ map: tex });
  groundDetail(groundMat, groundU);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.name = 'ground';

  // Sockel: die Karte liegt wie eine Modellplatte auf dem Schreibtisch
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(map.width + 24, 6, map.height + 24),
    new THREE.MeshLambertMaterial({ color: '#6f5a40' }),
  );
  // Oberseite deutlich unter dem Boden – sonst flimmern Boden und Sockel bei großem Abstand ineinander
  slab.position.set(map.width / 2, DIORAMA_BOTTOM - 3, map.height / 2);
  // Schnittkante am Kartenrand: Erdschichten, Fels und Wasser im Querschnitt bis hinunter zur Platte
  const md = mask.getContext('2d')!.getImageData(0, 0, mask.width, mask.height).data;
  const diorama = buildDiorama(map, hf, (x, y) => {
    const mx = Math.min(mask.width - 1, Math.max(0, Math.floor((x / map.width) * mask.width)));
    const my = Math.min(mask.height - 1, Math.max(0, Math.floor((y / map.height) * mask.height)));
    return md[(my * mask.width + mx) * 4] > 127;
  });
  slab.receiveShadow = true;

  // Wo ein Wahrzeichen steht, entfallen die einfachen Klötze und Bäume des Generators
  const marks = await marksP;
  parts.boxes = parts.boxes.filter((b) => !cleared(marks.clears, b.cx, b.cy));
  parts.trees = parts.trees.filter((t) => !cleared(marks.clears, t.x, t.y));
  // Parks etwas lichten: die Hälfte der Bäume weg, damit Wiesen, Wege und Bänke sichtbar werden
  const parks = geoOf(map).zones.filter((z) => z.kind === 'park');
  parts.trees = parts.trees.filter((t) => {
    if (!parks.some((z) => inShape([t.x, t.y], z.shape))) return true;
    const h = Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453;
    return h - Math.floor(h) > 0.5;
  });
  // Kleinkram: Grabsteine, Bänke, Marktstände (die Stände ersetzen die Buden-Klötze)
  const props = await buildProps(map, parts.trees, hf, parts.boxes, parts.lawns ?? []);
  if (props) parts.boxes = parts.boxes.filter((b) => !cleared(props.clears, b.cx, b.cy) && !props.replaced.has(b));
  const plantClears = props ? [...props.treeClears, ...props.plantClears] : [];
  if (plantClears.length) parts.trees = parts.trees.filter((t) => !cleared(plantClears, t.x, t.y));
  // Metro-Abgänge: auch Häuser, die nur mit einer Ecke hineinragen, entfallen
  if (props?.treeClears.length) parts.boxes = parts.boxes.filter((b) => !boxTouches(props.treeClears, b));
  // Alleebäume in Villen- und Gründerzeitstraßen (nur 3D)
  parts.trees.push(...avenueTrees(map, parts.boxes, parts.trees, plantClears));
  // Industrieviertel: Laderampen, Ladegleise, Güterwagen auf den Hofseiten der Hallen
  const yards = industryYards(map, parts.boxes, hf, plantClears);
  plantClears.push(...yards.clears);
  parts.trees = parts.trees.filter((t) => !cleared(yards.clears, t.x, t.y));
  // Litfaßsäulen, Briefkästen, Telefonzellen, Handkarren (nur 3D)
  const furniture = streetFurniture(map, parts.boxes, parts.trees, hf, [...plantClears, ...(props?.clears ?? []), ...(props?.treeClears ?? [])]);
  plantClears.push(...furniture.clears);
  group.add(furniture.group);
  // Altstadt-Charakter fließend: Anteil der Altstadt in der Umgebung (9 Proben im Umkreis von 30)
  // als Wahrscheinlichkeit, dazu wenige Ausreißer anderswo – keine harten Viertelgrenzen
  const geo3 = geoOf(map);
  const oldShare = parts.boxes.map((b) => {
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'altstadt') n++;
    }
    return n / 9;
  });
  const oldTown = (i: number) => hash(i + 71) < Math.max(0.03, oldShare[i] * 0.85);
  // Kanal- und Hafenviertel: Backsteinhäuser ab zwei Geschossen werden zu Speichern (fließend wie oben)
  parts.boxes.forEach((b, i) => {
    if (!BRICK_WALLS.has(b.roof.wall) || b.roof.kind !== 'pitched' || storeys(b.H * HOUSE_SCALE).rows < 2) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'kanal') n++;
    }
    if (hash(i + 83) < Math.max(0.04, (n / 9) * 0.8)) b.look = 'speicher';
  });
  // Blockrand (Gründerzeit): verputzte Altbauten und flache Mietshäuser ab zwei Geschossen bekommen
  // Stuck, Quaderputz und Gründerzeitfarben – ebenso fließend nach dem Anteil in der Umgebung
  parts.boxes.forEach((b, i) => {
    if (b.look || isOld(b, i, oldTown) || BRICK_WALLS.has(b.roof.wall) || storeys(b.H * HOUSE_SCALE).rows < 2) return;
    if (b.roof.kind !== 'pitched' && b.roof.kind !== 'flat') return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'blockrand') n++;
    }
    // flache Mietshäuser nur in Blockrand-Nähe (ein Ausreißer im Neubaugebiet sähe falsch aus)
    const p = b.roof.kind === 'flat' && n === 0 ? 0 : Math.max(0.03, (n / 9) * 0.85);
    if (hash(i + 89) < p) b.look = 'gruenderzeit';
  });
  // Neubauviertel: flache Häuser ab drei Geschossen mit hellen Fassaden und Brüstungsfeldern (fließend)
  const uni = geo3.districts.find((d) => d.name === 'Universitätsviertel');
  parts.boxes.forEach((b, i) => {
    if (b.look || b.roof.kind !== 'flat' || PLASTER_WALLS.has(b.roof.wall) || BRICK_WALLS.has(b.roof.wall)) return;
    // Universitätsviertel: die flachen Häuser nahe der Mitte werden Studentenwohnheime im Neubaustil
    // (Brüstungsfelder, Balkonreihen, ein Geschoss höher) – nach außen hin seltener, keine harte Grenze
    const dorm = uni ? Math.max(0, 1 - Math.hypot(b.cx - uni.cx, b.cy - uni.cy) / 130) * 0.9 : 0;
    if (hash(i + 97) < dorm) {
      b.H = Math.max(b.H, 15.5 / HOUSE_SCALE);
      b.look = 'neubau';
      return;
    }
    if (storeys(b.H * HOUSE_SCALE).rows < 3) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'neubau') n++;
    }
    if (hash(i + 93) < Math.max(0.05, (n / 9) * 0.9)) b.look = 'neubau';
  });
  // Wohnviertel: verputzte Satteldachhäuser werden zu Doppel- und Reihenhäusern (fließend)
  parts.boxes.forEach((b, i) => {
    if (b.look || b.roof.kind !== 'pitched' || !PLASTER_WALLS.has(b.roof.wall) || isOld(b, i, oldTown) || rowUnits(b) < 2) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'wohn') n++;
    }
    if (hash(i + 95) < Math.max(0.03, (n / 9) * 0.7)) b.look = 'reihen';
  });
  // Villenviertel: verputzte Satteldachhäuser bekommen Walmdach, teils Schiefer und Türmchen (fließend)
  parts.boxes.forEach((b, i) => {
    if (b.look || b.roof.kind !== 'pitched' || !PLASTER_WALLS.has(b.roof.wall) || isOld(b, i, oldTown)) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'villen') n++;
    }
    if (hash(i + 91) < Math.max(0.03, (n / 9) * 0.85)) b.look = 'villa';
  });
  const windows = windowsMesh(parts.boxes, hf);
  const tower = lighthouseFor(map, hf);
  // Jedes zwölfte Haus mit Satteldach raucht aus seinem Schornstein
  const houses = buildingsMesh(parts.boxes, hf, oldTown);
  const lamps = streetLamps(map, hf, houses.wallLamps);
  const washing = laundryMesh(houses.laundry);
  const chimneys = [...houses.smoke, ...marks.smoke];
  // Bäume aus Blender; lädt die Datei nicht, die einfachen Formen
  const plants = await buildVegetation(map, parts.trees, hf, {
    lawns: (parts.lawns ?? []).filter((l) => !cleared(marks.clears, l.x, l.y)),
    boxes: parts.boxes,
    vines: parts.vines,
    avoid: plantClears,
  });
  // Fensterrahmen, Türen, Gauben, Balkone aus Blender (nur in Kameranähe)
  const kit = await buildHouseKit(map, parts.boxes, {
    slots: (box) => wallWindows(box, hf),
    storeys,
    roofTop: (box) => footing(box, hf).top + box.H * HOUSE_SCALE,
    roofColor: (i) => houseRoof(parts.boxes[i], i, isOld(parts.boxes[i], i, oldTown)),
    wallColor: (i) => houseWall(parts.boxes[i], i, isOld(parts.boxes[i], i, oldTown)),
    roofRise: (i) => roofRise(parts.boxes[i], i, isOld(parts.boxes[i], i, oldTown)),
    oldTown: (i) => isOld(parts.boxes[i], i, oldTown),
    scale: HOUSE_SCALE,
    eave: EAVE,
  }, hf);
  if (kit) group.add(...kit.objects);
  // Straßen als echte Körper (scharf aus jeder Nähe)
  // Kontaktschatten erst jetzt: Häuser und Bäume stehen fest (Wahrzeichen und Kleinkram haben Platz geschaffen)
  groundU.uAo.value = contactShadeTexture(map, parts.boxes, parts.trees, yards.stains);
  group.add(...buildRoads(map, hf, tex, groundU.uAo.value));
  const bridges = buildBridges(map, hf);
  if (bridges) group.add(bridges);
  group.add(ground, slab, diorama, houses.mesh, windows.mesh, ...lamps.objects, ...(plants?.objects ?? treeMeshes(parts.trees, hf)), ...transitMeshes(map, hf));
  // Die einfache Burg nur, wenn das Blender-Modell nicht geladen hat
  const fort = marks.models.has('burg') || marks.models.has('ruine') ? null : castle(map, hf);
  if (fort) group.add(fort);
  if (tower) group.add(tower.group);
  group.add(marks.group);
  if (props) group.add(...props.objects);
  if (yards.mesh) group.add(yards.mesh);
  if (washing) group.add(washing);
  marks.setLight(0);
  windows.setLight(0);
  lamps.setLight(0);
  tower?.setLight(0);
  const flag = fort?.userData.flag as THREE.Mesh | undefined;
  const flagBase = flag ? Float32Array.from(flag.geometry.attributes.position.array) : null;

  return {
    group,
    height: hf,
    chimneys,
    setLight(k: number, wet = 0, hour = 12) {
      groundU.uDay.value = 1 - k;
      marks.setLight(k);
      windows.setLight(k, lateness(hour));
      lamps.setLight(k, wet);
      tower?.setLight(k);
      kit?.setLight(k);
      houseNight.value = k;
    },
    setDetail(q: number) {
      plants?.setDetail(q);
      kit?.setDetail(q);
      props?.setDetail(q);
      lamps.setDetail(q);
    },
    tick(now: number, camera?: THREE.Vector3) {
      if (camera) {
        plants?.update(camera, now);
        kit?.update(camera, now);
      }
      groundU.uTime.value = (now / 1000) % 3600;
      props?.tick(now);
      // Pflanzen wiegen sich im selben Wind, der den Rauch treibt
      const wind = windAt(now);
      cardWind.uTime.value = (now / 1000) % 3600;
      cardWind.uWind.value.set(Math.cos(wind.a), wind.s, -Math.sin(wind.a));
      windows.tick(now);
      marks.tick(now);
      tower?.tick(now);
      if (flag && flagBase) {
        // Welle läuft vom Mast zum Ende der Fahne
        const p = flag.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = flagBase[i * 3];
          p.setZ(i, Math.sin(x * 0.55 - now / 180) * x * 0.12);
        }
        p.needsUpdate = true;
      }
    },
    dispose() {
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
          (x as THREE.PointsMaterial).map?.dispose();
          x.dispose();
        });
      });
      tex.dispose();
      maskTex.dispose();
    },
  };
}
