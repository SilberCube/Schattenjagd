/**
 * Kontaktschatten (vorberechnete Umgebungsverdeckung) für Boden und Straßen: dort, wo wenig
 * Himmelslicht hinkommt – am Fuß der Häuser, in engen Gassen zwischen ihnen, unter Bäumen –
 * wird der Boden etwas dunkler. Einmal beim Aufbau in ein kleines Bild gemalt (1 Bildpunkt je
 * Karteneinheit), im Shader nur noch nachgeschlagen: kein SSAO, auf dem Tablet praktisch kostenlos.
 */
import * as THREE from 'three';
import type { GameMap } from '../game';
import type { CityBox, CityTree } from './cityGenerator';
import type { Stain } from './industry3d';

/** Weißes Platzhalterbild, solange die Kontaktschatten noch nicht berechnet sind. */
export function noShade(): THREE.Texture {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Säume um die Häuser: drei Lagen nach außen, zusammen ein weicher Verlauf (ohne Canvas-Filter). */
const HOUSE_RINGS: [number, number][] = [
  [1.2, 0.18],
  [2.6, 0.13],
  [4.4, 0.09],
  [6.8, 0.06],
];

export function contactShadeTexture(map: GameMap, boxes: CityBox[], trees: CityTree[], stains: Stain[] = []): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = Math.ceil(map.width);
  c.height = Math.ceil(map.height);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  // Häuser: wo zwei Säume sich überlagern (Gassen, Hinterhöfe), wird es dunkler
  for (const [grow, a] of HOUSE_RINGS) {
    ctx.fillStyle = `rgba(20, 16, 10, ${a})`;
    for (const b of boxes) {
      ctx.save();
      ctx.translate(b.cx, b.cy);
      ctx.rotate(b.ang);
      ctx.fillRect(-b.w / 2 - grow, -b.d / 2 - grow, b.w + 2 * grow, b.d + 2 * grow);
      ctx.restore();
    }
  }
  // Bäume und Felsen: weicher Fleck unter der Krone
  for (const t of trees) {
    const r = t.kind === 'rock' ? t.r * 1.2 : t.r * 1.45;
    const k = t.kind === 'rock' ? 0.32 : t.kind === 'conifer' ? 0.42 : 0.38;
    const g = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, r);
    g.addColorStop(0, `rgba(20, 22, 10, ${k})`);
    g.addColorStop(0.55, `rgba(20, 22, 10, ${k * 0.6})`);
    g.addColorStop(1, 'rgba(20, 22, 10, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(t.x - r, t.y - r, 2 * r, 2 * r);
  }
  // Öl- und Rostflecken (Industrieviertel): unregelmäßig aus mehreren weichen Tupfern; im Shader
  // wird das Bild farbig multipliziert – Öl fast schwarz, Rost bräunlich
  for (const st of stains) {
    const rgb = st.kind === 'oil' ? '14, 14, 18' : '128, 62, 28';
    const k = st.kind === 'oil' ? 0.6 : 0.5;
    for (let n = 0; n < 4; n++) {
      const h = Math.sin(st.x * 12.99 + st.y * 78.23 + n * 37.7) * 43758.5;
      const f = h - Math.floor(h);
      const ox = st.x + (n ? Math.cos(f * 6.283) * st.r * 0.45 : 0);
      const oy = st.y + (n ? Math.sin(f * 6.283) * st.r * 0.45 : 0);
      const r = st.r * 1.3 * (n ? 0.45 + f * 0.35 : 1);
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, r);
      g.addColorStop(0, `rgba(${rgb}, ${k * (n ? 0.7 : 1)})`);
      g.addColorStop(0.6, `rgba(${rgb}, ${k * 0.45})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(ox - r, oy - r, 2 * r, 2 * r);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}
