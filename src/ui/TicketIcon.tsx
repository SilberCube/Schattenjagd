import type { MoveTicket } from '../game';
import { TransportGlyph } from './MoveTransition';

/** Fahrkartensymbol: dieselben Strichzeichnungen wie in der Zug-Animation (Fähre = Schattenticket der Detektive). */
export function TicketIcon({ type }: { type: MoveTicket | 'faehre' }) {
  return (
    <svg className="tk-icon" viewBox="-6 -2 132 84" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
      <TransportGlyph ticket={type} />
    </svg>
  );
}
