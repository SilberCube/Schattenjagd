import { describe, expect, it } from 'vitest';
import { rainPlan, showerAt } from './weather3d';

describe('Wetterplan je Partie', () => {
  const seeds = Array.from({ length: 400 }, (_, i) => 1_765_000_000_000 + i * 7919_000);

  it('ist für dieselbe Startzeit immer gleich', () => {
    expect(rainPlan(seeds[3])).toEqual(rainPlan(seeds[3]));
  });

  it('lässt manche Partien trocken und gibt anderen Schauer zu verschiedenen Zeiten', () => {
    const plans = seeds.map(rainPlan);
    const dry = plans.filter((p) => p.length === 0).length;
    expect(dry).toBeGreaterThan(seeds.length * 0.2);
    expect(dry).toBeLessThan(seeds.length * 0.5);
    const starts = new Set(plans.flat().map((s) => Math.round(s.at)));
    expect(starts.size).toBeGreaterThan(8);
  });

  it('bleibt zwischen 0 und 1 und ist ohne Plan trocken', () => {
    for (const seed of seeds.slice(0, 50)) {
      const plan = rainPlan(seed);
      for (let h = 0; h < 24; h += 0.25) {
        const r = showerAt(h, plan);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(1);
      }
    }
    expect(showerAt(16, [])).toBe(0);
  });

  it('regnet zur Mitte eines Schauers', () => {
    expect(showerAt(20, [{ at: 20, half: 1, peak: 0.8 }])).toBeCloseTo(0.8);
    expect(showerAt(22, [{ at: 20, half: 1, peak: 0.8 }])).toBe(0);
    // über Mitternacht hinweg
    expect(showerAt(0.2, [{ at: 23.8, half: 1, peak: 1 }])).toBeGreaterThan(0);
  });
});
