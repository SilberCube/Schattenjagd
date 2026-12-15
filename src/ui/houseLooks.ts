/**
 * Viertelcharakter der Häuser ohne three.js: welches Generator-Haus in der Modellstadt Altstadt-Fachwerk,
 * Speicher, Gründerzeitbau, Neubau/Wohnheim, Reihenhaus oder Villa wird, und die Farbpaletten dazu.
 * Modellstadt (city3d.ts, buildings3d.ts) und Stadtplan (cityPlanExtras.ts) nutzen dieselbe Zuweisung.
 */
import { geoOf } from '../game';
import type { GameMap } from '../game';
import type { CityBox } from './cityGenerator';
import { HOUSE_SCALE, hash, storeys } from './houseBase3d';

export const BRICK_WALLS = new Set(['#d9a98a', '#e3b99b', '#cf9b7c', '#c98f72']);
/** Putzfarben des Stadtplans (alle fast gleich hell-beige) … */
export const PLASTER_WALLS = new Set(['#f0e2c6', '#e8d6b6', '#f4ead6', '#e2cfae', '#ecdcc0']);
/** … werden in 3D zu echten Putztönen: Kalkweiß, Creme, Ocker, Lachs, Salbei, Taubenblau, Sandstein */
/** Altstadt-Fachwerk: Gebälk, helle Gefache, rote Ziegel */
export const TIMBER = '#4a3326';
export const INFILL = ['#f2ead9', '#efe3c8', '#f4ecdc', '#eadbb8', '#f0e0c4', '#e9d9bf'];
export const OLD_ROOFS = ['#8f4a36', '#9a5540', '#7f4636', '#8a5a44', '#744538', '#94503a'];
/** Speicher: Schieferdächer, Ladeluken aus Holz */
export const SLATE = ['#4d5257', '#565b60', '#474a4f', '#5b5a58'];
/** Andere Ziegeltöne für einen Teil der neueren Satteldächer: engobiert dunkelbraun, hellrot, anthrazit, braun */
export const TILE_ALT = ['#5e3a2e', '#a65a3c', '#45484b', '#7d5a44', '#94452f'];
/** Gründerzeit: Sandstein, Ocker, Graugrün, Altrosa, Steingrau, Creme – Stuck jeweils heller */
export const GZ_WALLS = ['#dcc7a0', '#d6bb88', '#c9ccb6', '#dcbfab', '#cfc8ba', '#e4d6ba', '#cdb58f', '#c6c0b0'];
/** Neubau: helle, kühle Fassaden, je Haus eine Akzentfarbe für die Brüstungsfelder */
export const NEU_WALLS = ['#eef0ec', '#e9e6de', '#e1e6e8', '#f0ebe1', '#e6e9e2'];
export const NEU_ACCENT = ['#c98a6c', '#6d9a9a', '#d6b46a', '#8798b4', '#9bb07e', '#bf7b72'];
export const PLASTER_3D = ['#f1ebdf', '#efe4cc', '#ead7ac', '#e7cd96', '#ecd2bc', '#e4bea2', '#d9dcc6', '#cfd6d2', '#dcd6c8', '#e6dcc0', '#f0dcb4', '#d8c7a6'];

/** Ist das Haus ein Altstadt-Fachwerkhaus? (nur verputzte Satteldachhäuser) */
export const isOld = (box: CityBox, i: number, oldTown: (i: number) => boolean) => PLASTER_WALLS.has(box.roof.wall) && box.roof.kind === 'pitched' && oldTown(i);

/** Wie viele Einheiten ein Reihen-/Doppelhaus hat: die Fensterachsen der Längsseite müssen sich
 *  gleichmäßig teilen lassen, jede Einheit mindestens 4 breit (0 = keine Teilung) */
export function rowUnits(box: CityBox): number {
  const len = Math.max(box.w, box.d);
  const cols = Math.min(8, Math.floor(len / 3.6));
  for (const k of [3, 2]) if (cols % k === 0 && len / k >= 4) return k;
  return 0;
}

/**
 * Setzt box.look (und bei Wohnheimen die Höhe) wie in der Modellstadt und gibt zurück, welche Häuser
 * (nach Index in boxes) zur Altstadt zählen. boxes muss dieselbe Liste wie in city3d.ts sein.
 */
export function assignLooks(map: GameMap, boxes: CityBox[]): (i: number) => boolean {
  // Altstadt-Charakter fließend: Anteil der Altstadt in der Umgebung (9 Proben im Umkreis von 30)
  // als Wahrscheinlichkeit, dazu wenige Ausreißer anderswo – keine harten Viertelgrenzen
  const geo3 = geoOf(map);
  const oldShare = boxes.map((b) => {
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
  boxes.forEach((b, i) => {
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
  boxes.forEach((b, i) => {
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
  boxes.forEach((b, i) => {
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
  boxes.forEach((b, i) => {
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
  boxes.forEach((b, i) => {
    if (b.look || b.roof.kind !== 'pitched' || !PLASTER_WALLS.has(b.roof.wall) || isOld(b, i, oldTown)) return;
    let n = 0;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      const r = k === 8 ? 0 : 30;
      if (geo3.districtAt([b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r]).style === 'villen') n++;
    }
    if (hash(i + 91) < Math.max(0.03, (n / 9) * 0.85)) b.look = 'villa';
  });
  return oldTown;
}
