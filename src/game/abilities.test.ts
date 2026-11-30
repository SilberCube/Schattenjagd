import { describe, expect, it } from 'vitest';
import {
  DETECTIVE_ABILITIES,
  activeBlocks,
  applyAbility,
  canUseAbility,
  revealedIntel,
  sperreTargets,
  zeugenTargets,
} from './abilities';
import { applyMove, canDeclareDouble, createGame, declareDouble, legalMoves, legalMovesFor } from './engine';
import { createRng } from './rng';
import { TESTKARTE as map } from './testkarte';
import type { DetectiveAbility, GameState } from './types';

/** Testzustand mit festen Positionen und Fähigkeiten. */
function setup(schatten: number, detectives: number[], roles: DetectiveAbility[]): GameState {
  const s = createGame(map, {
    schattenName: 'S',
    detectiveNames: detectives.map((_, i) => `D${i + 1}`),
    seed: 1,
    abilities: roles,
  });
  s.players[0].position = schatten;
  detectives.forEach((pos, i) => (s.players[i + 1].position = pos));
  return s;
}

/** Schatten zieht irgendwohin (erster gültiger Zug), danach sind die Detektive dran. */
const schattenMoves = (s: GameState) => applyMove(s, map, legalMoves(s, map)[0]);

const neighbors = (id: number) => [...new Set(map.adjacency[id].map((c) => c.to))];

