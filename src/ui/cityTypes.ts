/** Gemeinsame Typen und Farben des Stadtplans und der Modellstadt (Generator-Häuser, Bäume, Rasenflecken). */
import type { DistrictStyle } from '../game';

export const COLORS = {
  ground: '#e9e4d5',
  /** Weinberg: Erde zwischen den Zeilen und Laub der Reben */
  vineSoil: '#b49c76',
  vine: '#5f8a34',
  water: '#4ea9de',
  waterDeep: '#3a96cf',
  waterEdge: '#2f7fb4',
  ripple: '#86c9ee',
  quay: '#a5a49c',
  grass: '#86c75c',
  lawn: '#cfe1ad',
  park: '#7cc152',
  parkEdge: '#5ea23a',
  path: '#f4efdf',
  pavement: '#e4ded0',
  treeDark: '#3d8b2e',
  treeLight: '#6dbd44',
};

export type RoofKind = 'pitched' | 'flat' | 'saw';
export interface Roof {
  kind: RoofKind;
  color: string;
  wall: string;
}

export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + ((1 << 24) + (c((n >> 16) & 255) << 16) + (c((n >> 8) & 255) << 8) + c(n & 255)).toString(16).slice(1);
}

/** Ein Gebäude für die 3D-Ansicht: Mittelpunkt, Drehung, Grundriss und Höhe in Karteneinheiten. */
export interface CityBox {
  cx: number;
  cy: number;
  ang: number;
  w: number;
  d: number;
  H: number;
  roof: Roof;
  /** Nur 3D: besonderes Aussehen (Speicher mit Ladeluken, Gründerzeit mit Stuck, Villa mit Walmdach), vom Generator nicht gesetzt */
  look?: 'speicher' | 'gruenderzeit' | 'villa' | 'neubau' | 'reihen';
}

/** Baum, Nadelbaum oder Felsbrocken für die 3D-Ansicht. */
export interface CityTree {
  x: number;
  y: number;
  r: number;
  kind: 'tree' | 'conifer' | 'rock';
}

/** Rasenfleck im Garten oder Hof (für Blumenbeete und Hecken in 3D). */
export interface CityLawn {
  x: number;
  y: number;
  r: number;
  style: DistrictStyle;
}

/** Was der Generator für die 3D-Ansicht sammelt. */
export interface CityParts {
  boxes: CityBox[];
  trees: CityTree[];
  /** Gärten und Höfe – optional, nur wenn gesammelt werden soll */
  lawns?: CityLawn[];
  /** Rebstöcke der Weinberge (Lage und Zeilenrichtung) – optional */
  vines?: { x: number; y: number; ang: number }[];
}
