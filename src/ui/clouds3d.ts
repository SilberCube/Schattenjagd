/**
 * Wolkenschatten: große, weiche Schatten ziehen langsam mit dem Wind über die Modellstadt. Sie dämpfen
 * nur das direkte Sonnenlicht (wie echte Wolken) – Himmelslicht und Nachtbeleuchtung bleiben. Wird wie
 * der Schnee an alle beleuchteten Materialien der Stadt gehängt; reine Kulisse.
 */
import * as THREE from 'three';

/** Gemeinsame Werte: Zeit (s), Zugrichtung (x, z) und Bedeckung 0–1 (0 = wolkenlos). */
export const cloudU = {
  uCloudT: { value: 0 },
  uCloudDir: { value: new THREE.Vector2(1, 0.3) },
  uCloudAmt: { value: 1 },
};

const PARS = `uniform float uCloudT;
uniform vec2 uCloudDir;
uniform float uCloudAmt;
varying vec2 vCloudXZ;
float cloudH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cloudN(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudH(i), cloudH(i + vec2(1.0, 0.0)), f.x), mix(cloudH(i + vec2(0.0, 1.0)), cloudH(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** 1 = volle Sonne, darunter Wolkenschatten (weiche Ränder, Wolken etwa 150–400 Einheiten groß) */
float cloudShade(vec2 xz) {
  if (uCloudAmt < 0.001) return 1.0;
  vec2 p = xz / 280.0 - uCloudDir * uCloudT * 0.007;
  float n = cloudN(p) * 0.62 + cloudN(p * 2.07 + 7.3) * 0.28 + cloudN(p * 4.3 + 1.7) * 0.1;
  // das Rauschen schwankt nur schmal um 0,5: spreizen, dann etwa ein Drittel bedeckt
  n = (n - 0.5) * 2.6 + 0.5;
  return 1.0 - uCloudAmt * 0.45 * smoothstep(0.55, 0.8, n);
}`;

/** Hängt die Wolkenschatten an ein Material (vorhandene Shader-Änderungen bleiben). */
export function cloudify(mat: THREE.Material) {
  if (mat.userData.clouds) return;
  mat.userData.clouds = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    Object.assign(shader.uniforms, cloudU);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloudXZ;').replace(
      '#include <project_vertex>',
      `{
  vec4 cw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  cw = instanceMatrix * cw;
#endif
  vCloudXZ = (modelMatrix * cw).xz;
}
#include <project_vertex>`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\n{ float cs = cloudShade(vCloudXZ); reflectedLight.directDiffuse *= cs; reflectedLight.directSpecular *= cs; }',
      );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|clouds`;
  mat.needsUpdate = true;
}

/** Alle beleuchteten Flächen der Stadt (Boden, Häuser, Bäume, Kleinkram …). */
export function cloudifyCity(group: THREE.Object3D) {
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
      if (m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial) cloudify(m);
  });
}

/** Je Bild: Zeit und Windrichtung; bei Regen dichter, nachts egal (kaum direktes Licht). */
/** Grafikstufe 0: keine Wolkenschatten – der Shader überspringt dann das Rauschen */
let cloudsOn = 1;
export function setCloudDetail(q: number) {
  cloudsOn = q > 0 ? 1 : 0;
}

export function tickClouds(now: number, windAngle: number, rain: number) {
  cloudU.uCloudT.value = (now / 1000) % 100000;
  cloudU.uCloudDir.value.set(Math.cos(windAngle), -Math.sin(windAngle));
  // bei Regen ist es ohnehin trüb: dann gleichmäßig statt fleckig (Bedeckung weg, Licht macht applyDaytime)
  cloudU.uCloudAmt.value = (1 - Math.min(1, rain * 1.5)) * cloudsOn;
}

// zum Prüfen per tools/shot.mjs --eval (nur Entwicklungsserver)
if (import.meta.env.DEV) (globalThis as unknown as { __clouds?: typeof cloudU }).__clouds = cloudU;
