import { useEffect, useRef, useState } from 'react';
import { sightingHeadline } from '../game';
import type { GameMap, GameState } from '../game';
import { moveSnapshot, newMove } from './moveEvents';
import type { MoveSnapshot } from './moveEvents';

interface Sighting {
  round: number;
  position: number;
  key: number;
}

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
  const [pending, setPending] = useState<Sighting | null>(null);
  const [shown, setShown] = useState<Sighting | null>(null);

  useEffect(() => {
    const now = moveSnapshot(view);
    const p = prev.current;
    prev.current = now;
    if (!p) return; // erster Blick auf das Spiel: nichts nachspielen
    if (now.log < p.log) setPending(null); // Zug zurückgenommen
    const move = newMove(p, now, view);
    if (!move?.revealed) return;
    const entry = view.log[view.log.length - 1];
    setPending({ round: entry.round, position: entry.position, key: ++counter.current });
  }, [view]);

  useEffect(() => {
    if (paused || !pending) return;
    setShown(pending);
    setPending(null);
  }, [paused, pending]);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [shown]);

  if (!shown) return null;
  return (
    <div className="extrablatt-wrap" key={shown.key}>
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
    </div>
  );
}
