/**
 * Flatternde Wäsche an den Altstadt-Leinen: jedes Stück eine Instanz eines fein unterteilten Tuchs,
 * im Vertex-Shader mit dem gemeinsamen Wind der Laubkarten (cardWind) ausgelenkt – oben an der Leine
 * fest, unten schwingt es quer zur Leine, dazu ein leichtes Flattern entlang des Stücks.
 * Ersetzt die starren Wäschestücke, die bisher Teil des Häuserkörpers waren.
 */
import * as THREE from 'three';
import { cardWind } from './treeCards';

export interface LaundryPiece {
  /** linke und rechte obere Ecke an der Leine */
  a: [number, number, number];
  c: [number, number, number];
  /** Höhe des Stücks */
  h: number;
  /** waagerechte Richtung quer zur Leine (Einheitsvektor) */
  nx: number;
  nz: number;
  color: string;
}

const COMMON = `#include <common>
uniform float uTime;
uniform vec3 uWind;`;

/** Auslenkung quer zur Leine (lokales z, Weltmaß), gemeinsam für Normale und Lage */
const NORMAL = `
vec3 lIp = instanceMatrix[3].xyz;
float lPh = lIp.x * 0.37 + lIp.z * 0.23;
vec3 lN = instanceMatrix[2].xyz;
vec2 lW = vec2(uWind.x, uWind.z);
float lS = clamp(uWind.y, 0.0, 1.0);
float lPush = dot(length(lW) > 1e-4 ? normalize(lW) : vec2(0.0), normalize(lN.xz)) * (0.15 + 0.55 * lS);
float lD = -position.y;
float lK = uTime * (2.2 + 2.5 * lS) + lPh;
float lFl = sin(lK + position.x * 5.0) * 0.6 + sin(lK * 1.9 - position.x * 9.0) * 0.25;
float lHgt = length(instanceMatrix[1].xyz);
float lAmp = (lPush + lFl * (0.06 + 0.12 * lS)) * lHgt;
float lZ = lAmp * lD * lD;
float lDzDy = -2.0 * lAmp * lD / max(lHgt, 0.1);
vec3 objectNormal = normalize(vec3(0.0, -lDzDy * 0.5, 1.0));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`;

const VERTEX = `
vec3 transformed = vec3(position.x, position.y, lZ);
#ifdef USE_ALPHAHASH
vPosition = vec3(position);
#endif`;

function laundryMaterial(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = cardWind.uTime;
    shader.uniforms.uWind = cardWind.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', COMMON)
      .replace('#include <beginnormal_vertex>', NORMAL)
      .replace('#include <begin_vertex>', VERTEX);
  };
  mat.customProgramCacheKey = () => 'waesche';
  return mat;
}

export function laundryMesh(pieces: LaundryPiece[]): THREE.InstancedMesh | null {
  if (!pieces.length) return null;
  // Tuch: x 0..1 entlang der Leine, y 0..-1 nach unten; unten fein für das Schwingen
  const cloth = new THREE.PlaneGeometry(1, 1, 3, 4).translate(0.5, -0.5, 0);
  const mesh = new THREE.InstancedMesh(cloth, laundryMaterial(), pieces.length);
  mesh.name = 'waesche';
  const m = new THREE.Matrix4();
  const X = new THREE.Vector3();
  const Y = new THREE.Vector3();
  const Z = new THREE.Vector3();
  const col = new THREE.Color();
  pieces.forEach((p, i) => {
    X.set(p.c[0] - p.a[0], p.c[1] - p.a[1], p.c[2] - p.a[2]);
    Y.set(0, p.h, 0);
    Z.set(p.nx, 0, p.nz);
    m.makeBasis(X, Y, Z).setPosition(p.a[0], p.a[1], p.a[2]);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.set(p.color));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  mesh.frustumCulled = false;
  return mesh;
}
