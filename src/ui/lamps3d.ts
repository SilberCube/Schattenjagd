/** Straßenlaternen: Masten, Glühen, Lichtflecken und Spiegelstreifen in Pfützen. */
import * as THREE from 'three';
import type { GameMap } from '../game';
import { pavilionLamps } from './landmarks3d';
import { streetLampXY } from './props3d';
import { loadShapes } from './glbShapes';
import { bridgeLampXY } from './bridges3d';
import { isFlat } from './terrain3d';
import type { HeightFn } from './terrain3d';

/** Glühen um eine Lampe (für Laternen). */
function glowCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,230,160,1)');
  grad.addColorStop(0.3, 'rgba(255,190,90,0.5)');
  grad.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Lichtfleck einer Laterne auf dem Boden: hell in der Mitte, weich auslaufend. */
function poolCanvas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,214,150,0.95)');
  grad.addColorStop(0.45, 'rgba(255,190,110,0.42)');
  grad.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Spiegelstreifen einer Laterne im nassen Pflaster. Jede Instanz sitzt am Fuß einer Laterne; das
 * Rechteck wird im Vertex-Shader zur Kamera hin ausgerichtet und dorthin gelegt, wo der Strahl zur
 * gespiegelten Lampe (11,4 unter dem Boden) den Boden trifft – von dort zum Betrachter hin gestreckt.
 * In Pfützen (gleiches Rauschen wie im Straßen-Shader) glänzt er hell, sonst nur matt.
 */
function lampStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'laternenspiegel',
    side: THREE.DoubleSide,
    uniforms: { uStrength: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    vertexShader: `
varying vec2 vQuad;
varying vec2 vXZ;
void main() {
  // Kamera im Raum der Instanz (am Hang geneigt wie der Lichtfleck)
  mat4 world = modelMatrix * instanceMatrix;
  vec3 cam = (inverse(world) * vec4(cameraPosition, 1.0)).xyz;
  vec2 toCam = cam.xz;
  float D = max(length(toCam), 1.0);
  vec2 dir = toCam / D;
  vec2 side = vec2(-dir.y, dir.x);
  float H = max(cam.y, 1.0);
  float r = D * 11.4 / (H + 11.4);
  // Streifen von knapp vor dem Laternenfuß bis über den Spiegelpunkt hinaus, schmal
  float a = position.z + 0.5;
  float along = mix(r * 0.25, min(r * 1.9, D * 0.8), a);
  float width = 2.6 + r * 0.04;
  vec3 local = vec3(dir.x * along + side.x * position.x * width, 0.05, dir.y * along + side.y * position.x * width);
  vQuad = vec2(position.x * 2.0, a);
  vec4 wp = instanceMatrix * vec4(local, 1.0);
  vXZ = wp.xz;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * wp;
}`,
    fragmentShader: `
uniform float uStrength;
varying vec2 vQuad;
varying vec2 vXZ;
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  // Pfützen wie im Straßen-Shader
  vec2 pq = vXZ * 0.11;
  vec2 pi = floor(pq);
  vec2 pf = fract(pq);
  pf = pf * pf * (3.0 - 2.0 * pf);
  float pn = mix(mix(hash2(pi), hash2(pi + vec2(1.0, 0.0)), pf.x), mix(hash2(pi + vec2(0.0, 1.0)), hash2(pi + vec2(1.0, 1.0)), pf.x), pf.y);
  float pud = smoothstep(0.66, 0.74, pn);
  float across = exp(-vQuad.x * vQuad.x * 5.0);
  float ends = smoothstep(0.0, 0.25, vQuad.y) * (1.0 - smoothstep(0.55, 1.0, vQuad.y));
  // feine Kräuselung quer zum Streifen
  float rip = 0.7 + 0.3 * sin(vQuad.y * 38.0 + hash2(floor(vXZ * 0.5)) * 6.28);
  float k = across * ends * rip * mix(0.28, 1.0, pud) * uStrength;
  gl_FragColor = vec4(vec3(1.0, 0.78, 0.48) * k * 1.4, 1.0);
}`,
  });
}

interface Lamps {
  objects: THREE.Object3D[];
  /** wet: 0 trocken … 1 nass (Lichtflecken spiegeln sich heller und breiter im nassen Pflaster) */
  setLight(k: number, wet?: number): void;
  /** Ab Stufe 1 gusseiserne Laternen aus Blender (props.glb), Stufe 0 die einfachen Formen */
  setDetail(q: number): void;
}