describe('Spezialfähigkeiten', () => {
  it('sind ohne Einschalten nicht da', () => {
    const s = createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B'], seed: 3 });
    expect(s.abilities).toBeUndefined();
    expect(canUseAbility(s)).toBe(false);
  });

  it('verteilt zufällig verschiedene Rollen, der Schatten hat Falsche Zeugen', () => {
    for (let seed = 0; seed < 20; seed++) {
      const s = createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B', 'C', 'D', 'E'], seed, abilities: 'random' });
      expect(s.abilities!.roles[0]).toBe('zeugen');
      const det = s.abilities!.roles.slice(1);
      expect(new Set(det).size).toBe(5);
      det.forEach((r) => expect(DETECTIVE_ABILITIES).toContain(r));
    }
  });

  it('lehnt doppelte Rollen ab', () => {
    expect(() => createGame(map, { schattenName: 'S', detectiveNames: ['A', 'B'], abilities: ['sprint', 'sprint'] })).toThrow();
  });

  it('Straßensperre hält den Schatten zwei Runden lang fern', () => {
    // Detektiv neben dem Schatten, sperrt ein gemeinsames Nachbarfeld
    const schatten = map.schattenStarts[0];
    const target = neighbors(schatten)[0];
    const detPos = neighbors(target).find((n) => n !== schatten && !map.schattenStarts.includes(n))!;
    let s = setup(schatten, [detPos], ['sperre']);
    s = schattenMoves(s); // Runde 1, jetzt Detektiv
    s.players[0].position = schatten;
    expect(sperreTargets(s, map)).toContain(target);
    s = applyAbility(s, map, { kind: 'sperre', node: target });
    expect(activeBlocks(s)).toEqual([target]);
    expect(canUseAbility(s)).toBe(false); // nur einmal
    // Runde 2 und 3 gesperrt, Runde 4 wieder frei
    for (const round of [1, 2]) {
      const t = { ...structuredClone(s), round, turn: 0 };
      expect(legalMovesFor(t, map, 0).some((m) => m.to === target)).toBe(false);
    }
    const later = { ...structuredClone(s), round: 3, turn: 0 };
    expect(legalMovesFor(later, map, 0).some((m) => m.to === target)).toBe(true);
    // Detektive dürfen das Feld weiter betreten
    expect(legalMovesFor(s, map, 1).some((m) => m.to === target)).toBe(true);
  });

  it('Sprint: die Streife zieht zweimal hintereinander', () => {
    let s = setup(map.schattenStarts[0], [map.detectiveStarts[0], map.detectiveStarts[1]], ['sprint', 'ortung']);
    s = schattenMoves(s);
    expect(s.turn).toBe(1);
    s = applyAbility(s, map, { kind: 'sprint' });
    s = applyMove(s, map, legalMoves(s, map)[0]);
    expect(s.turn).toBe(1); // nochmal dran
    s = applyMove(s, map, legalMoves(s, map)[0]);
    if (s.status === 'running') expect(s.turn).toBe(2);
  });

  it('Ortung und Witterung verraten etwas – danach kein Rückgängig', () => {
    let s = setup(map.schattenStarts[0], [map.detectiveStarts[0], map.detectiveStarts[1]], ['ortung', 'witterung']);
    s = schattenMoves(s);
    const o = applyAbility(s, map, { kind: 'ortung' });
    expect(o.abilities!.notes.at(-1)!.text).toMatch(/^Funkzentrale: Der Schatten hält sich (im|in der|an der|auf der|am) /);
    expect(revealedIntel(s, o)).toBe(true);
    let t = applyMove(o, map, legalMoves(o, map)[0]);
    if (t.status !== 'running' || t.turn !== 2) return;
    const w = applyAbility(t, map, { kind: 'witterung' });
    expect(w.abilities!.notes.at(-1)!.intel).toBe(true);
    expect(revealedIntel(t, w)).toBe(true);
  });

  it('Kontrolle deckt das nächste Schattenticket auf', () => {
    let s = setup(map.schattenStarts[0], [map.detectiveStarts[0]], ['kontrolle']);
    s = schattenMoves(s);
    s = applyAbility(s, map, { kind: 'kontrolle' });
    expect(s.abilities!.control).toBe(true);
    s = applyMove(s, map, legalMoves(s, map)[0]);
    if (s.status !== 'running') return;
    expect(s.turn).toBe(0);
    const before = s;
    const move = legalMoves(s, map).find((m) => m.ticket === 'schatten')!;
    s = applyMove(s, map, move);
    const entry = s.log.at(-1)!;
    expect(entry.ticket).toBe('schatten');
    expect(entry.controlled!.length).toBeGreaterThan(0);
    expect(s.abilities!.control).toBe(false);
    expect(revealedIntel(before, s)).toBe(true);
  });

  it('Hafenpolizei fährt einmal kostenlos mit der Fähre', () => {
    // Detektiv an einem Fähranleger
    const pier = map.edges.find((e) => e.transport === 'faehre')!;
    const schatten = map.schattenStarts.find((n) => n !== pier.a && n !== pier.b)!;
    let s = setup(schatten, [pier.a], ['hafen']);
    s = schattenMoves(s);
    s.players[1].position = pier.a;
    expect(legalMoves(s, map).some((m) => m.ticket === 'schatten')).toBe(false);
    s = applyAbility(s, map, { kind: 'hafen' });
    const ferry = legalMoves(s, map).find((m) => m.ticket === 'schatten' && m.to === pier.b)!;
    expect(ferry).toBeTruthy();
    const tickets = { ...s.players[1].tickets };
    const schattenTickets = { ...s.players[0].tickets };
    s = applyMove(s, map, ferry);
    expect(s.players[1].position).toBe(pier.b);
    expect(s.players[1].tickets).toEqual(tickets);
    expect(s.players[0].tickets).toEqual(schattenTickets);
    expect(s.abilities!.ferry).toBe(false);
  });

  it('Falsche Zeugen verschieben das nächste Auftauchen um 1–2 Runden', () => {
    const s = setup(map.schattenStarts[0], [map.detectiveStarts[0]], ['sprint']);
    expect(zeugenTargets(s)).toEqual([1, 2, 4, 5]);
    expect(() => applyAbility(s, map, { kind: 'zeugen', to: 8 })).toThrow();
    const t = applyAbility(s, map, { kind: 'zeugen', to: 5 });
    expect(t.rules.revealRounds).toEqual([5, 8, 13, 18, 22]);
    expect(canUseAbility(t)).toBe(false);
    // Auftauchen gilt jetzt in Runde 5, nicht mehr in Runde 3
    let g = t;
    while (g.status === 'running' && g.round < 5) g = applyMove(g, map, legalMoves(g, map)[0]);
    if (g.log.length >= 5) {
      expect(g.log[2].revealed).toBe(false);
      expect(g.log[4].revealed).toBe(true);
    }
  });

  it('zufällige Partien mit allen Fähigkeiten laufen sauber durch', () => {
    for (let seed = 0; seed < 60; seed++) {
      const rng = createRng(seed);
      const count = 1 + (seed % 5);
      let s = createGame(map, {
        schattenName: 'S',
        detectiveNames: Array.from({ length: count }, (_, i) => `D${i}`),
        seed,
        abilities: 'random',
      });
      let steps = 0;
      while (s.status === 'running' && steps++ < 400) {
        if (canUseAbility(s) && rng() < 0.3) {
          const kind = s.abilities!.roles[s.turn];
          if (kind === 'zeugen') s = applyAbility(s, map, { kind, to: zeugenTargets(s)[0] });
          else if (kind === 'sperre') s = applyAbility(s, map, { kind, node: sperreTargets(s, map)[0] });
          else s = applyAbility(s, map, { kind });
        }
        if (canDeclareDouble(s) && rng() < 0.1) s = declareDouble(s);
        const moves = legalMoves(s, map);
        expect(moves.length).toBeGreaterThan(0);
        s = applyMove(s, map, moves[Math.floor(rng() * moves.length)]);
      }
      expect(s.status).not.toBe('running');
      expect(s.abilities!.used.filter(Boolean).length).toBeLessThanOrEqual(count + 1);
    }
  });
});
