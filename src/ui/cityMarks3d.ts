/** Leuchtturm und Burg der Modellstadt. */
import * as THREE from 'three';
import { coastX, geoOf, riverCenterY, riverHalfWidth } from '../game';
import type { GameMap } from '../game';
import type { HeightFn } from './terrain3d';

/** Leuchtturm auf der Mole an der Flussmündung (Nebelhafen); nachts kreist sein Lichtkegel. */
function lighthouse(x: number, my: number, y = 0): { group: THREE.Group; setLight(k: number): void; tick(now: number): void } {
  const g = new THREE.Group();
  const white = new THREE.MeshLambertMaterial({ color: '#f1ece0' });
  const red = new THREE.MeshLambertMaterial({ color: '#b8452f' });
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(4.6 - i * 0.35, 5 - i * 0.35, 7, 16), i % 2 ? red : white);
    seg.position.y = 3.5 + i * 7;
    seg.castShadow = true;
    g.add(seg);
  }
  const lampMat = new THREE.MeshBasicMaterial({ color: '#ffd76a' });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 5, 12), lampMat);
  lamp.position.y = 44.5;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.4, 5, 12), red);
  cap.position.y = 49.5;
  // Lichtkegel: Spitze in der Lampe, öffnet sich nach +x und leicht nach unten
  const beamGeo = new THREE.ConeGeometry(30, 260, 24, 1, true);
  beamGeo.translate(0, -130, 0);
  beamGeo.rotateZ(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff0c0',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.rotation.z = -0.1;
  const pivot = new THREE.Group();
  pivot.position.y = 44.5;
  pivot.add(beam);
  pivot.visible = false;
  g.add(lamp, cap, pivot);
  g.position.set(x, y, my);
  return {
    group: g,
    setLight(k: number) {
      pivot.visible = k > 0.08;
      beamMat.opacity = 0.16 * Math.min(1, k * 1.3);
      lampMat.color.set('#d9c690').lerp(new THREE.Color('#fff2c4'), k);
    },
    tick(now: number) {
      if (pivot.visible) pivot.rotation.y = now / 2600;
    },
  };
}

/** Leuchtturm: Nebelhafen auf der Mole, Nebelinsel am Ostkap; die Felsenburg hat keinen. */
export function lighthouseFor(map: GameMap, hf: HeightFn) {
  const id = geoOf(map).id;
  if (id === 'nebelhafen') {
    const my = riverCenterY(1400) - riverHalfWidth(1400) - 6;
    return lighthouse(coastX(my) - 4 + 58, my);
  }
  if (id === 'nebelinsel') {
    const z = geoOf(map).zones.find((x) => x.id === 'leuchtturm');
    const c = z && z.shape.type === 'ellipse' ? z.shape : { cx: 1050, cy: 398 };
    return lighthouse(c.cx, c.cy, hf(c.cx, c.cy));
  }
  return null;
}

/**
 * Burg Felsenstein auf dem Gipfel bzw. die Burgruine der Nebelinsel: Ringmauer mit Ecktürmen
 * und Bergfried. Die Ruine ist niedriger, ohne Dächer und mit Lücken in der Mauer.
 */
export function castle(map: GameMap, hf: HeightFn): THREE.Group | null {
  const zone = geoOf(map).zones.find((z) => z.kind === 'burg' || z.kind === 'ruine');
  if (!zone || zone.shape.type !== 'ellipse') return null;
  const ruin = zone.kind === 'ruine';
  const { cx, cy, rx, ry } = zone.shape;
  const g = new THREE.Group();
  const stone = new THREE.MeshLambertMaterial({ color: ruin ? '#9c958a' : '#b5ab98' });
  const roof = new THREE.MeshLambertMaterial({ color: '#7a3b2c' });
  const base = hf(cx, cy);
  const wx = rx * 0.62;
  const wz = ry * 0.62;
  const wallH = ruin ? 9 : 16;
  const add = (m: THREE.Mesh) => {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  // Mauern (Ruine: jede zweite Mauer mit Lücke)
  const walls: [number, number, number, number][] = [
    [0, -wz, wx * 2, 4], [0, wz, wx * 2, 4], [-wx, 0, 4, wz * 2], [wx, 0, 4, wz * 2],
  ];
  walls.forEach(([x, z, w, d], i) => {
    const parts = ruin && i % 2 === 0 ? [[-0.3, 0.4], [0.35, 0.3]] : [[0, 1]];
    for (const [off, len] of parts) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w > d ? w * len : w, wallH * (ruin ? 0.6 + 0.4 * len : 1), d > w ? d * len : d), stone);
      m.position.set(cx + x + (w > d ? off * w : 0), base + (wallH * (ruin ? 0.6 + 0.4 * len : 1)) / 2 - 3, cy + z + (d > w ? off * d : 0));
      add(m);
    }
  });
  // Ecktürme
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.2, wallH + 10, 12), stone);
    t.position.set(cx + sx * wx, base + (wallH + 10) / 2 - 3, cy + sz * wz);
    add(t);
    if (!ruin) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(7, 11, 12), roof);
      c.position.set(cx + sx * wx, base + wallH + 7 + 5.5 - 3, cy + sz * wz);
      add(c);
    }
  }
  // Bergfried
  const keepH = ruin ? 20 : 38;
  const keep = new THREE.Mesh(new THREE.BoxGeometry(16, keepH, 16), stone);
  keep.position.set(cx + wx * 0.25, base + keepH / 2 - 3, cy - wz * 0.2);
  add(keep);
  if (!ruin) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(13, 16, 4), roof);
    c.rotation.y = Math.PI / 4;
    c.position.set(cx + wx * 0.25, base + keepH + 8 - 3, cy - wz * 0.2);
    add(c);
    // Fahne auf dem Bergfried, weht im Wind (siehe tick)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 18, 6), new THREE.MeshLambertMaterial({ color: '#3a3632' }));
    pole.position.set(cx + wx * 0.25, base + keepH + 21, cy - wz * 0.2);
    const clothGeo = new THREE.PlaneGeometry(12, 7, 8, 1);
    clothGeo.translate(6, 0, 0);
    const flag = new THREE.Mesh(clothGeo, new THREE.MeshLambertMaterial({ color: '#b3262f', side: THREE.DoubleSide }));
    flag.position.set(cx + wx * 0.25, base + keepH + 26, cy - wz * 0.2);
    g.add(pole, flag);
    g.userData.flag = flag;
  }
  return g;
}
