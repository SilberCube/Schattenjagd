import { useEffect, useRef, useState } from 'react';
import { sightingHeadline } from '../game';
import type { GameMap, GameState } from '../game';
import { moveSnapshot, newMove } from './moveEvents';
import type { MoveSnapshot } from './moveEvents';

/** Meldung über der Karte: Auftauchen des Schattens (Zeitung) oder Funkspruch einer Fähigkeit. */
type Sighting =
  | { kind: 'zeitung'; round: number; position: number; key: number }
  | { kind: 'funk'; round: number; text: string; key: number };

/** Wie lange das Extrablatt stehen bleibt (ms) – passt zur CSS-Animation. */
const SHOW_MS = 5200;

/**
 * Zeitungsausschnitt oben über der Karte, wenn der Schatten auftaucht.
 * Mit `paused` (z. B. solange das Tablet beim Schatten ist) wartet die Meldung,
 * bis die Detektive wieder auf die Karte schauen. Antippen schließt sie.
 */
export function Extrablatt({ map, view, paused = false }: { map: GameMap; view: GameState; paused?: boolean }) {
  const prev = useRef<MoveSnapshot | null>(null);
  const counter = useRef(0);
  const [pending, setPending] = useState<Sighting[]>([]);
  const notesSeen = useRef<number | null>(null);
  const [shown, setShown] = useState<Sighting | null>(null);

  useEffect(() => {
    const now = moveSnapshot(view);
    const p = prev.current;
    prev.current = now;
    const notes = view.abilities?.notes ?? [];
    const seen = notesSeen.current;
    notesSeen.current = notes.length;
    if (!p) return; // erster Blick auf das Spiel: nichts nachspielen
    if (now.log < p.log) setPending([]); // Zug zurückgenommen
    const add: Sighting[] = [];
    const move = newMove(p, now, view);
    if (move?.revealed) {
      const entry = view.log[view.log.length - 1];
      add.push({ kind: 'zeitung', round: entry.round, position: entry.position, key: ++counter.current });
    }
    if (seen !== null) {
      for (const n of notes.slice(seen)) add.push({ kind: 'funk', round: n.round, text: n.text, key: ++counter.current });
    }
    if (add.length) setPending((q) => [...q, ...add]);
  }, [view]);

  useEffect(() => {
    if (paused || shown || !pending.length) return;
    setShown(pending[0]);
    setPending((q) => q.slice(1));
  }, [paused, pending, shown]);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [shown]);

  if (!shown) return null;
  return (
    <div className="extrablatt-wrap" key={shown.key}>
      {shown.kind === 'zeitung' ? (
        <button className="extrablatt" onClick={() => setShown(null)} aria-live="polite">
          <span className="extrablatt-head">
            <span>Nebelhafener Abendblatt</span>
            <span className="extrablatt-tag">Extrablatt</span>
          </span>
          <span className="extrablatt-title">{sightingHeadline(map, shown.position, shown.round)}</span>
          <span className="extrablatt-line">
            Runde {shown.round} · Feld {shown.position}
          </span>
        </button>
      ) : (
        <button className="extrablatt funk" onClick={() => setShown(null)} aria-live="polite">
          <span className="extrablatt-head">
            <span>Polizeifunk</span>
            <span className="extrablatt-tag">Runde {shown.round}</span>
          </span>
          <span className="extrablatt-title">{shown.text}</span>
        </button>
      )}
    </div>
  );
}
