import { describe, expect, it } from 'vitest';
import { applyMove, canDeclareDouble, createGame, declareDouble, legalMoves, legalMovesFor } from './engine';
import { TESTKARTE as map } from './testkarte';
import { createRng } from './rng';
import type { GameState } from './types';
import { UNKNOWN, detectiveView, lastKnownPosition } from './view';

const names = { schattenName: 'Schatten', detectiveNames: ['Anna', 'Ben', 'Cem'] };

/** Testzustand mit festen Positionen. */
function setup(schatten: number, detectives: number[], patch: Partial<GameState> = {}): GameState {
  const s = createGame(map, { schattenName: 'S', detectiveNames: detectives.map((_, i) => `D${i + 1}`), seed: 1 });
  s.players[0].position = schatten;
  detectives.forEach((pos, i) => (s.players[i + 1].position = pos));
  return { ...s, ...patch };
}

describe('createGame', () => {
  it('verteilt verschiedene Startfelder und Tickets', () => {
    const s = createGame(map, { ...names, seed: 42 });
    const positions = s.players.map((p) => p.position);
    expect(new Set(positions).size).toBe(4);
    expect(map.schattenStarts).toContain(s.players[0].position);
    expect(s.players[1].tickets).toEqual({ rad: 12, tram: 9, metro: 4, seilbahn: 0, schatten: 0, doppel: 0 });
    expect(s.players[0].tickets.doppel).toBe(2);
    expect(s.turn).toBe(0);
  });

  it('ist mit gleichem Seed reproduzierbar', () => {
    const a = createGame(map, { ...names, seed: 7 });
    const b = createGame(map, { ...names, seed: 7 });
    expect(a.players.map((p) => p.position)).toEqual(b.players.map((p) => p.position));
  });

  it('gleicht kleine Runden mit 2 Detektiven aus, 1 und 3+ bleiben beim Standard', () => {
    const zwei = createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B'], seed: 3 });
    expect(zwei.rules.revealRounds).toEqual([3, 5, 8, 10, 13, 15, 18, 20, 22]);
    expect(zwei.players[1].tickets).toEqual({ rad: 14, tram: 11, metro: 5, seilbahn: 0, schatten: 0, doppel: 0 });
    expect(zwei.players[0].tickets).toMatchObject({ schatten: 3, doppel: 1 });

    for (const detectiveNames of [['A'], ['A', 'B', 'C']]) {
      const s = createGame(map, { schattenName: 'S', detectiveNames, seed: 3 });
      expect(s.rules.revealRounds).toEqual([3, 8, 13, 18, 22]);
      expect(s.players[0].tickets).toMatchObject({ schatten: 5, doppel: 2 });
    }

    // Ausdrücklich gesetzte Regeln haben Vorrang
    const eigen = createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B'], rules: { revealRounds: [4] } });
    expect(eigen.rules.revealRounds).toEqual([4]);
  });

  it('lehnt 0 oder 6 Detektive ab', () => {
    expect(() => createGame(map, { schattenName: 'S', detectiveNames: [] })).toThrow();
    expect(() => createGame(map, { schattenName: 'S', detectiveNames: ['a', 'b', 'c', 'd', 'e', 'f'] })).toThrow();
  });
});

describe('legalMoves', () => {
  it('Fähre nur für den Schatten mit Schattenticket', () => {
    // 21 hat Fähre nach 32
    const s = setup(21, [60]);
    expect(legalMoves(s, map)).toContainEqual({ to: 32, ticket: 'schatten' });
    s.players[0].tickets.schatten = 0;
    expect(legalMoves(s, map).some((m) => m.to === 32)).toBe(false);

    const d = setup(60, [21]);
    expect(legalMovesFor(d, map, 1).some((m) => m.to === 32)).toBe(false);
  });

  it('Detektive blockieren einander, aber nicht den Schatten-Fang', () => {
    const s = setup(2, [1, 11]);
    const d1 = legalMovesFor(s, map, 1).map((m) => m.to);
    expect(d1).toContain(2); // Schatten-Feld
    expect(d1).not.toContain(11); // anderer Detektiv
  });

  it('Schatten kann nicht auf Detektiv-Felder ziehen', () => {
    const s = setup(2, [1, 3]);
    const targets = legalMoves(s, map).map((m) => m.to);
    expect(targets).not.toContain(1);
    expect(targets).not.toContain(3);
    expect(targets).toContain(12);
  });

  it('ohne passendes Ticket kein Zug', () => {
    const s = setup(60, [1]);
    s.players[1].tickets.metro = 0;
    expect(legalMovesFor(s, map, 1).some((m) => m.ticket === 'metro')).toBe(false);
  });
});

