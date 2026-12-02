import { activeBlocks, controlText, createAbilities, transportsBetween } from './abilities';
import { createRng, shuffle } from './rng';
import { DEFAULT_RULES, MAX_DETECTIVES, MIN_DETECTIVES, rulesFor } from './rules';
import type { DetectiveAbility, GameMap, GameState, Move, Player, Rules } from './types';

export interface NewGameOptions {
  schattenName: string;
  detectiveNames: string[];
  seed?: number;
  rules?: Partial<Rules>;
  /** Zeitpunkt des Spielstarts (ms seit 1970) – für die Tageszeit auf der Karte */
  startedAt?: number;
  /** Spezialfähigkeiten einschalten: Fähigkeit je Detektiv oder zufällig verteilen */
  abilities?: DetectiveAbility[] | 'random';
}

export function createGame(map: GameMap, opts: NewGameOptions): GameState {
  const count = opts.detectiveNames.length;
  if (count < MIN_DETECTIVES || count > MAX_DETECTIVES) {
    throw new Error(`Es werden ${MIN_DETECTIVES}–${MAX_DETECTIVES} Detektive benötigt, nicht ${count}.`);
  }
  if (count > map.detectiveStarts.length) throw new Error('Zu wenige Startfelder für Detektive.');

  // Grundregeln, dann Stadt und Gruppengröße, zuletzt ausdrücklich gesetzte Regeln
  const rules: Rules = { ...DEFAULT_RULES, ...rulesFor(map.city ?? 'nebelhafen', count), ...opts.rules };
  const rng = createRng(opts.seed ?? Date.now());
  const schattenStart = shuffle(rng, map.schattenStarts)[0];
  const detectiveStarts = shuffle(rng, map.detectiveStarts).slice(0, count);

  const players: Player[] = [
    { id: 'schatten', name: opts.schattenName, role: 'schatten', position: schattenStart, tickets: { ...rules.schattenTickets } },
    ...opts.detectiveNames.map((name, i) => ({
      id: `detektiv-${i + 1}`,
      name,
      role: 'detektiv' as const,
      position: detectiveStarts[i],
      tickets: { ...rules.detectiveTickets },
    })),
  ];

  return {
    rules,
    round: 0,
    turn: 0,
    players,
    schattenStart,
    log: [],
    starts: players.map((p) => p.position),
    trail: [],
    double: 'none',
    status: 'running',
    endReason: null,
    ...(opts.startedAt !== undefined && { startedAt: opts.startedAt }),
    ...(opts.abilities && { abilities: createAbilities(count, opts.abilities, rng) }),
  };
}

export function currentPlayer(s: GameState): Player {
  return s.players[s.turn];
}

/** Alle gültigen Züge des Spielers mit Index `idx` (unabhängig davon, wer gerade dran ist). */
export function legalMovesFor(s: GameState, map: GameMap, idx: number): Move[] {
  const p = s.players[idx];
  const blocked = new Set(s.players.filter((o, i) => i !== idx && o.role === 'detektiv').map((o) => o.position));
  // Straßensperren gelten nur für den Schatten
  if (p.role === 'schatten') for (const n of activeBlocks(s)) blocked.add(n);
  // Hafenpolizei: in diesem Zug darf der Detektiv am Zug die Fähre nehmen (kostenlos)
  const ferry = p.role === 'detektiv' && idx === s.turn && !!s.abilities?.ferry;
  const moves: Move[] = [];
  const seen = new Set<string>();
  const push = (m: Move) => {
    const k = `${m.to}:${m.ticket}`;
    if (!seen.has(k)) {
      seen.add(k);
      moves.push(m);
    }
  };
  for (const c of map.adjacency[p.position] ?? []) {
    if (blocked.has(c.to)) continue;
    if (c.transport !== 'faehre' && p.tickets[c.transport] > 0) push({ to: c.to, ticket: c.transport });
    if (p.role === 'schatten' && p.tickets.schatten > 0) push({ to: c.to, ticket: 'schatten' });
    if (ferry && c.transport === 'faehre') push({ to: c.to, ticket: 'schatten' });
  }
  return moves;
}

export function legalMoves(s: GameState, map: GameMap): Move[] {
  if (s.status !== 'running') return [];
  return legalMovesFor(s, map, s.turn);
}

