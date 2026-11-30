import type { GameState, MoveTicket } from '../game';

/** Was man an einem Spielstand ablesen muss, um neue Züge zu erkennen – gleich in voller und Detektiv-Sicht. */
export interface MoveSnapshot {
  log: number;
  det: number;
}

export function moveSnapshot(view: GameState): MoveSnapshot {
  return { log: view.log.length, det: view.trail?.filter((t) => t.player !== 0).length ?? 0 };
}

/** Der Zug, der zwischen zwei Ständen dazugekommen ist (Rückgängig zählt nicht). */
export function newMove(
  p: MoveSnapshot,
  now: MoveSnapshot,
  view: GameState,
): { ticket: MoveTicket; player: number; revealed: boolean } | null {
  if (now.log > p.log) {
    const entry = view.log[now.log - 1];
    return { ticket: entry.ticket, player: 0, revealed: !!entry.revealed };
  }
  if (now.det > p.det) {
    const m = view.trail!.filter((t) => t.player !== 0).at(-1)!;
    return { ticket: m.ticket, player: m.player, revealed: false };
  }
  return null;
}
