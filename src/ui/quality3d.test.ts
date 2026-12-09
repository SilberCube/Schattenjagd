import { describe, expect, it } from 'vitest';
import { QualityGovernor } from './quality3d';

/** `seconds` lang Bilder mit fester Rate melden; gibt alle vorgeschlagenen Stufen zurück. */
function run(g: QualityGovernor, from: number, seconds: number, fps: number) {
  const dt = 1000 / fps;
  const changes: number[] = [];
  let t = from;
  for (; t < from + seconds * 1000; t += dt) {
    const q = g.frame(t, dt);
    if (q !== null) changes.push(q);
  }
  return { changes, t };
}

describe('automatische Grafikstufe', () => {
  it('bleibt bei flüssigem Bild auf voller Stufe', () => {
    const g = new QualityGovernor(2, false);
    expect(run(g, 0, 60, 60).changes).toEqual([]);
    expect(g.level).toBe(2);
  });

  it('spart schrittweise, wenn es ruckelt', () => {
    const g = new QualityGovernor(2, false);
    expect(run(g, 0, 20, 25).changes).toEqual([1, 0]);
  });

  it('ignoriert die Anlaufzeit und lange Pausen', () => {
    const g = new QualityGovernor(2, false);
    expect(run(g, 0, 4.9, 10).changes).toEqual([]);
    expect(g.frame(10000, 2000)).toBeNull();
  });

  it('geht nach längerer flüssiger Zeit wieder hoch, aber nicht endlos hin und her', () => {
    const g = new QualityGovernor(1, false);
    // aus Stufe 1 gestartet: nach drei flüssigen Fenstern (12 s) wieder voll
    let r = run(g, 0, 18, 60);
    expect(g.level).toBe(2);
    // zu langsam: zurück auf 1, der nächste Versuch braucht dann rund eine Minute
    r = run(g, r.t, 4.5, 30);
    expect(g.level).toBe(1);
    r = run(g, r.t, 30, 60);
    expect(g.level).toBe(1);
    r = run(g, r.t, 40, 60);
    expect(g.level).toBe(2);
    // ein zweites Mal zu langsam: Stufe 2 bleibt in dieser Partie aus
    r = run(g, r.t, 4.5, 30);
    run(g, r.t, 300, 60);
    expect(g.level).toBe(1);
  });
});
