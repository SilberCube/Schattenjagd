/** Haltestellen in der Modellstadt: Platten, Masten, Schilder, Zielringe. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameMap, MapNode } from '../game';
import type { HeightFn } from './terrain3d';
import { signTexture, spotTexture } from './sceneTextures3d';


/** Höhe des kurzen Haltestellenmasts (Figur ≈ 33): das Schild sitzt obendrauf. */
export const POLE_H = 14;
/** Mast steht etwas neben der Feldmitte, damit die Figur frei steht. */
export const POLE_DX = -10;
export const POLE_DZ = -6;
/** Schildhöhe auf dem Bildschirm (CSS-Pixel) – von weit weg wächst das Schild bis dahin mit. */
export const SIGN_PX = 21;
/** Grenzen für den Maßstab (Welteinheiten je Texturpunkt): nah klein, weit weg nicht riesig. */
export const SIGN_MIN = 0.3;
export const SIGN_MAX = 3;

export interface NodeObj {
  node: MapNode;
  sign: THREE.Sprite;
  /** Schildgröße in Texturpunkten (wird je Bild auf die Entfernung umgerechnet) */
  signW: number;
  signH: number;
  /** Vergrößerung als Ziel bzw. Auswahl */
  signK: number;
  /** Steht eine sichtbare Figur auf dem Feld? (Draufsicht: Schild rückt nach Norden) */
  occupied: boolean;
  target: THREE.Mesh;
  glow: THREE.Sprite;
}

export function terrainNormal(h: HeightFn, x: number, z: number): THREE.Vector3 {
  const e = 4;
  const dx = h(x + e, z) - h(x - e, z);
  const dz = h(x, z + e) - h(x, z - e);
  return new THREE.Vector3(-dx, 2 * e, -dz).normalize();
}

/** Drehung, die „oben" auf die Geländenormale legt. */
export function tiltAt(h: HeightFn, x: number, z: number): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), terrainNormal(h, x, z));
}

/** Haltestellen: Steinplatten, Masten mit Schild, Zielringe, Glühen und unsichtbare Klickflächen; gibt die Masten zurück. */
export function createStations(map: GameMap, hf: HeightFn, glowTex: THREE.Texture, scene: THREE.Scene, hits: THREE.Object3D[], nodes: Map<number, NodeObj>): THREE.InstancedMesh {
  // Feld: flache Steinplatte mit einem Kreis aus dunkleren Randsteinen (statt eines hohen Zylinders)
  const discGeo = mergeGeometries([
    new THREE.CylinderGeometry(8, 8.3, 0.9, 32).translate(0, -0.25, 0),
    new THREE.CylinderGeometry(7.4, 7.4, 0.1, 32).translate(0, 0.25, 0),
  ]);
  const rimGeo = new THREE.RingGeometry(6.6, 7.7, 32).rotateX(-Math.PI / 2).translate(0, 0.31, 0);
  // Haltestellenmast: Fuß, schlanker Mast, Kappe unter dem Schild
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.9, 1.1, 0.8, 8).translate(0, -POLE_H / 2 + 0.4, 0),
    new THREE.CylinderGeometry(0.4, 0.45, POLE_H, 8),
    new THREE.CylinderGeometry(0.6, 0.6, 0.5, 8).translate(0, POLE_H / 2 - 0.6, 0),
  ]);
  const discMat = new THREE.MeshLambertMaterial({ color: '#ebe1c9' });
  const rimMat = new THREE.MeshLambertMaterial({ color: '#8f8575' });
  const poleMat = new THREE.MeshLambertMaterial({ color: '#3f4542' });
  const discs = new THREE.InstancedMesh(discGeo, discMat, map.nodes.length);
  const rims = new THREE.InstancedMesh(rimGeo, rimMat, map.nodes.length);
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, map.nodes.length);
  discs.receiveShadow = rims.receiveShadow = poles.castShadow = true;
  const m = new THREE.Matrix4();
  const ringGeo = new THREE.CircleGeometry(19, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const spotTex = spotTexture();
  const hitGeo = new THREE.CylinderGeometry(15, 15, POLE_H + 22, 10);
  hitGeo.translate(0, (POLE_H + 22) / 2, 0);
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

  map.nodes.forEach((n, i) => {
    const gy = hf(n.x, n.y);
    // Scheibe liegt am Hang schräg auf (sonst steckt sie halb im Berg)
    discs.setMatrixAt(i, m.compose(new THREE.Vector3(n.x, gy + 0.9, n.y), tiltAt(hf, n.x, n.y), new THREE.Vector3(1, 1, 1)));
    rims.setMatrixAt(i, m);
    // Mast etwas neben der Feldmitte, damit die Figur frei steht
    poles.setMatrixAt(i, m.makeTranslation(n.x + POLE_DX, hf(n.x + POLE_DX, n.y + POLE_DZ) + POLE_H / 2, n.y + POLE_DZ));
    const types = new Set(map.adjacency[n.id].map((c) => c.transport));
    const { tex, w, h } = signTexture(n.id, types);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
    const signW = w;
    const signH = h;
    sign.scale.set(signW * SIGN_MIN, signH * SIGN_MIN, 1);
    sign.position.set(n.x + POLE_DX, gy + POLE_H, n.y + POLE_DZ);
    sign.userData.node = n.id;
    const target = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fff', map: spotTex, transparent: true, depthWrite: false }));
    target.position.set(n.x, gy + 1.6, n.y);
    target.quaternion.copy(tiltAt(hf, n.x, n.y));
    target.visible = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.set(80, 80, 1);
    glow.position.set(n.x, gy + 8, n.y);
    glow.visible = false;
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.position.set(n.x, gy, n.y);
    hit.userData.node = n.id;
    // Nur zum Antippen da: unsichtbar spart je Feld einen Zeichenaufruf, der Raycaster trifft sie trotzdem
    hit.visible = false;
    scene.add(sign, target, glow, hit);
    hits.push(hit, sign);
    nodes.set(n.id, { node: n, sign, signW, signH, signK: 1, occupied: false, target, glow });
  });
  scene.add(discs, rims, poles);
  return poles;
}

