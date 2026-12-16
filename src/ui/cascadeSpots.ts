/**
 * Felsenburg: Lage der Kaskaden in der Klamm (three-frei, für Modellstadt und Stadtplan).
 * Wo das Bachbett steiler als 18 % fällt, liegen Stufen aus Felsblöcken quer im Bett.
 */
import { STREAM, STREAM_HALF } from '../game/city/felsenburg';
import type { HeightFn } from './terrain3d';

export const cascadeHash = (x: number, y: number, k = 0) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
const hash = cascadeHash;

export interface StreamPt { x: number; y: number; dx: number; dy: number; s: number }

/** Bachlinie fein abgetastet: Lage, Richtung, Bogenlänge */
function sampleStream(step: number): StreamPt[] {
  const out: StreamPt[] = [];
  let s = 0;
  for (let i = 0; i < STREAM.length - 1; i++) {
    const [ax, ay] = STREAM[i];
    const [bx, by] = STREAM[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(len / step);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, dx: (bx - ax) / len, dy: (by - ay) / len, s: s + len * t });
    }
    s += len;
  }
  return out;
}

export interface CascadePlan {
  pts: StreamPt[];
  /** erster und letzter steiler Punkt */
  i0: number;
  i1: number;
  /** Bogenlängen der Stufen */
  steps: number[];
  /** Felsblöcke quer im Bett (Stufen mit Lücke in der Mitte) und einzelne am Ufer */
  rocks: { x: number; y: number; r: number; rot: number }[];
}

export function cascadePlan(hf: HeightFn): CascadePlan | null {
  const pts = sampleStream(1.5);
  const slope = pts.map((_, i) => {
    const q = pts[Math.min(pts.length - 1, i + 3)];
    const o = pts[Math.max(0, i - 3)];
    const d = q.s - o.s;
    return d > 0 ? (hf(o.x, o.y) - hf(q.x, q.y)) / d : 0;
  });
  const idx = pts.map((_, i) => i).filter((i) => slope[i] > 0.18);
  if (idx.length < 10) return null;
  const i0 = idx[0];
  const i1 = idx[idx.length - 1];
  // Stufen alle ~26 Bogeneinheiten
  const steps: number[] = [];
  for (let s = pts[i0].s + 10; s < pts[i1].s - 6; s += 22 + hash(s, 3) * 9) steps.push(s);

  const rocks: CascadePlan['rocks'] = [];
  for (const s of steps) {
    const p = pts.reduce((best, q) => (Math.abs(q.s - s) < Math.abs(best.s - s) ? q : best), pts[0]);
    const n = 4 + Math.floor(hash(s, 5) * 3);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n - 0.5 + (hash(s, 7 + k) - 0.5) * 0.12;
      if (Math.abs(u) < 0.12 && hash(s, 11) < 0.7) continue; // Lücke in der Mitte: dort stürzt das Wasser
      const off = u * 2 * STREAM_HALF * 1.05;
      rocks.push({ x: p.x - p.dy * off + p.dx * (hash(s, 13 + k) - 0.5) * 2, y: p.y + p.dx * off + p.dy * (hash(s, 13 + k) - 0.5) * 2, r: 1.4 + hash(s, 17 + k) * 1.6, rot: hash(s, 19 + k) * 6.28 });
    }
  }
  for (let i = i0; i <= i1; i += 6) {
    const p = pts[i];
    for (const side of [1, -1]) {
      if (hash(p.s, side + 23) < 0.45) continue;
      const off = side * STREAM_HALF * (0.85 + hash(p.s, side + 29) * 0.35);
      rocks.push({ x: p.x - p.dy * off, y: p.y + p.dx * off, r: 1.0 + hash(p.s, side + 31) * 1.8, rot: hash(p.s, side + 37) * 6.28 });
    }
  }
  return { pts, i0, i1, steps, rocks };
}
