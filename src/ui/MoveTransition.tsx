import { useEffect, useId, useRef, useState } from 'react';
import type { GameState, MoveTicket } from '../game';
import { moveSnapshot, newMove } from './moveEvents';
import type { MoveSnapshot } from './moveEvents';

/** Strichzeichnungen der Verkehrsmittel, alle im selben 120×80-Rahmen. */
export function TransportGlyph({ ticket }: { ticket: MoveTicket | 'faehre' }) {
  // pathLength=1 an jedem Strich → die Zeichen-Animation braucht keine Längen zu kennen
  const p = { pathLength: 1 } as const;
  switch (ticket) {
    case 'rad':
      return (
        <g>
          <circle {...p} cx="30" cy="54" r="17" />
          <circle {...p} cx="90" cy="54" r="17" />
          <polyline {...p} points="30,54 56,54 47,30 30,54" />
          <polyline {...p} points="47,30 82,30 56,54" />
          <polyline {...p} points="90,54 79,22 88,20" />
          <line {...p} x1="40" y1="26" x2="54" y2="26" />
        </g>
      );
    case 'tram':
      return (
        <g>
          {/* Stromabnehmer */}
          <polyline {...p} points="52,26 62,18 54,10" />
          <line {...p} x1="46" y1="10" x2="64" y2="10" />
          {/* Wagenkasten mit abgeschrägten Enden */}
          <path {...p} d="M22,26 H98 Q108,26 110,38 L112,60 H8 L10,38 Q12,26 22,26 Z" />
          {/* Fenster und Tür */}
          <rect {...p} x="18" y="33" width="16" height="12" rx="2" />
          <rect {...p} x="40" y="33" width="16" height="12" rx="2" />
          <rect {...p} x="62" y="33" width="16" height="12" rx="2" />
          <path {...p} d="M86,60 V35 Q86,33 88,33 H98 Q100,33 100,35 V60" />
          {/* Drehgestelle und Schiene */}
          <circle {...p} cx="26" cy="65" r="4" />
          <circle {...p} cx="38" cy="65" r="4" />
          <circle {...p} cx="82" cy="65" r="4" />
          <circle {...p} cx="94" cy="65" r="4" />
          <line {...p} x1="2" y1="71" x2="118" y2="71" />
        </g>
      );
    case 'metro':
      return (
        <g>
          <rect {...p} x="36" y="6" width="48" height="56" rx="16" />
          <line {...p} x1="52" y1="13" x2="68" y2="13" />
          <path {...p} d="M42,22 Q60,18 78,22 V34 Q60,40 42,34 Z" />
          <circle {...p} cx="48" cy="49" r="3.5" />
          <circle {...p} cx="72" cy="49" r="3.5" />
          <line {...p} x1="48" y1="62" x2="38" y2="76" />
          <line {...p} x1="72" y1="62" x2="82" y2="76" />
          <line {...p} x1="42" y1="70" x2="78" y2="70" />
        </g>
      );
    case 'seilbahn':
      return (
        <g>
          {/* Tragseil, Laufwerk, Gehänge und Kabine mit Fenstern */}
          <path {...p} d="M2,14 Q60,26 118,12" />
          <path {...p} d="M50,20 H70 M54,20 L56,16 M66,20 L64,16" />
          <line {...p} x1="60" y1="20" x2="60" y2="34" />
          <path {...p} d="M38,34 H82 Q88,34 88,40 V62 Q88,68 82,68 H38 Q32,68 32,62 V40 Q32,34 38,34 Z" />
          <rect {...p} x="38" y="40" width="18" height="12" rx="2" />
          <rect {...p} x="64" y="40" width="18" height="12" rx="2" />
          <line {...p} x1="32" y1="58" x2="88" y2="58" />
        </g>
      );
    case 'faehre':
      return (
        <g>
          {/* Rumpf, Aufbau mit Fenstern, Schornstein, Wellen */}
          <path {...p} d="M14,46 H106 L96,60 H24 Z" />
          <path {...p} d="M36,46 V32 H82 V46" />
          <line {...p} x1="46" y1="38" x2="52" y2="38" />
          <line {...p} x1="58" y1="38" x2="64" y2="38" />
          <line {...p} x1="70" y1="38" x2="76" y2="38" />
          <path {...p} d="M70,32 V20 H78 V32" />
          <path {...p} d="M8,70 Q18,64 28,70 T48,70 T68,70 T88,70 T108,70" />
        </g>
      );
    case 'schatten':
      // Hut mit Krempe – der Schatten ist mit einem Schatten-Ticket unterwegs
      return (
        <g>
          <path {...p} d="M38,50 C36,30 44,20 50,26 Q60,32 70,26 C76,20 84,30 82,50" />
          <path {...p} d="M18,52 Q60,66 102,52" />
          <path {...p} d="M39,45 Q60,52 81,45" />
        </g>
      );
  }
}

