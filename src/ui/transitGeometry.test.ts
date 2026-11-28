import { describe, expect, it } from 'vitest';
import { NEBELHAFEN as map } from '../game';
import { GAP, curveOf, stationGap } from './transitGeometry';

describe('Linienführung auf dem Stadtplan', () => {
  const pos = new Map(map.nodes.map((n) => [n.id, n]));

  it('Metro und Fähre berühren keine Station, an der sie nicht halten, und bleiben auf der Karte', () => {
    const problems = map.edges
      .filter((e) => e.transport === 'metro' || e.transport === 'faehre')
      .map((e) => ({ e, gap: stationGap(e, curveOf(e, pos, map), map) }))
      .filter(({ gap }) => gap < GAP)
      .map(({ e, gap }) => `${e.transport} ${e.a}–${e.b}: Lücke ${gap.toFixed(1)}`);
    expect(problems).toEqual([]);
  });
});