describe('applyMove', () => {
  it('Schatten-Zug: Ticket weg, Fahrtentafel, Detektiv ist dran', () => {
    const s = setup(2, [60, 59]);
    const n = applyMove(s, map, { to: 12, ticket: 'rad' });
    expect(n.players[0].position).toBe(12);
    expect(n.players[0].tickets.rad).toBe(3);
    expect(n.round).toBe(1);
    expect(n.log).toEqual([{ round: 1, ticket: 'rad', position: 12, revealed: false, partOfDouble: false }]);
    expect(n.turn).toBe(1);
    expect(s.players[0].position).toBe(2); // unverändert (immutabel)
  });

  it('wirft bei ungültigem Zug', () => {
    const s = setup(2, [60]);
    expect(() => applyMove(s, map, { to: 55, ticket: 'rad' })).toThrow();
    expect(() => applyMove(s, map, { to: 12, ticket: 'metro' })).toThrow();
  });

  it('Detektiv-Tickets gehen an den Schatten', () => {
    let s = setup(2, [60]);
    s = applyMove(s, map, { to: 12, ticket: 'rad' });
    s = applyMove(s, map, { to: 46, ticket: 'metro' });
    expect(s.players[1].tickets.metro).toBe(3);
    expect(s.players[0].tickets.metro).toBe(4);
    expect(s.turn).toBe(0);
  });

  it('Fang beendet das Spiel', () => {
    let s = setup(1, [3]);
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    expect(s.status).toBe('detectives_won');
    expect(() => applyMove(s, map, { to: 1, ticket: 'rad' })).toThrow();
  });

  it('Schatten taucht in Runde 3 auf', () => {
    let s = setup(1, [60]);
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    s = applyMove(s, map, { to: 50, ticket: 'rad' });
    s = applyMove(s, map, { to: 3, ticket: 'rad' });
    s = applyMove(s, map, { to: 49, ticket: 'rad' });
    expect(lastKnownPosition(s)).toBeNull();
    s = applyMove(s, map, { to: 4, ticket: 'rad' });
    expect(s.log[2].revealed).toBe(true);
    expect(lastKnownPosition(s)).toBe(4);
  });

  it('Detektiv ohne Züge setzt aus', () => {
    let s = setup(1, [60, 59]);
    s.players[1].tickets = { rad: 0, tram: 0, metro: 0, seilbahn: 0, schatten: 0, doppel: 0 };
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    expect(s.turn).toBe(2);
  });

  it('Schatten gewinnt, wenn kein Detektiv mehr ziehen kann', () => {
    let s = setup(1, [60]);
    s.players[1].tickets = { rad: 0, tram: 0, metro: 0, seilbahn: 0, schatten: 0, doppel: 0 };
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    expect(s.status).toBe('schatten_won');
  });

  it('Schatten gewinnt nach der letzten Runde', () => {
    let s = setup(1, [60], { rules: { ...setup(1, [60]).rules, maxRounds: 2 } });
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    s = applyMove(s, map, { to: 50, ticket: 'rad' });
    s = applyMove(s, map, { to: 1, ticket: 'rad' });
    expect(s.status).toBe('running');
    s = applyMove(s, map, { to: 49, ticket: 'rad' });
    expect(s.status).toBe('schatten_won');
  });

  it('Detektive gewinnen, wenn der Schatten eingekesselt ist', () => {
    // Feld 1 hat nur 2, 11 (Rad) und 25 (Metro) als Nachbarn.
    let s = setup(2, [3, 21]);
    s.players[0].tickets.metro = 0;
    s.players[0].tickets.schatten = 0;
    s = applyMove(s, map, { to: 1, ticket: 'rad' });
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    expect(s.status).toBe('running');
    s = applyMove(s, map, { to: 11, ticket: 'rad' });
    expect(s.status).toBe('detectives_won');
    expect(s.endReason).toContain('eingekesselt');
  });
});

describe('Doppelzug', () => {
  it('zwei Schatten-Züge hintereinander, dann Detektive', () => {
    let s = setup(1, [60]);
    expect(canDeclareDouble(s)).toBe(true);
    s = declareDouble(s);
    expect(s.players[0].tickets.doppel).toBe(1);
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    expect(s.turn).toBe(0);
    expect(canDeclareDouble(s)).toBe(false);
    s = applyMove(s, map, { to: 3, ticket: 'rad' });
    expect(s.turn).toBe(1);
    expect(s.round).toBe(2);
    expect(s.log.map((l) => l.partOfDouble)).toEqual([true, true]);
  });

  it('nicht möglich in der letzten Runde oder ohne Ticket', () => {
    const s = setup(1, [60]);
    expect(canDeclareDouble({ ...s, round: 21 })).toBe(false);
    s.players[0].tickets.doppel = 0;
    expect(canDeclareDouble(s)).toBe(false);
    expect(() => declareDouble(s)).toThrow();
  });

  it('nicht während Detektive dran sind', () => {
    let s = setup(1, [60]);
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    expect(canDeclareDouble(s)).toBe(false);
  });
});

describe('detectiveView', () => {
  it('versteckt die Position bis zum Auftauchen', () => {
    let s = setup(1, [60]);
    s = applyMove(s, map, { to: 2, ticket: 'rad' });
    const v = detectiveView(s);
    expect(v.players[0].position).toBe(UNKNOWN);
    expect(v.log[0].position).toBe(UNKNOWN);
    expect(v.log[0].ticket).toBe('rad');
    expect(v.schattenStart).toBe(UNKNOWN);
    expect(s.players[0].position).toBe(2); // Original unverändert
  });
});

describe('Zufallspartien', () => {
  it('500 zufällige Partien laufen fehlerfrei bis zum Ende', () => {
    const results = { detectives_won: 0, schatten_won: 0 };
    for (let g = 0; g < 500; g++) {
      const rng = createRng(g);
      const count = 1 + (g % 5);
      let s = createGame(map, {
        schattenName: 'S',
        detectiveNames: Array.from({ length: count }, (_, i) => `D${i}`),
        seed: g,
      });
      let steps = 0;
      while (s.status === 'running') {
        if (canDeclareDouble(s) && rng() < 0.1) s = declareDouble(s);
        const moves = legalMoves(s, map);
        expect(moves.length).toBeGreaterThan(0);
        s = applyMove(s, map, moves[Math.floor(rng() * moves.length)]);
        expect(++steps).toBeLessThan(500);
      }
      expect(s.round).toBeLessThanOrEqual(s.rules.maxRounds);
      results[s.status]++;
    }
    expect(results.detectives_won + results.schatten_won).toBe(500);
  });
});
