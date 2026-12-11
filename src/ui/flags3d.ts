/**
 * Wehende Fahnen: ein Tuch je Fahne als Instanz, im Vertex-Shader mit dem gemeinsamen Wind der
 * Laubkarten (cardWind) ausgerichtet und gewellt – bei Flaute hängt es schlaff, in Böen steht es
 * waagerecht und schlägt stärker. Fahnenmasten (falls nicht schon im Modell) als zweite Instanzgruppe.
 */
import * as THREE from 'three';
import { cardWind } from './treeCards';

export interface FlagSpot {
  /** Weltlage der oberen Ecke am Mast */
  pos: THREE.Vector3;
  /** Länge des Tuchs (Höhe = 0,6 × Länge) */
  size: number;
  color: string;
  /** eigener Mast dieser Höhe bis zum Boden unter `pos` (fehlt: Mast gehört zum Modell) */
  pole?: number;
}

const FLAG_H = 0.6;

/** Wind ausrichten und Welle bilden – Werte für Normale und Lage gemeinsam (Teil von beginnormal). */
const FLAG_COMMON = `#include <common>
uniform float uTime;
uniform vec3 uWind;`;

const FLAG_NORMAL = `
vec3 fIp = instanceMatrix[3].xyz;
float fPh = fIp.x * 0.13 + fIp.z * 0.07;
vec2 fD = vec2(uWind.x, uWind.z);
fD = length(fD) > 1e-4 ? normalize(fD) : vec2(1.0, 0.0);
float fWob = sin(uTime * 0.7 + fPh) * 0.22;
fD = vec2(cos(fWob) * fD.x - sin(fWob) * fD.y, sin(fWob) * fD.x + cos(fWob) * fD.y);
vec2 fN = vec2(-fD.y, fD.x);
float fS = clamp(uWind.y, 0.15, 1.0);
float fU = position.x;
float fK = uTime * (4.5 + 3.5 * fS) - fPh;
float fWave = (sin(fU * 7.0 - fK) * 0.10 + sin(fU * 13.0 - fK * 1.7) * 0.03) * fU * (0.6 + 0.6 * fS);
float fSlope = (cos(fU * 7.0 - fK) * 0.7 + cos(fU * 13.0 - fK * 1.7) * 0.39) * fU * (0.6 + 0.6 * fS);
float fDroop = (1.0 - fS) * 1.0;
vec3 objectNormal = normalize(vec3(fN.x, 0.0, fN.y) - vec3(fD.x, 0.0, fD.y) * fSlope);
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`;

const FLAG_VERTEX = `
vec3 transformed = vec3(
  fD.x * fU * cos(fDroop) + fN.x * fWave,
  position.y - fU * sin(fDroop),
  fD.y * fU * cos(fDroop) + fN.y * fWave);
#ifdef USE_ALPHAHASH
vPosition = vec3(position);
#endif`;

function flagMaterial(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = cardWind.uTime;
    shader.uniforms.uWind = cardWind.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', FLAG_COMMON)
      .replace('#include <beginnormal_vertex>', FLAG_NORMAL)
      .replace('#include <begin_vertex>', FLAG_VERTEX);
  };
  mat.customProgramCacheKey = () => 'fahne';
  return mat;
}

export function flagMeshes(spots: FlagSpot[], hf: (x: number, z: number) => number): THREE.Object3D[] {
  if (!spots.length) return [];
  // Tuch: x 0..1 vom Mast weg, y 0..-0,6 nach unten; fein unterteilt für die Welle
  const cloth = new THREE.PlaneGeometry(1, FLAG_H, 12, 2).translate(0.5, -FLAG_H / 2, 0);
  const flags = new THREE.InstancedMesh(cloth, flagMaterial(), spots.length);
  flags.name = 'fahnen';
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  spots.forEach((s, i) => {
    flags.setMatrixAt(i, m.makeScale(s.size, s.size, s.size).setPosition(s.pos));
    flags.setColorAt(i, col.set(s.color));
  });
  // Die Welle reicht über die ruhende Ebene hinaus: großzügige Hülle, sonst verschwinden Fahnen am Rand
  flags.computeBoundingSphere();
  flags.boundingSphere!.radius += Math.max(...spots.map((s) => s.size)) * 1.5;
  flags.frustumCulled = false;
  const out: THREE.Object3D[] = [flags];
  const poles = spots.filter((s) => s.pole);
  if (poles.length) {
    // weiß gestrichener Mast mit Knauf; Höhe 1, je Instanz gestreckt
    const shaft = new THREE.CylinderGeometry(0.12, 0.17, 1, 6).translate(0, 0.5, 0);
    const mast = new THREE.InstancedMesh(shaft, new THREE.MeshLambertMaterial({ color: '#e8e4dc' }), poles.length);
    const knob = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 8, 5), new THREE.MeshLambertMaterial({ color: '#c9a64a' }), poles.length);
    mast.name = 'fahnenmasten';
    knob.name = 'fahnenmasten-knauf';
    poles.forEach((s, i) => {
      const ground = hf(s.pos.x, s.pos.z);
      const top = s.pos.y + 0.3;
      mast.setMatrixAt(i, m.makeScale(1, top - ground, 1).setPosition(s.pos.x, ground, s.pos.z));
      knob.setMatrixAt(i, m.makeTranslation(s.pos.x, top + 0.15, s.pos.z));
    });
    for (const o of [mast, knob]) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.computeBoundingSphere();
      out.push(o);
    }
  }
  return out;
}