export function canDeclareDouble(s: GameState): boolean {
  return (
    s.status === 'running' &&
    s.turn === 0 &&
    s.double === 'none' &&
    s.players[0].tickets.doppel > 0 &&
    s.round + 2 <= s.rules.maxRounds
  );
}

export function declareDouble(s: GameState): GameState {
  if (!canDeclareDouble(s)) throw new Error('Doppelzug ist gerade nicht möglich.');
  const next = structuredClone(s);
  next.players[0].tickets.doppel--;
  next.double = 'first';
  return next;
}

export function applyMove(s: GameState, map: GameMap, move: Move): GameState {
  if (s.status !== 'running') throw new Error('Das Spiel ist vorbei.');
  if (!legalMoves(s, map).some((m) => m.to === move.to && m.ticket === move.ticket)) {
    throw new Error(`Ungültiger Zug: Feld ${move.to} mit ${move.ticket}.`);
  }

  const next = structuredClone(s);
  const p = next.players[next.turn];
  const from = p.position;
  // Fährfahrt der Hafenpolizei kostet nichts
  const ferryRide = p.role === 'detektiv' && move.ticket === 'schatten';
  if (!ferryRide) p.tickets[move.ticket]--;
  p.position = move.to;
  const a = next.abilities;

  if (p.role === 'schatten') next.round++;
  next.trail?.push({ player: next.turn, ticket: move.ticket, to: move.to, round: next.round });

  if (p.role === 'schatten') {
    next.log.push({
      round: next.round,
      ticket: move.ticket,
      position: move.to,
      revealed: next.rules.revealRounds.includes(next.round),
      partOfDouble: next.double !== 'none',
    });
    if (a?.control && move.ticket === 'schatten') {
      const transports = transportsBetween(map, from, move.to);
      next.log[next.log.length - 1].controlled = transports;
      a.control = false;
      a.notes.push({ round: next.round, player: 0, ability: 'kontrolle', text: controlText(next.round, transports), intel: true });
    }
    if (next.double === 'first') {
      next.double = 'second';
      // Zweiter Zug nur, wenn überhaupt möglich – sonst verfällt er.
      if (legalMovesFor(next, map, 0).length > 0) return next;
    }
    next.double = 'none';
    return startDetectivePhase(next, map);
  }

  if (next.rules.detectiveTicketsToSchatten && !ferryRide) next.players[0].tickets[move.ticket]++;
  if (move.to === next.players[0].position) {
    return end(next, 'detectives_won', `${p.name} hat den Schatten auf Feld ${move.to} gestellt!`);
  }
  if (a) {
    a.ferry = false;
    if (a.sprint) {
      // Sprint der Streife: gleich noch ein Zug, wenn möglich
      a.sprint = false;
      if (legalMovesFor(next, map, next.turn).length > 0) return next;
    }
  }
  return advanceFrom(next, map, next.turn + 1);
}

function startDetectivePhase(s: GameState, map: GameMap): GameState {
  const anyCanMove = s.players.some((p, i) => p.role === 'detektiv' && legalMovesFor(s, map, i).length > 0);
  if (!anyCanMove) return end(s, 'schatten_won', 'Kein Detektiv kann mehr ziehen – der Schatten entkommt.');
  return advanceFrom(s, map, 1);
}

/** Nächsten zugfähigen Detektiv ab `idx` suchen; sonst Runde beenden. Mutiert `s`. */
function advanceFrom(s: GameState, map: GameMap, idx: number): GameState {
  for (let i = idx; i < s.players.length; i++) {
    if (legalMovesFor(s, map, i).length > 0) {
      s.turn = i;
      return s;
    }
  }
  if (s.round >= s.rules.maxRounds) {
    return end(s, 'schatten_won', `Der Schatten ist ${s.rules.maxRounds} Runden lang entkommen!`);
  }
  s.turn = 0;
  if (legalMovesFor(s, map, 0).length === 0) {
    return end(s, 'detectives_won', 'Der Schatten ist eingekesselt und kann nicht mehr ziehen!');
  }
  return s;
}

function end(s: GameState, status: GameState['status'], reason: string): GameState {
  s.status = status;
  s.endReason = reason;
  return s;
}
