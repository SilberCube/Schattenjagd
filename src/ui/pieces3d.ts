/** Spielfiguren der Modellstadt. */
import * as THREE from 'three';
import type { RideKind } from './vehicles3d';
import { accentColor, figureFor, figureGeometries, hatColor } from './figures3d';


export const SCHATTEN_RED = '#ff2e4d';

export interface Walk {
  pts: THREE.Vector3[];
  cum: number[];
  start: number;
  dur: number;
  kind: RideKind;
  /** Fähre: Wegstrecke (von, bis), auf der das Boot fährt – davor und danach geht die Figur zu Fuß */
  board?: [number, number];
  /** Blickrichtung des Fahrzeugs (gedämpft) und Zeit des letzten Bildes */
  yaw: number;
  last: number;
}

export interface Piece {
  group: THREE.Group;
  body: THREE.Group;
  solid: THREE.Material[];
  ghost: THREE.Material;
  ring: THREE.Mesh;
  label: THREE.Sprite;
  labelText: string;
  key: string | null;
  walk: Walk | null;
  isGhost: boolean;
  /** Fahrzeuge, in denen die Figur mitfährt (bei Bedarf gebaut) */
  rides: Partial<Record<RideKind, THREE.Group>>;
  /** Nebelschleier unter dem Schemen des Schattens */
  mist: THREE.Sprite | null;
  /** Lichthof in Spielerfarbe – nachts sieht man die Figur so von Weitem */
  halo: THREE.Sprite;
  /** Grundfarbe für das Leuchten bei Nacht */
  glowColor: THREE.Color;
}

/** Spielfigur aus Holz mit Lack, Hut, Ring, Namensschild, Lichthof (Schatten: Nebelschleier). */
export function createPiece(index: number, color: string, env: THREE.Texture, figures: ReturnType<typeof figureGeometries>, mistTex: THREE.Texture, haloTex: THREE.Texture, scene: THREE.Scene, dark: number): Piece {
  const schatten = index === 0;
  const base = schatten ? '#2a2d36' : color;
  // Holzfigur: matt lackiert; Hut (und Gürtel) in dunklerem Ton
  // Lackschicht: klare Glanzlichter über der Farbe, gespiegelt wird ein weiches Studiolicht
    const mat = new THREE.MeshPhysicalMaterial({
    color: base, roughness: 0.5, metalness: 0.04, clearcoat: 0.7, clearcoatRoughness: 0.18, envMap: env, envMapIntensity: 0.09, side: THREE.DoubleSide,
  });
  if (schatten) mat.emissive.set('#3a0710');
  // Hut wie Filz: matt, mit weichem Schimmer an den Rändern
  const hatMat = new THREE.MeshPhysicalMaterial({
    color: hatColor(color, schatten), roughness: 0.78, metalness: 0, sheen: 1, sheenRoughness: 0.45, sheenColor: hatColor(color, schatten).clone().lerp(new THREE.Color('#ffffff'), 0.25), envMap: env, envMapIntensity: 0.05, side: THREE.DoubleSide,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: accentColor(color, schatten), roughness: 0.45, metalness: 0.02, clearcoat: 0.4, clearcoatRoughness: 0.3, envMap: env, envMapIntensity: 0.08, side: THREE.DoubleSide,
  });
  const ghost = new THREE.MeshStandardMaterial({ color: SCHATTEN_RED, transparent: true, opacity: 0.35, roughness: 0.6, depthWrite: false });
  const body = new THREE.Group();
  for (const part of figureFor(figures, index)) {
    const m = new THREE.Mesh(part.geo, part.part === 'hat' ? hatMat : part.part === 'accent' ? accentMat : mat);
    m.userData.solid = m.material;
    m.castShadow = true;
    body.add(m);
  }
  body.scale.setScalar(1.08);
  const ringGeo = new THREE.RingGeometry(12, 15.5, 40);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: schatten ? SCHATTEN_RED : color, transparent: true, depthWrite: false }));
  ring.position.y = 1.8;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false }));
  label.scale.set(11, 11, 1);
  label.position.y = 44;
  label.renderOrder = 10;
  const group = new THREE.Group();
  group.add(body, ring, label);
  let mist: THREE.Sprite | null = null;
  if (schatten) {
    mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, depthWrite: false }));
    mist.scale.set(54, 30, 1);
    mist.position.y = 9;
    mist.visible = false;
    group.add(mist);
  }
  const glowColor = new THREE.Color(schatten ? SCHATTEN_RED : color);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: haloTex, color: glowColor, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  halo.scale.set(70, 70, 1);
  halo.position.y = 16;
  halo.visible = false;
  group.add(halo);
  group.visible = false;
  scene.add(group);
  const piece: Piece = { group, body, solid: [mat], ghost, ring, label, labelText: '', key: null, walk: null, isGhost: false, rides: {}, mist, halo, glowColor };
  pieceNight(piece, dark);
  return piece;
}

/** Nachtglanz der Figur: k = 0 Tag … 1 Nacht. */
export function pieceNight(piece: Piece, k: number) {
  const mat = piece.solid[0] as THREE.MeshStandardMaterial;
  const schatten = piece.mist !== null;
  // Schatten: tagsüber dunkelrotes Glimmen, nachts dunkler – eine dunkle Gestalt vor rotem Lichthof;
  // Detektive leuchten nachts in ihrer eigenen Farbe
  if (schatten) mat.emissive.set('#3a0710').lerp(new THREE.Color('#0c0204'), k);
  else mat.emissive.set('#000000').lerp(piece.glowColor, k * 0.55);
  (piece.ghost as THREE.MeshStandardMaterial).emissive.copy(piece.glowColor).multiplyScalar(0.25 + 0.4 * k);
  piece.halo.visible = k > 0.05;
  (piece.halo.material as THREE.SpriteMaterial).opacity = Math.min(1, k) * (schatten ? 0.55 : 0.75);
}
