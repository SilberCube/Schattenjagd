import { describe, expect, it } from 'vitest';
import { applyMove, createGame, legalMoves } from './engine';
import { recentDetectiveMoves } from './replay';
import { TESTKARTE as map } from './testkarte';
import type { GameState } from './types';
import { detectiveView } from './view';

/** Spielt `n` Züge (immer den ersten erlaubten) und merkt sich jede Stellung. */
function play(n: number): GameState[] {
  let s = createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B'], seed: 11 });
  const states = [s];
  for (let i = 0; i < n && s.status === 'running'; i++) {
    s = applyMove(s, map, legalMoves(s, map)[0]);
    states.push(s);
  }
  return states;
}

describe('Spur der letzten Detektiv-Züge', () => {
  it('vor dem ersten Detektiv-Zug gibt es keine Spur', () => {
    const [start, afterSchatten] = play(1);
    expect(recentDetectiveMoves(start)).toEqual([]);
    expect(recentDetectiveMoves(afterSchatten)).toEqual([]);
  });

  it('zeigt je Detektiv genau seinen letzten Zug – mit Start und Ziel', () => {
    const states = play(7); // 2 volle Runden + Schatten-Zug der dritten
    const s = states.at(-1)!;
    const moves = recentDetectiveMoves(s);
    expect(moves.map((m) => m.player)).toEqual([1, 2]);
    for (const m of moves) {
      expect(m.to).toBe(s.players[m.player].position);
      // Start ist die Stellung vor diesem Zug (eine Runde vorher)
      expect(m.from).toBe(states.at(-4)!.players[m.player].position);
    }
  });

  it('verrät nichts über den Schatten und klappt auch in der Detektiv-Sicht', () => {
    const s = play(5).at(-1)!;
    expect(recentDetectiveMoves(detectiveView(s))).toEqual(recentDetectiveMoves(s));
    expect(recentDetectiveMoves(s).every((m) => m.player !== 0)).toBe(true);
  });

  it('ältere Spielstände ohne Zugliste zeigen keine Spur', () => {
    const s = play(4).at(-1)!;
    expect(recentDetectiveMoves({ ...s, trail: undefined })).toEqual([]);
  });
});
