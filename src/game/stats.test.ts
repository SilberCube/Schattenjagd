import { describe, expect, it } from 'vitest';
import { applyMove, canDeclareDouble, createGame, declareDouble, legalMoves } from './engine';
import { NEBELHAFEN } from './map';
import { placeOf, sightingHeadline } from './places';
import { createRng } from './rng';
import { gameStats } from './stats';
import { TESTKARTE as map } from './testkarte';
import type { GameState } from './types';

function playRandom(seed: number, detectives = 3): GameState {
  const rng = createRng(seed);
  let s = createGame(map, { schattenName: 'S', detectiveNames: Array.from({ length: detectives }, (_, i) => `D${i}`), seed });
  while (s.status === 'running') {
    if (canDeclareDouble(s) && rng() < 0.3) s = declareDouble(s);
    const moves = legalMoves(s, map);
    s = applyMove(s, map, moves[Math.floor(rng() * moves.length)]);
  }
  return s;
}

describe('Zahlen zum Fall', () => {
  it('zählt jeden Zug und jedes Ticket genau einmal', () => {
    for (let seed = 0; seed < 30; seed++) {
      const s = playRandom(seed, 1 + (seed % 5));
      const st = gameStats(s, map);
      expect(st.players.reduce((n, p) => n + p.moves, 0)).toBe(s.trail!.length);
      for (const p of st.players) {
        expect(Object.values(p.tickets).reduce((a, b) => a + b, 0)).toBe(p.moves);
        expect(p.km).toBeGreaterThanOrEqual(0);
      }
      expect(st.players[0].moves).toBe(s.log.length);
      expect(st.sightings).toBe(s.log.filter((l) => l.revealed).length);
      expect(st.doubles * 2).toBeGreaterThanOrEqual(s.log.filter((l) => l.partOfDouble).length);
    }
  });

  it('wer den Schatten stellt, war ihm 0 Felder nah', () => {
    for (let seed = 0; seed < 40; seed++) {
      const s = playRandom(seed);
      const st = gameStats(s, map);
      expect(st.closest).not.toBeNull();
      if (s.status === 'detectives_won') expect(st.closest!.hops).toBe(0);
      else expect(st.closest!.hops).toBeGreaterThan(0);
    }
  });
});

describe('Ortsangaben', () => {
  it('nennt für jedes Feld in Nebelhafen einen Ort mit Präposition', () => {
    for (const n of NEBELHAFEN.nodes) {
      expect(placeOf(NEBELHAFEN, n.id)).toMatch(/^(im|in der|am|an der|auf der|auf dem) /);
    }
  });

  it('baut eine Schlagzeile', () => {
    expect(sightingHeadline(NEBELHAFEN, NEBELHAFEN.nodes[0].id, 3)).toMatch(/!$/);
  });
});
