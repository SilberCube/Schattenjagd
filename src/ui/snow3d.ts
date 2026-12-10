/**
 * Winter in der Modellstadt: Schnee bleibt liegen (Dächer, Baumkronen und – nur leicht, damit
 * Straßen und Beschriftungen lesbar bleiben – der Boden), und über dem Marktplatz hängen
 * Lichterketten. Reine Kulisse, am Spiel ändert sich nichts.
 */
import * as THREE from 'three';
import { geoOf } from '../game';
import type { GameMap } from '../game';
import type { HeightFn } from './terrain3d';

/** Schneedecke 0–1, gemeinsam für alle eingeschneiten Materialien. */
export type SnowUniform = { value: number };

/**
 * Lässt Schnee auf allem liegen, was nach oben zeigt: die Farbe geht dort zu Schneeweiß über.
 * `cap`: höchstens so viel Weiß (Boden schwächer, damit Straßen erkennbar bleiben).
 */
export function snowify(mat: THREE.Material, cover: SnowUniform, cap = 1) {
  const prev = mat.onBeforeCompile;
  // eigene Shader-Änderungen (Boden, Straßen) im Schlüssel behalten, sonst teilen sie sich ein Programm
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms.uSnow = cover;
    shader.uniforms.uSnowCap = { value: cap };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowUp;')
      .replace(
        '#include <defaultnormal_vertex>',
        // Normale zurück in Weltkoordinaten (Sichtmatrix ist eine Drehung: transponiert = invers)
        '#include <defaultnormal_vertex>\nvSnowUp = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz).y;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSnowUp;\nuniform float uSnow;\nuniform float uSnowCap;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' +
          // nur was nach oben zeigt (Dächer, Kronen, Boden) wird weiß – Wände bleiben frei
          'float snowK = uSnowCap * smoothstep(0.0, 1.0, uSnow * 1.6) * smoothstep(0.35, 0.85, vSnowUp);\n' +
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.95, 0.98), clamp(snowK, 0.0, 1.0));',
      );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|snow${cap}`;
  mat.needsUpdate = true;
}

/** Alle beleuchteten Flächen der Stadt einschneien (Boden nur leicht). */
export function snowifyCity(group: THREE.Object3D, cover: SnowUniform) {
  const done = new Set<THREE.Material>();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (done.has(m) || !(m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial)) continue;
      done.add(m);
      snowify(m, cover, o.name.startsWith('ground') ? 0.38 : 1);
    }
  });
}

const BULBS = ['#fff1c4', '#ffcf6a', '#ff5a4a', '#ffe08a', '#7ad06a', '#fff1c4'];

/**
 * Lichterketten um den Marktplatz (auf der Nebelinsel um den Fischerhafen): Masten an den
 * Ecken, dazwischen durchhängende Ketten mit bunten Birnchen. Leuchten abends.
 */
export function marketLights(map: GameMap, h: HeightFn): { group: THREE.Group; setLight(k: number): void; tick(now: number): void } | null {
  const geo = geoOf(map);
  const zone = geo.zones.find((z) => z.kind === 'markt') ?? geo.zones.find((z) => z.kind === 'fischerhafen');
  if (!zone) return null;
  let x0: number, x1: number, z0: number, z1: number;
  if (zone.shape.type === 'poly') {
    const xs = zone.shape.points.map((p) => p[0]);
    const zs = zone.shape.points.map((p) => p[1]);
    [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  } else {
    const { cx, cy, rx, ry } = zone.shape;
    [x0, x1, z0, z1] = [cx - rx * 0.7, cx + rx * 0.7, cy - ry * 0.7, cy + ry * 0.7];
  }
  const inset = 5;
  const corners = [
    [x0 + inset, z0 + inset],
    [x1 - inset, z0 + inset],
    [x1 - inset, z1 - inset],
    [x0 + inset, z1 - inset],
  ];
  const POST = 18;
  const group = new THREE.Group();
  const postMat = new THREE.MeshLambertMaterial({ color: '#3b3732' });
  const postGeo = new THREE.CylinderGeometry(0.6, 0.8, POST, 6);
  const top = (x: number, z: number) => new THREE.Vector3(x, h(x, z) + POST - 0.5, z);
  for (const [x, z] of corners) {
    const p = new THREE.Mesh(postGeo, postMat);
    p.position.set(x, h(x, z) + POST / 2, z);
    p.castShadow = true;
    group.add(p);
  }
  const spans: [THREE.Vector3, THREE.Vector3][] = [];
  // nur am Rand entlang – auf manchen Plätzen steht in der Mitte ein Gebäude
  for (let i = 0; i < 4; i++) spans.push([top(...(corners[i] as [number, number])), top(...(corners[(i + 1) % 4] as [number, number]))]);

  const wire: THREE.Vector3[] = [];
  const bulbs: number[] = [];
  const colors: number[] = [];
  const c = new THREE.Color();
  let n = 0;
  for (const [a, b] of spans) {
    const len = a.distanceTo(b);
    const sag = Math.min(9, len * 0.09);
    const steps = Math.max(8, Math.round(len / 4));
    let prev: THREE.Vector3 | null = null;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const p = new THREE.Vector3().lerpVectors(a, b, t);
      p.y -= sag * 4 * t * (1 - t);
      if (prev) wire.push(prev, p);
      prev = p;
      if (s > 0 && s < steps) {
        bulbs.push(p.x, p.y - 0.8, p.z);
        c.set(BULBS[n++ % BULBS.length]);
        colors.push(c.r, c.g, c.b);
      }
    }
  }
  const wireLine = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: '#2a2622' }));
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3));
  bg.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // Tagsüber kleine bunte Birnchen, abends leuchtend
  const dayMat = new THREE.PointsMaterial({ size: 2.2, vertexColors: true });
  const glowMat = new THREE.PointsMaterial({ size: 7, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const day = new THREE.Points(bg, dayMat);
  const glow = new THREE.Points(bg, glowMat);
  group.add(wireLine, day, glow);
  let light = 0;
  return {
    group,
    setLight(k: number) {
      light = k;
    },
    tick(now: number) {
      // sanftes Funkeln, nur wenn es dunkel ist
      glowMat.opacity = light * (0.75 + 0.25 * Math.sin(now / 420));
      glow.visible = light > 0.03;
    },
  };
}
