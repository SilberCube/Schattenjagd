/**
 * Felsenburg: Kaskaden des Wildbachs in der Klamm. Wo das Bachbett steil wird, liegen Felsblöcke
 * quer im Bett (Stufen mit Lücken), darüber schäumt das Wasser: ein Gischtband folgt dem Bach,
 * an den Stufen dicht und weiß, dazwischen nur Schaumstreifen – im Shader bachab bewegt.
 * Nur Kulisse; der Bach selbst ist im Bodenbild gezeichnet.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STREAM_HALF } from '../game/city/felsenburg';
import type { HeightFn } from './terrain3d';
import { cardWind } from './treeCards';

import { cascadeHash as hash, cascadePlan } from './cascadeSpots';

const FOAM_VERT = `
attribute float aFoam;
varying vec2 vUv;
varying float vFoam;
void main() {
  vUv = uv;
  vFoam = aFoam;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FOAM_FRAG = `
uniform float uTime;
varying vec2 vUv;
varying float vFoam;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  // Streifen längs der Strömung, bachab gezogen; an den Stufen schneller und dichter
  float speed = 1.2 + 2.2 * vFoam;
  vec2 p = vec2(vUv.x * 9.0, vUv.y * 2.2 - uTime * speed);
  float n = vnoise(p) * 0.6 + vnoise(p * 2.3 + 7.0) * 0.4;
  float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  float a = smoothstep(0.62 - 0.5 * vFoam, 0.95 - 0.35 * vFoam, n) * edge * (0.35 + 0.65 * vFoam);
  if (a < 0.02) discard;
  gl_FragColor = vec4(vec3(0.95, 0.97, 0.97), a * 0.9);
}`;

export function cascadeMeshes(hf: HeightFn): THREE.Object3D[] {
  const plan = cascadePlan(hf);
  if (!plan) return [];
  const { pts, i0, i1, steps, rocks } = plan;

  // Gischtband
  const w = STREAM_HALF * 0.82;
  const pos: number[] = [];
  const uvs: number[] = [];
  const foam: number[] = [];
  const index: number[] = [];
  const ACROSS = 6;
  let row = 0;
  for (let i = Math.max(0, i0 - 8); i <= Math.min(pts.length - 1, i1 + 8); i++) {
    const p = pts[i];
    const nx = -p.dy;
    const ny = p.dx;
    // Ein- und Auslauf weich, an Stufen kräftig
    const fade = Math.min(1, (i - (i0 - 8)) / 10, ((i1 + 8) - i) / 10);
    const atStep = Math.max(0, ...steps.map((s) => Math.exp(-(((p.s - s) / 3.2) ** 2))));
    const f = Math.max(0, fade) * (0.25 + 0.75 * atStep);
    for (let k = 0; k <= ACROSS; k++) {
      const u = k / ACROSS;
      const off = (u - 0.5) * 2 * w;
      const x = p.x + nx * off;
      const y = p.y + ny * off;
      pos.push(x, hf(x, y) + 0.22 + atStep * 0.25, y);
      uvs.push(u, p.s / 10);
      foam.push(f);
    }
    if (row > 0) {
      for (let k = 0; k < ACROSS; k++) {
        const a = (row - 1) * (ACROSS + 1) + k;
        const b = row * (ACROSS + 1) + k;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    row++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  const foamMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    vertexShader: FOAM_VERT,
    fragmentShader: FOAM_FRAG,
    uniforms: { uTime: cardWind.uTime },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  foamMesh.name = 'kaskaden-gischt';
  foamMesh.renderOrder = 2;

  // Felsblöcke quer im Bett und am Ufer: Lagen aus cascadeSpots.ts (auch im Stadtplan)
  // grober, nasser Stein: verbeulter Ikosaeder, flach gedrückt
  // Ecken zusammenführen: weich schattiert statt facettiert
  const rockGeo = mergeVertices(new THREE.IcosahedronGeometry(1, 2).deleteAttribute('normal').deleteAttribute('uv'));
  const rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i);
    const y = rp.getY(i);
    const z = rp.getZ(i);
    const k = 0.78 + hash(Math.round(x * 50), Math.round(z * 50), Math.round(y * 50)) * 0.38;
    rp.setXYZ(i, x * k * 1.15, y * k * 0.62, z * k);
  }
  rockGeo.computeVertexNormals();
  const rockMesh = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ color: '#ffffff' }), rocks.length);
  rockMesh.name = 'kaskaden-felsen';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  rocks.forEach((r, i) => {
    m.compose(new THREE.Vector3(r.x, hf(r.x, r.y) + r.r * 0.15, r.y), q.setFromAxisAngle(up, r.rot), new THREE.Vector3(r.r, r.r, r.r));
    rockMesh.setMatrixAt(i, m);
    // nasse Steine dunkler, moosige leicht grünlich
    rockMesh.setColorAt(i, col.set(['#7d776c', '#6f6a61', '#8a857a', '#6e7462'][Math.floor(hash(r.x, r.y, 41) * 4)]));
  });
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockMesh.computeBoundingSphere();
  return [rockMesh, foamMesh];
}