/** Straßenlaternen alle paar Dutzend Meter am Straßenrand; nachts glühen sie. */
export function streetLamps(map: GameMap, hf: HeightFn, wallLamps: THREE.Vector3[] = []): Lamps {
  const spots: THREE.Vector3[] = streetLampXY(map).map(([x, y]) => new THREE.Vector3(x, hf(x, y), y));
  // Parklaternen um die Musikpavillons
  for (const [x, y] of pavilionLamps(map)) spots.push(new THREE.Vector3(x, hf(x, y), y));
  // Laternen an den Brückenenden (auf dem Gehweg)
  for (const [x, y] of bridgeLampXY(map)) spots.push(new THREE.Vector3(x, hf(x, y), y));
  const poleGeo = new THREE.CylinderGeometry(0.35, 0.45, 11, 5);
  poleGeo.translate(0, 5.5, 0);
  const headGeo = new THREE.BoxGeometry(2.2, 1.2, 2.2);
  headGeo.translate(0, 11.4, 0);
  const poles = new THREE.InstancedMesh<THREE.BufferGeometry>(poleGeo, new THREE.MeshLambertMaterial({ color: '#3b3732' }), Math.max(1, spots.length));
  const headMat = new THREE.MeshBasicMaterial({ color: '#6b665e' });
  const heads = new THREE.InstancedMesh<THREE.BufferGeometry>(headGeo, headMat, Math.max(1, spots.length));
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => {
    m.makeTranslation(p.x, p.y, p.z);
    poles.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
  });
  poles.count = heads.count = spots.length;
  poles.castShadow = true;
  const glowGeo = new THREE.BufferGeometry().setFromPoints(spots.map((p) => p.clone().setY(p.y + 11.4)));
  const glowMat = new THREE.PointsMaterial({
    size: 30,
    map: glowCanvas(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const glow = new THREE.Points(glowGeo, glowMat);
  glow.visible = false;
  // Wandlaternen an den Häusern: Glas als Instanzen (Farbe wie die Laternenköpfe), kleiner Schein
  const wallGlassGeo = new THREE.BoxGeometry(0.4, 0.5, 0.4);
  const wallGlass = new THREE.InstancedMesh<THREE.BufferGeometry>(wallGlassGeo, headMat, Math.max(1, wallLamps.length));
  wallLamps.forEach((p, i) => wallGlass.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  wallGlass.count = wallLamps.length;
  const wallGlowMat = glowMat.clone();
  wallGlowMat.size = 9;
  const wallGlow = new THREE.Points(new THREE.BufferGeometry().setFromPoints(wallLamps), wallGlowMat);
  wallGlow.visible = false;
  // Lichtkegel nachts: weicher, warmer Fleck auf Gehweg und Pflaster unter jeder Laterne, am Hang
  // nach dem Gelände geneigt; knapp über dem Gehweg, damit nichts flimmert
  const poolGeo = new THREE.PlaneGeometry(19, 19);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolCanvas(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const pools = new THREE.InstancedMesh<THREE.BufferGeometry>(poolGeo, poolMat, Math.max(1, spots.length));
  const lift = isFlat(hf) ? 0 : 0.6;
  const nrm = new THREE.Vector3();
  const qq = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const upY = new THREE.Vector3(0, 1, 0);
  spots.forEach((p, i) => {
    nrm.set(-(hf(p.x + 2, p.z) - hf(p.x - 2, p.z)) / 4, 1, -(hf(p.x, p.z + 2) - hf(p.x, p.z - 2)) / 4).normalize();
    qq.setFromUnitVectors(upY, nrm);
    pools.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y + 0.62 + lift, p.z), qq, one));
  });
  pools.count = spots.length;
  pools.visible = false;
  pools.renderOrder = 2;
  // Spiegelung im nassen Pflaster: ein Lichtstreifen je Laterne, der zum Betrachter hin zeigt
  // (dort, wo das gespiegelte Licht den Boden trifft) und in Pfützen am stärksten glänzt
  const streakMat = lampStreakMaterial();
  const streakGeo = new THREE.PlaneGeometry(1, 1);
  streakGeo.rotateX(-Math.PI / 2);
  const streaks = new THREE.InstancedMesh<THREE.BufferGeometry>(streakGeo, streakMat, Math.max(1, spots.length));
  for (let i = 0; i < spots.length; i++) {
    pools.getMatrixAt(i, m);
    streaks.setMatrixAt(i, m);
  }
  streaks.count = spots.length;
  streaks.visible = false;
  streaks.renderOrder = 3;
  streaks.frustumCulled = false;
  const off = new THREE.Color('#6b665e');
  const on = new THREE.Color('#ffe3a0');
  // Gusseiserne Laterne (Mast mit Gestell und Dach, Glas eigens, damit es nachts leuchtet)
  let fine: { pole: THREE.BufferGeometry; head: THREE.BufferGeometry } | null = null;
  let level = 1;
  const apply = () => {
    const f = fine && level > 0 ? fine : null;
    poles.geometry = f ? f.pole : poleGeo;
    heads.geometry = f ? f.head : headGeo;
    poles.boundingSphere = heads.boundingSphere = null;
  };
  loadShapes('props', 0.35)
    .then((s) => {
      const pole = s.get('laterne_mast');
      const head = s.get('laterne_glas');
      if (pole && head) {
        fine = { pole, head };
        apply();
      }
    })
    .catch(() => {});
  return {
    objects: [poles, heads, glow, wallGlass, wallGlow, pools, streaks],
    setDetail(q: number) {
      level = q;
      apply();
    },
    setLight(k: number, wet = 0) {
      headMat.color.copy(off).lerp(on, Math.min(1, k * 1.6));
      glow.visible = wallGlow.visible = pools.visible = k > 0.05;
      poolMat.opacity = Math.min(1, k * 1.2);
      // nasses Pflaster spiegelt die Laterne: Lichtfleck deutlich heller (additiv, Farbe über 1), warm
      // getönt, damit der Kern nicht ins Weiße kippt
      poolMat.color.setRGB(1 + 1.0 * wet, 1 + 0.75 * wet, 1 + 0.4 * wet);
      glowMat.opacity = Math.min(1, k * 1.1);
      wallGlowMat.opacity = Math.min(1, k * 0.9);
      const sk = Math.min(1, k * 1.2) * Math.min(1, wet * 1.5);
      streakMat.uniforms.uStrength.value = sk;
      streaks.visible = sk > 0.03;
    },
  };
}
