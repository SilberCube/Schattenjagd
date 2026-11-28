/** Rein optische Ausgestaltung des Stadtplans Nebelhafen (keine Spielregeln). */

export type Pt = [number, number];

export type DistrictStyle = 'altstadt' | 'villen' | 'wohn' | 'blockrand' | 'industrie' | 'kanal';

export interface District {
  name: string;
  /** Zentrum – jeder Häuserblock gehört zum nächstgelegenen Viertel auf derselben Flussseite. */
  cx: number;
  cy: number;
  side: 'N' | 'S';
  /** Drehung des Straßenrasters in Grad. */
  angle: number;
  style: DistrictStyle;
}

export const DISTRICTS: District[] = [
  { name: 'Westend', cx: 120, cy: 180, side: 'N', angle: 7, style: 'villen' },
  { name: 'Nordstadt', cx: 320, cy: 120, side: 'N', angle: -6, style: 'wohn' },
  { name: 'Altstadt', cx: 500, cy: 230, side: 'N', angle: -3, style: 'altstadt' },
  { name: 'Bahnhofsviertel', cx: 700, cy: 150, side: 'N', angle: 14, style: 'blockrand' },
  { name: 'Ostend', cx: 900, cy: 200, side: 'N', angle: 9, style: 'wohn' },
  { name: 'Kanalviertel', cx: 120, cy: 530, side: 'S', angle: -9, style: 'kanal' },
  { name: 'Südstadt', cx: 430, cy: 560, side: 'S', angle: 4, style: 'blockrand' },
  { name: 'Werft', cx: 840, cy: 520, side: 'S', angle: -14, style: 'industrie' },
];

export interface Area {
  kind: 'park' | 'friedhof';
  name?: string;
  points: Pt[];
  pond?: { cx: number; cy: number; rx: number; ry: number };
}

export const AREAS: Area[] = [
  {
    kind: 'park',
    name: 'Stadtpark',
    points: [[484, 92], [548, 90], [544, 168], [472, 166]],
    pond: { cx: 512, cy: 126, rx: 18, ry: 10 },
  },
  { kind: 'park', name: 'Nordpark', points: [[772, 104], [826, 98], [830, 160], [778, 168]] },
  { kind: 'park', name: 'Südpark', points: [[496, 570], [544, 552], [538, 630], [494, 628]] },
  { kind: 'park', points: [[874, 566], [924, 562], [918, 630], [872, 628]] },
  { kind: 'friedhof', name: 'Alter Friedhof', points: [[286, 556], [344, 556], [334, 612], [290, 610]] },
];

/** Besondere Flächen (Wahrzeichen). Dort entstehen keine normalen Häuserblocks. */
export const MARKTPLATZ = { x: 468, y: 222, w: 74, h: 50 };
export const BAHNHOF = { x: 664, y: 214, w: 80, h: 54 };
export const STADION = { cx: 902, cy: 125, rx: 21, ry: 31 };
export const DOCK = { x: 868, y: 376, w: 36, h: 28 };
export const CONTAINER_YARD = { x: 961, y: 438, w: 30, h: 70 };
export const LEUCHTTURM = { x: 1050, y: 449 };

/** Bahnstrecke: vom Hauptbahnhof nach Süden über den Fluss durch die Werft. */
export const RAILWAY: Pt[] = [
  [704, 268],
  [705, 330],
  [706, 400],
  [708, 480],
  [706, 560],
  [702, 640],
  [700, 730],
];
/** Abstellgleise im Güterbahnhof. */
export const SIDINGS: Pt[][] = [
  [[707, 555], [716, 570], [718, 615], [711, 630]],
  [[707, 560], [724, 578], [726, 610], [712, 626]],
];

/** Kanäle im Kanalviertel. */
export const CANALS: Pt[][] = [
  [[124, 372], [122, 430], [112, 470], [126, 540], [138, 600], [132, 730]],
  [[-10, 586], [60, 583], [126, 578], [180, 582], [232, 576]],
];

export interface Label {
  text: string;
  x: number;
  y: number;
  size: number;
  rotate?: number;
  kind: 'district' | 'water' | 'park' | 'landmark';
}

export const LABELS: Label[] = [
  { text: 'WESTEND', x: 128, y: 240, size: 15, kind: 'district' },
  { text: 'NORDSTADT', x: 318, y: 128, size: 16, kind: 'district', rotate: -6 },
  { text: 'ALTSTADT', x: 414, y: 238, size: 14, kind: 'district' },
  { text: 'BAHNHOFSVIERTEL', x: 690, y: 108, size: 10, kind: 'district', rotate: 8 },
  { text: 'OSTEND', x: 886, y: 232, size: 15, kind: 'district', rotate: 8 },
  { text: 'KANALVIERTEL', x: 175, y: 465, size: 12, kind: 'district', rotate: -8 },
  { text: 'SÜDSTADT', x: 412, y: 476, size: 16, kind: 'district' },
  { text: 'WERFT', x: 796, y: 480, size: 15, kind: 'district', rotate: -10 },
  { text: 'Nebel', x: 222, y: 362, size: 17, kind: 'water' },
  { text: 'Nebel', x: 560, y: 360, size: 17, kind: 'water' },
  { text: 'Hauptbahnhof', x: 704, y: 206, size: 9, kind: 'landmark' },
  { text: 'Marktplatz', x: 505, y: 281, size: 8, kind: 'landmark' },
  { text: 'Stadion', x: 902, y: 166, size: 8, kind: 'landmark' },
  { text: 'Trockendock', x: 886, y: 412, size: 7, kind: 'landmark' },
  { text: 'Leuchtturm', x: 1050, y: 472, size: 8, kind: 'landmark' },
];

/** Straßennamen: [Feld A, Feld B, Name] – werden auf die Rad-Straße zwischen A und B geschrieben. */
export const STREET_NAMES: [number, number, string][] = [
  [1, 2, 'Nordring'],
  [2, 3, 'Lindenallee'],
  [3, 4, 'Rosenweg'],
  [6, 7, 'Parkweg'],
  [7, 8, 'Bahnhofstraße'],
  [22, 23, 'Schmiedgasse'],
  [28, 29, 'Am Deich'],
  [31, 32, 'Kanalstraße'],
  [33, 34, 'Brückenstraße'],
  [36, 37, 'Werftstraße'],
  [39, 40, 'Hafenstraße'],
  [54, 55, 'Mühlenweg'],
  [56, 57, 'Südring'],
  [12, 22, 'Gartenweg'],
  [45, 55, 'Parkallee'],
];

/** Küstenlinie am Ostrand (x in Abhängigkeit von y). */
export function coastX(y: number): number {
  return 996 + Math.sin(y / 45) * 7 + Math.sin(y / 13) * 2;
}

/** Hafen-Molen (Rechtecke, die ins Hafenbecken ragen). */
export const PIERS = [
  { x: 990, y: 400, w: 48, h: 9 },
  { x: 990, y: 445, w: 62, h: 9 },
  { x: 990, y: 520, w: 40, h: 9 },
  { x: 990, y: 230, w: 44, h: 9 },
];