/** Schilder je Bild auf die Entfernung umrechnen (immer gut lesbar), Draufsicht: flach über der Station, Zielringe wachsen. */
export function layoutSigns(nodes: Map<number, NodeObj>, poles: THREE.InstancedMesh | null, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, top: boolean, hf: HeightFn) {
  const px = renderer.domElement.clientHeight || 1;
  const tanHalf = Math.tan(((camera.fov / 2) * Math.PI) / 180);
  const cam = camera.position;
  if (poles) poles.visible = !top;
  // Draufsicht: Solange ein Feld gewählt werden soll, treten die übrigen Schilder zurück
  let choosing = false;
  for (const n of nodes.values()) if (n.target.visible) choosing = true;
  for (const n of nodes.values()) {
    const { x, y } = n.node;
    const sx = top ? x : x + POLE_DX;
    const sz = top ? y : y + POLE_DZ;
    const gy = hf(sx, sz);
    const dist = Math.hypot(cam.x - sx, cam.y - gy - POLE_H, cam.z - sz);
    // Welteinheiten je Bildschirmpixel in dieser Entfernung
    const perPx = (2 * dist * tanHalf) / px;
    const s = Math.min(SIGN_MAX, Math.max(SIGN_MIN, (SIGN_PX * perPx) / n.signH)) * n.signK;
    const w = n.signW * s;
    const h = n.signH * s;
    n.sign.scale.set(w, h, 1);
    if (top) {
      // flach über der Station; mit Figur darauf ein Stück nach Norden (oben)
      n.sign.position.set(x, gy + 36, n.occupied ? y - 9 - h / 2 : y);
    } else {
      n.sign.position.set(sx, gy + POLE_H + h / 2 - 0.5, sz);
    }
    (n.sign.material as THREE.SpriteMaterial).opacity = top && choosing && !n.target.visible ? 0.45 : 1;
    // Zielring: von oben läge er unter dem Schild – dann wächst er, bis er gut sichtbar
    // darum herum leuchtet, und Dächer verdecken ihn nicht
    const ring = n.target.material as THREE.MeshBasicMaterial;
    ring.depthTest = !top;
    n.target.renderOrder = top ? 5 : 0;
    let f = 1;
    if (top && n.target.visible) {
      const reach = n.occupied ? Math.hypot(w / 2, 9 + h) : Math.hypot(w, h) / 2;
      f = Math.max(1, (reach + 5 * perPx) / 13);
    }
    n.target.scale.set(f, 1, f);
    // Lichtfleck atmet sanft (alle im Gleichtakt), damit er auch auf hellem Pflaster auffällt
    ring.opacity = n.target.visible ? 0.86 + 0.14 * Math.sin(performance.now() / 380) : 1;
  }
}
