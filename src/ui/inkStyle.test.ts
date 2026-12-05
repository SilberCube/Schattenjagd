import { describe, expect, it } from 'vitest';
import { inkHex, inkTone } from './inkStyle';

describe('Tuschekarte', () => {
  it('liefert gültige Hex-Farben', () => {
    for (const c of ['#000000', '#ffffff', '#4ea9de', '#bd553a', '#86c75c']) expect(inkHex(c)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('Papier hell, Tinte dunkel', () => {
    const light = inkTone([255, 255, 255]);
    const dark = inkTone([0, 0, 0]);
    expect(light[0]).toBeGreaterThan(200);
    expect(dark[0]).toBeLessThan(80);
  });

  it('Wasser bleibt vom Land unterscheidbar (kühler Ton)', () => {
    const [r, , b] = inkTone([78, 169, 222]);
    const [lr, , lb] = inkTone([233, 228, 213]);
    expect(b - r).toBeGreaterThan(lb - lr);
  });
});
