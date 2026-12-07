import { useEffect, useRef } from 'react';
import type { GameState } from '../game';
import { moveSnapshot, newMove } from './moveEvents';
import type { MoveSnapshot } from './moveEvents';
import { playSound, playTicket } from './sound';
import { BUZZ, buzz } from './comfort';

/**
 * Spielt Klänge (und Vibration beim Auftauchen und am Spielende) zu dem, was im Spiel passiert – egal ob der Zug an diesem Gerät oder
 * (online) an einem anderen gemacht wurde. Funktioniert mit voller und Detektiv-Sicht:
 * es zählt nur, was in beiden Sichten gleich ist (Fahrtentafel, Detektiv-Züge).
 */
export function useGameSounds(view: GameState | null) {
  const prev = useRef<(MoveSnapshot & { double: GameState['double']; status: GameState['status'] }) | null>(null);

  useEffect(() => {
    if (!view) {
      prev.current = null;
      return;
    }
    const now = { ...moveSnapshot(view), double: view.double, status: view.status };
    const p = prev.current;
    prev.current = now;
    if (!p) return; // erster Blick auf das Spiel: nichts nachspielen

    const move = newMove(p, now, view);
    if (move) {
      playTicket(move.ticket);
      if (move.revealed) {
        playSound('pfiff', 0.9, 0.9);
        buzz(BUZZ.reveal);
      }
    }
    if (p.double === 'none' && now.double === 'first') playSound('stempel');
    if (p.status === 'running' && now.status !== 'running') {
      playSound('papier', 0.8, 0.9);
      buzz(BUZZ.end);
      playSound(now.status === 'detectives_won' ? 'sieg' : 'flucht', 1, 1.4);
    }
  }, [view]);
}

/**
 * Kurzes Vibrieren, sobald ein neuer Zug für dieses Gerät beginnt („Du bist dran“).
 * `mine`: Ist der Zug für dieses Gerät? (Tablet: immer, online: nur eigene Plätze)
 */
export function useTurnBuzz(view: GameState, mine: boolean) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false; // beim Öffnen/Fortsetzen nicht gleich losbrummen
      return;
    }
    if (mine && view.status === 'running') buzz(BUZZ.turn);
  }, [view.turn, view.round, mine]); // eslint-disable-line react-hooks/exhaustive-deps
}