interface Shown {
  ticket: MoveTicket | 'faehre';
  key: number;
}

/** Dauer eines Übergangs in ms – muss zur CSS-Animation passen. */
const DURATION = 3400;

/**
 * Durchsichtige Einblendung mitten über der Karte, wenn jemand gezogen hat: das Symbol des
 * Verkehrsmittels wird wie mit Tusche gezeichnet, fährt ein Stück und verblasst.
 * Gehört als Kind in das Board (das gibt den Rahmen zum Zentrieren vor).
 * Fängt keine Berührungen ab; mehrere schnelle Züge kommen nacheinander.
 * Mit „paused" (an einem Gerät: solange ein Umschlag/Hinweis die Karte verdeckt) warten die
 * Übergänge, bis wieder jemand auf die Karte schaut.
 */
export function MoveTransition({ view, paused = false }: { view: GameState; paused?: boolean }) {
  const prev = useRef<MoveSnapshot | null>(null);
  const counter = useRef(0);
  const [queue, setQueue] = useState<Shown[]>([]);
  const [shown, setShown] = useState<Shown | null>(null);
  const id = useId().replace(/:/g, '');

  useEffect(() => {
    const now = moveSnapshot(view);
    const p = prev.current;
    prev.current = now;
    if (!p) return; // erster Blick auf das Spiel: nichts nachspielen
    const move = newMove(p, now, view);
    if (!move) return;
    // Ein Detektiv mit „Schattenticket" ist die Hafenpolizei auf der Fähre
    const ticket: Shown['ticket'] = move.player !== 0 && move.ticket === 'schatten' ? 'faehre' : move.ticket;
    const item = { ticket, key: ++counter.current };
    setQueue((q) => [...q, item]);
  }, [view]);

  useEffect(() => {
    if (paused || shown || !queue.length) return;
    setShown(queue[0]);
    setQueue((q) => q.slice(1));
  }, [paused, queue, shown]);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), DURATION);
    return () => clearTimeout(t);
  }, [shown]);

  if (!shown) return null;
  return (
    <div className="move-transition" aria-hidden="true" key={shown.key}>
      <svg viewBox="-20 -20 160 120" className={`glyph glyph-${shown.ticket}`}>
        <defs>
          {/* leicht zittrige Tuschelinie, wie von Hand gezogen */}
          <filter id={`${id}-ink`} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed={shown.key} />
            <feDisplacementMap in="SourceGraphic" scale="2.4" />
          </filter>
          <filter id={`${id}-soft`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <radialGradient id={`${id}-wash`}>
            <stop offset="0" stopColor="currentColor" stopOpacity="0.55" />
            <stop offset="0.7" stopColor="currentColor" stopOpacity="0.18" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Farbhauch des Tickets, darüber ein Papierrand und die Tusche */}
        <ellipse className="wash" cx="60" cy="42" rx="74" ry="52" fill={`url(#${id}-wash)`} />
        <g className="halo" filter={`url(#${id}-soft)`}>
          <TransportGlyph ticket={shown.ticket} />
        </g>
        <g className="ink" filter={`url(#${id}-ink)`}>
          <TransportGlyph ticket={shown.ticket} />
        </g>
      </svg>
    </div>
  );
}
