import { describe, expect, it } from 'vitest';
import { NEBELHAFEN as map, createGame, placeOf } from '../game';
import type { GameState, LogEntry } from '../game';
import { lastSightingOf } from './records';

const entry = (round: number, position: number, revealed: boolean): LogEntry => ({
  round,
  ticket: 'rad',
  position,
  revealed,
  partOfDouble: false,
});

function ended(status: GameState['status'], log: LogEntry[], position = 42, round = 12): GameState {
  const s = createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B', 'C'], seed: 5 });
  s.players[0].position = position;
  return { ...s, status, round, log };
}

describe('letzte Sichtung für die Pinnwand', () => {
  it('nimmt beim Entkommen das letzte Auftauchen aus dem Fahrtenbuch', () => {
    const s = ended('schatten_won', [entry(3, 10, true), entry(4, 11, false), entry(8, 20, true), entry(9, 21, false)]);
    expect(lastSightingOf(s, map)).toEqual({ place: placeOf(map, 20), round: 8, caught: false });
  });

  it('nennt beim Fang den Ort der Festnahme', () => {
    const s = ended('detectives_won', [entry(3, 10, true)], 77, 6);
    expect(lastSightingOf(s, map)).toEqual({ place: placeOf(map, 77), round: 6, caught: true });
  });

  it('ohne Auftauchen gibt es keinen Zettel', () => {
    expect(lastSightingOf(ended('schatten_won', [entry(1, 10, false)]), map)).toBeNull();
  });
});
