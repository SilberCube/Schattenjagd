import { describe, expect, it } from 'vitest';
import { applyMove, canDeclareDouble, createGame, declareDouble, legalMoves } from './engine';
import { replayFrame, replayTrail } from './replay';
import { createRng } from './rng';
import { TESTKARTE as map } from './testkarte';
import type { GameState } from './types';
import { UNKNOWN, detectiveView } from './view';

/** Zufällige Partie bis zum Ende. */
function playRandom(seed: number, detectives = 3): GameState {
  const rng = createRng(seed);
  let s = createGame(map, { schattenName: 'S', detectiveNames: Array.from({ length: detectives }, (_, i) => `D${i}`), seed });
  while (s.status === 'running') {
    if (canDeclareDouble(s) && rng() < 0.15) s = declareDouble(s);
    const moves = legalMoves(s, map);
    s = applyMove(s, map, moves[Math.floor(rng() * moves.length)]);
  }
  return s;
}

describe('Rekonstruktion', () => {
  it('schreibt jeden Zug mit und endet auf den Endpositionen', () => {
    for (let seed = 0; seed < 50; seed++) {
      const s = playRandom(seed, 1 + (seed % 5));
      const trail = replayTrail(s);
      expect(trail.filter((t) => t.player === 0)).toHaveLength(s.log.length);
      const last = replayFrame(s, trail.length);
      expect(last.positions).toEqual(s.players.map((p) => p.position));
      expect(last.paths[0]).toEqual([s.schattenStart, ...s.log.map((l) => l.position)]);
    }
  });

  it('Bild 0 zeigt die Startfelder, Schritte werden begrenzt', () => {
    const s = playRandom(7);
    expect(replayFrame(s, 0).positions).toEqual(s.starts);
    expect(replayFrame(s, 0).entry).toBeNull();
    expect(replayFrame(s, 9999).positions).toEqual(s.players.map((p) => p.position));
    expect(replayFrame(s, -3).positions).toEqual(s.starts);
  });

  it('Runden der Züge passen zur Fahrtentafel', () => {
    const s = playRandom(3);
    for (const t of replayTrail(s).filter((e) => e.player === 0)) {
      expect(s.log.some((l) => l.round === t.round && l.position === t.to && l.ticket === t.ticket)).toBe(true);
    }
  });

  it('Detektiv-Sicht verrät während des Spiels keine Schatten-Züge', () => {
    let s = createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B'], seed: 5 });
    s = applyMove(s, map, legalMoves(s, map)[0]);
    s = applyMove(s, map, legalMoves(s, map)[0]);
    const v = detectiveView(s);
    expect(v.trail!.every((t) => t.player !== 0)).toBe(true);
    expect(v.trail).toHaveLength(1);
    expect(v.starts![0]).toBe(UNKNOWN);
    expect(s.trail).toHaveLength(2); // Original unverändert
  });

  it('ältere Spielstände ohne Zugliste zeigen nur den Schatten-Weg', () => {
    const full = playRandom(11);
    const old: GameState = { ...full, trail: undefined, starts: undefined };
    const trail = replayTrail(old);
    expect(trail.every((t) => t.player === 0)).toBe(true);
    const last = replayFrame(old, trail.length);
    expect(last.positions[0]).toBe(full.players[0].position);
    expect(last.positions.slice(1)).toEqual(full.players.slice(1).map((p) => p.position));
  });
});
