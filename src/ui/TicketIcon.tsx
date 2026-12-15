import type { TicketType } from '../game';

/** Schlichte Strichsymbole für die Fahrkarten in der Zugkarte (Fähre = Schattenticket der Detektive). */
export function TicketIcon({ type }: { type: TicketType | 'faehre' }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg className="tk-icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...p}>
      {type === 'rad' && (
        <>
          <circle cx="6" cy="16" r="3.6" />
          <circle cx="18" cy="16" r="3.6" />
          <path d="M6 16l4-7h6l2 7M10 9l3 7h-7M15 6h2.5" />
        </>
      )}
      {type === 'tram' && (
        <>
          <rect x="5" y="7" width="14" height="11" rx="2.5" />
          <path d="M5 12h14M9 21l1.5-3M15 21l-1.5-3M9 4h6M12 4v3" />
        </>
      )}
      {type === 'metro' && (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M8 16V8l4 5 4-5v8" />
        </>
      )}
      {type === 'seilbahn' && (
        <>
          <path d="M3 5l18 4M12 7v4" />
          <rect x="7" y="11" width="10" height="8" rx="2" />
          <path d="M7 15h10" />
        </>
      )}
      {type === 'schatten' && (
        <>
          <path d="M4 10c2-2 5-3 8-3s6 1 8 3l-1.5 4c-1.5 2-4 3-6.5 3s-5-1-6.5-3z" />
          <circle cx="9" cy="12" r="1.2" fill="currentColor" />
          <circle cx="15" cy="12" r="1.2" fill="currentColor" />
        </>
      )}
      {type === 'faehre' && (
        <>
          <path d="M4 14h16l-2.5 4h-11zM8 14V9h7l2 5M11 9V6" />
          <path d="M3 21c2-1 4-1 6 0s4 1 6 0 4-1 6 0" />
        </>
      )}
      {type === 'doppel' && (
        <>
          <path d="M5 7l5 5-5 5M12 7l5 5-5 5" />
        </>
      )}
    </svg>
  );
}
